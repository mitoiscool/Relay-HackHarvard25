"""
API routes for Relay fraud detection
"""

from flask import Blueprint, request, jsonify, current_app
import json
import os
import base64
from datetime import datetime
from twilio.rest import Client
from app.database import db
from app.models.relay_identity import RelayIdentity
from app.models.payment_method import PaymentMethod
from app.models.shop import Shop
from app.models.verification_event import VerificationEvent
from webauthn import (
    generate_registration_options,
    verify_registration_response,
    generate_authentication_options,
    verify_authentication_response,
    options_to_json
)
from webauthn.helpers.structs import (
    PublicKeyCredentialDescriptor,
    UserVerificationRequirement,
    AuthenticatorSelectionCriteria,
    ResidentKeyRequirement
)
from webauthn.helpers.cose import COSEAlgorithmIdentifier

# Create the API blueprint with URL prefix /api/relay
api_bp = Blueprint('api', __name__, url_prefix='/api/relay')

# Store pending verifications in memory (in production, use Redis or database)
pending_verifications = {}


# Add CORS headers to all API responses
@api_bp.after_request
def add_cors_headers(response):
    response.headers['Access-Control-Allow-Origin'] = '*'
    response.headers['Access-Control-Allow-Methods'] = 'GET, POST, OPTIONS'
    response.headers['Access-Control-Allow-Headers'] = 'Content-Type'
    return response


# Handle CORS preflight for all routes
@api_bp.route('/<path:path>', methods=['OPTIONS'])
def handle_options(path):
    return jsonify({}), 200


@api_bp.route('/checkout', methods=['POST', 'OPTIONS'])
def checkout():
    """
    Simplified checkout endpoint
    
    Expected payload:
    {
        "session_id": "relay_session_...",
        "api_key": "relay_...",
            "amount": 99.99,
        "card_hash": "abc123..."
    }
    
    Returns:
    {
        "success": true,
        "action": "verify",
        "session_id": "relay_session_...",
        "verification_options": ["phone", "webauthn"],
        "has_existing_identity": false
    }
    """
    # Handle OPTIONS request for CORS preflight
    if request.method == 'OPTIONS':
        return jsonify({}), 200
    
    try:
        data = request.get_json()
        
        if not data:
            return jsonify({
                'success': False,
                'error': 'No data provided'
            }), 400
        
        session_id = data.get('session_id')
        api_key = data.get('api_key')
        amount = data.get('amount')
        card_hash = data.get('card_hash')
        
        print('\n' + '='*80)
        print('💳 RELAY - CHECKOUT REQUEST')
        print('='*80)
        print(f'\n📋 Session ID: {session_id}')
        print(f'🔑 API Key: {api_key[:20]}...' if api_key and len(api_key) > 20 else f'🔑 API Key: {api_key}')
        print(f'💰 Amount: ${amount}')
        print(f'🔐 Card Hash: {card_hash[:16]}...' if card_hash and len(card_hash) > 16 else f'🔐 Card Hash: {card_hash}')
        
        # Validate required fields
        if not api_key:
            return jsonify({
                'success': False,
                'error': 'API key is required'
            }), 400
        
        if not card_hash:
            return jsonify({
                'success': False,
                'error': 'Card hash is required'
            }), 400
        
        # Look up shop by API key
        shop = Shop.query.filter_by(api_key=api_key).first()
        if not shop:
            return jsonify({
                'success': False,
                'error': 'Invalid API key'
            }), 401
        
        print(f'🏪 Shop: {shop.name} (ID: {shop.id})')
        
        # Evaluate rules against transaction amount
        action = 'verify'  # Default action
        rules_applied = []
        
        if shop.rules and isinstance(shop.rules, list):
            print(f'📋 Evaluating {len(shop.rules)} rules...')
            
            for rule in shop.rules:
                try:
                    rule_name = rule.get('name', 'Unnamed Rule')
                    condition_type = rule.get('condition_type')
                    operator = rule.get('operator')
                    value = rule.get('value')
                    rule_action = rule.get('action')
                    
                    # Only handle purchase_amount rules for now
                    if condition_type == 'purchase_amount':
                        try:
                            rule_value = float(value)
                            transaction_amount = float(amount) if amount else 0
                            
                            rule_matched = False
                            
                            if operator == '<':
                                rule_matched = transaction_amount < rule_value
                            elif operator == '>':
                                rule_matched = transaction_amount > rule_value
                            elif operator == '=':
                                rule_matched = abs(transaction_amount - rule_value) < 0.01  # Allow small floating point differences
                            elif operator == '!=':
                                rule_matched = abs(transaction_amount - rule_value) >= 0.01
                            
                            if rule_matched:
                                print(f'✅ Rule "{rule_name}" matched: ${transaction_amount} {operator} ${rule_value}')
                                rules_applied.append({
                                    'name': rule_name,
                                    'action': rule_action,
                                    'matched_condition': f'${transaction_amount} {operator} ${rule_value}'
                                })
                                
                                # Update action based on rule priority (first match wins)
                                if action == 'verify':  # Only override default verify action
                                    action = rule_action
                                    print(f'🎯 Action updated to: {rule_action}')
                            else:
                                print(f'❌ Rule "{rule_name}" not matched: ${transaction_amount} {operator} ${rule_value}')
                                
                        except (ValueError, TypeError) as e:
                            print(f'⚠️  Rule "{rule_name}" has invalid value: {value}')
                            
                except Exception as e:
                    print(f'⚠️  Error evaluating rule: {e}')
                    continue
        
        print(f'🎯 Final action: {action}')
        if rules_applied:
            print(f'📋 Rules applied: {len(rules_applied)}')
        
        # Check if this card has been used before
        payment_method = PaymentMethod.query.filter_by(fingerprint=card_hash).first()
        
        # Determine verification options based on action from rules
        verification_options = []
        identity_id = None
        
        registered_phone = None
        redacted_phone = None
        has_webauthn = False
        
        # Handle different actions from rules
        if action == 'deny_access':
            print(f'🚫 Transaction denied by rule')
            return jsonify({
                'success': False,
                'action': 'deny',
                'reason': 'Transaction denied by verification rules',
                'rules_applied': rules_applied
            }), 403
        
        elif action == 'no_verify':
            print(f'✅ Transaction approved without verification')
            return jsonify({
                'success': True,
                'action': 'allow',
                'session_id': session_id,
                'rules_applied': rules_applied
            })
        
        elif action == 'force_verify':
            print(f'🔒 Forced verification required by rule')
            # Continue with verification logic below
        
        elif action == 'optional_verify':
            print(f'🔓 Optional verification (default behavior)')
            # Continue with verification logic below
        
        # Determine verification options for verify/force_verify actions
        if payment_method:
            identity = RelayIdentity.query.get(payment_method.identity_id)
            if identity:
                identity_id = identity.id
                mfa_methods = identity.mfa_methods
                
                print(f'✅ EXISTING CUSTOMER (Identity ID: {identity.id})')
                
                if mfa_methods:
                    # Extract the registered methods
                    for method in mfa_methods:
                        if method.get('type') == 'phone':
                            registered_phone = method.get('value')
                            # Redact phone - show only last 4 digits
                            digits = ''.join(filter(str.isdigit, registered_phone))
                            if len(digits) >= 4:
                                redacted_phone = f"(***) ***-{digits[-4:]}"
                            else:
                                redacted_phone = "(***) ***-****"
                            verification_options.append('phone')
                        elif method.get('type') == 'webauthn':
                            has_webauthn = True
                            verification_options.append('webauthn')
                    
                    # If no methods found, offer both
                    if not verification_options:
                        verification_options = ['phone', 'webauthn']
                else:
                    verification_options = ['phone', 'webauthn']
            else:
                print(f'⚠️  Payment method found but no identity')
        else:
            print(f'🆕 NEW CUSTOMER')
            # New customer - offer both methods
            verification_options = ['phone', 'webauthn']
        
        # Store session data (including full phone for verification)
        pending_verifications[session_id] = {
            'shop_id': shop.id,
            'amount': amount,
            'card_hash': card_hash,
            'identity_id': identity_id,
            'payment_method_id': payment_method.id if payment_method else None,
            'registered_phone': registered_phone  # Store full phone for auto-verification
        }
        
        print(f'🔐 Verification required: {verification_options}')
        print('='*80 + '\n')
        
        response = {
            'success': True,
            'action': action,
            'session_id': session_id,
            'verification_options': verification_options,
            'has_existing_identity': identity_id is not None,
            'rules_applied': rules_applied
        }
        
        # Include REDACTED phone if exists (never send full phone to client)
        if redacted_phone:
            response['registered_phone'] = redacted_phone
            print(f'📱 Registered phone (redacted): {redacted_phone}')
        
        return jsonify(response)
    
    except Exception as e:
        print(f'\n❌ ERROR: {str(e)}\n')
        return jsonify({
            'success': False,
            'error': str(e)
        }), 500


@api_bp.route('/startverify', methods=['POST', 'OPTIONS'])
def start_verify():
    """
    Start verification process - sends verification code via selected method
    
    Expected payload:
    {
        "session_id": "relay_session_...",
        "method": "phone",  // or "email", "sms" (for now only phone is supported)
        "phone": "+15555555555"  // required for phone verification
    }
    
    Returns:
    {
        "success": true,
        "message": "Verification code sent",
        "session_id": "relay_session_..."
    }
    """
    # Handle OPTIONS request for CORS preflight
    if request.method == 'OPTIONS':
        return jsonify({}), 200
    
    try:
        data = request.get_json()
        
        if not data:
            return jsonify({
                'success': False,
                'error': 'No data provided'
            }), 400
        
        session_id = data.get('session_id')
        method = data.get('method')
        phone = data.get('phone')
        
        print('\n' + '='*80)
        print('📱 RELAY - START VERIFICATION')
        print('='*80)
        print(f'\n📋 Session ID: {session_id}')
        print(f'🔐 Method: {method}')
        
        # Validate session exists
        if session_id not in pending_verifications:
            return jsonify({
                'success': False,
                'error': 'Invalid or expired session'
            }), 400
        
        # For returning customers, use the registered phone from session
        session_data = pending_verifications[session_id]
        if session_data.get('registered_phone'):
            phone = session_data['registered_phone']
            print(f'🔄 Using registered phone for returning customer')
        
        # Validate method
        if method not in ['phone']:
            return jsonify({
                'success': False,
                'error': f'Method {method} not supported'
            }), 400
        
        # Phone verification
        if not phone:
            return jsonify({
                'success': False,
                'error': 'Phone number is required for phone verification'
            }), 400
        
        print(f'📱 Phone: {phone}')
        
        # Initialize Twilio client
        account_sid = current_app.config.get('TWILIO_ACCOUNT_SID')
        auth_token = current_app.config.get('TWILIO_AUTH_TOKEN')
        verify_sid = current_app.config.get('TWILIO_VERIFY_SID')
        
        if not all([account_sid, auth_token, verify_sid]):
            return jsonify({
                'success': False,
                'error': 'Twilio configuration missing'
            }), 500
        
        client = Client(account_sid, auth_token)
        
        try:
            # Send verification code via Twilio
            verification = client.verify \
                .v2 \
                .services(verify_sid) \
                .verifications \
                .create(to=phone, channel='sms')
            
            print(f'✅ Verification sent: {verification.status}')
            
            # Store phone in session for verification
            pending_verifications[session_id]['phone'] = phone
            pending_verifications[session_id]['verification_method'] = 'phone'
            
            print('='*80 + '\n')
            
            return jsonify({
                'success': True,
                'message': 'Verification code sent',
                'session_id': session_id
            })
        
        except Exception as twilio_error:
            print(f'❌ Twilio error: {str(twilio_error)}')
            return jsonify({
                'success': False,
                'error': f'Failed to send verification code: {str(twilio_error)}'
            }), 500
    
    except Exception as e:
        print(f'\n❌ ERROR: {str(e)}\n')
        return jsonify({
            'success': False,
            'error': str(e)
        }), 500


@api_bp.route('/verify', methods=['POST', 'OPTIONS'])
def verify():
    """
    Verify the code sent via SMS or other method
    
    Expected payload:
    {
        "session_id": "relay_session_...",
        "code": "123456"
    }
    
    Returns:
    {
        "success": true,
        "message": "Verification successful",
        "identity_id": 123
    }
    """
    # Handle OPTIONS request for CORS preflight
    if request.method == 'OPTIONS':
        return jsonify({}), 200
    
    try:
        data = request.get_json()
        
        if not data:
            return jsonify({
                'success': False,
                'error': 'No data provided'
            }), 400
        
        session_id = data.get('session_id')
        code = data.get('code')
        
        print('\n' + '='*80)
        print('✅ RELAY - VERIFY CODE')
        print('='*80)
        print(f'\n📋 Session ID: {session_id}')
        print(f'🔐 Code: {code}')
        
        # Validate session exists
        if session_id not in pending_verifications:
            return jsonify({
                'success': False,
                'error': 'Invalid or expired session'
            }), 400
        
        session_data = pending_verifications[session_id]
        phone = session_data.get('phone')
        
        if not phone:
            return jsonify({
                'success': False,
                'error': 'No phone number in session'
            }), 400
        
        # Initialize Twilio client
        account_sid = current_app.config.get('TWILIO_ACCOUNT_SID')
        auth_token = current_app.config.get('TWILIO_AUTH_TOKEN')
        verify_sid = current_app.config.get('TWILIO_VERIFY_SID')
        
        if not all([account_sid, auth_token, verify_sid]):
            return jsonify({
                'success': False,
                'error': 'Twilio configuration missing'
            }), 500
        
        client = Client(account_sid, auth_token)
        
        try:
            # Verify the code with Twilio
            verification_check = client.verify \
                .v2 \
                .services(verify_sid) \
                .verification_checks \
                .create(to=phone, code=code)
            
            print(f'📱 Verification status: {verification_check.status}')
            
            if verification_check.status != 'approved':
                # Log failed verification attempt for fraud detection
                identity_id = session_data.get('identity_id')
                failed_event = VerificationEvent(
                    shop_id=session_data['shop_id'],
                    identity_id=identity_id,
                    payment_fingerprint=session_data['card_hash'],
                    status='FAILED',
                    transaction_amount=session_data.get('amount'),
                    ip_address=request.remote_addr,
                    user_agent=request.headers.get('User-Agent'),
                    notes=f'Phone verification failed: {phone}'
                )
                db.session.add(failed_event)
                db.session.commit()
                
                return jsonify({
                    'success': False,
                    'error': 'Invalid verification code'
                }), 400
            
            # Verification successful!
            print('✅ Code verified successfully')
            
            # Create or update identity
            identity_id = session_data.get('identity_id')
            
            if not identity_id:
                # Create new identity
                identity = RelayIdentity()
                identity.mfa_methods = [{'type': 'phone', 'value': phone}]
                db.session.add(identity)
                db.session.flush()  # Get the ID
                identity_id = identity.id
                
                print(f'🆕 Created new identity: {identity_id}')
                
                # Create payment method
                payment_method = PaymentMethod(
                    identity_id=identity_id,
                    vendor='RELAY',
                    fingerprint=session_data['card_hash'],
                    is_verified=True
                )
                db.session.add(payment_method)
            else:
                # Update existing identity if phone is new
                identity = RelayIdentity.query.get(identity_id)
                mfa_methods = identity.mfa_methods
                
                # Check if this phone is already registered
                phone_exists = any(m.get('type') == 'phone' and m.get('value') == phone for m in mfa_methods)
                
                if not phone_exists:
                    mfa_methods.append({'type': 'phone', 'value': phone})
                    identity.mfa_methods = mfa_methods
                    print(f'📱 Added phone to existing identity: {identity_id}')
            
            # Create verification event
            verification_event = VerificationEvent(
                shop_id=session_data['shop_id'],
                identity_id=identity_id,
                payment_fingerprint=session_data['card_hash'],
                status='SUCCESS',
                transaction_amount=session_data.get('amount'),
                ip_address=request.remote_addr,
                user_agent=request.headers.get('User-Agent'),
                notes=f'Phone verification successful: {phone}'
            )
            db.session.add(verification_event)
            
            # Commit all changes
            db.session.commit()
            
            print(f'💾 Database updated successfully')
            print('='*80 + '\n')
            
            # Clean up session
            del pending_verifications[session_id]
            
            return jsonify({
                'success': True,
                'message': 'Verification successful',
                'identity_id': identity_id
            })
        
        except Exception as twilio_error:
            print(f'❌ Twilio error: {str(twilio_error)}')
            
            # Log failed verification attempt
            identity_id = session_data.get('identity_id')
            failed_event = VerificationEvent(
                shop_id=session_data['shop_id'],
                identity_id=identity_id,
                payment_fingerprint=session_data['card_hash'],
                status='FAILED',
                transaction_amount=session_data.get('amount'),
                ip_address=request.remote_addr,
                user_agent=request.headers.get('User-Agent'),
                notes=f'Verification error: {str(twilio_error)}'
            )
            db.session.add(failed_event)
            db.session.commit()
            
            return jsonify({
                'success': False,
                'error': f'Verification failed: {str(twilio_error)}'
            }), 500
    
    except Exception as e:
        db.session.rollback()
        print(f'\n❌ ERROR: {str(e)}\n')
        return jsonify({
            'success': False,
            'error': str(e)
        }), 500


# ============================================================================
# WEBAUTHN ENDPOINTS
# ============================================================================

@api_bp.route('/webauthn/register-options', methods=['POST', 'OPTIONS'])
def webauthn_register_options():
    """
    Generate WebAuthn registration options for new credential
    
    Expected payload:
    {
        "session_id": "relay_session_..."
    }
    
    Returns WebAuthn registration options
    """
    if request.method == 'OPTIONS':
        return jsonify({}), 200
    
    try:
        data = request.get_json()
        session_id = data.get('session_id')
        
        print('\n' + '='*80)
        print('🔐 RELAY - WEBAUTHN REGISTRATION OPTIONS')
        print('='*80)
        print(f'\n📋 Session ID: {session_id}')
        
        if session_id not in pending_verifications:
            return jsonify({
                'success': False,
                'error': 'Invalid or expired session'
            }), 400
        
        session_data = pending_verifications[session_id]
        
        # Generate a user ID if this is a new identity
        user_id = session_data.get('identity_id')
        if not user_id:
            # Use session ID as temporary user ID
            user_id = session_id
        else:
            user_id = str(user_id)
        
        # Get existing credentials if returning user
        existing_credentials = []
        if session_data.get('identity_id'):
            identity = RelayIdentity.query.get(session_data['identity_id'])
            if identity:
                for method in identity.mfa_methods:
                    if method.get('type') == 'webauthn':
                        existing_credentials.append(
                            PublicKeyCredentialDescriptor(
                                id=base64.b64decode(method['credential_id'])
                            )
                        )
        
        # Get WebAuthn configuration
        rp_id = current_app.config.get('WEBAUTHN_RP_ID', 'localhost')
        rp_name = current_app.config.get('WEBAUTHN_RP_NAME', 'Relay Verification')
        
        # Generate registration options
        options = generate_registration_options(
            rp_id=rp_id,
            rp_name=rp_name,
            user_id=user_id.encode('utf-8'),
            user_name=f"user_{user_id}",
            user_display_name="Relay User",
            exclude_credentials=existing_credentials,
            authenticator_selection=AuthenticatorSelectionCriteria(
                resident_key=ResidentKeyRequirement.PREFERRED,
                user_verification=UserVerificationRequirement.PREFERRED
            ),
            supported_pub_key_algs=[
                COSEAlgorithmIdentifier.ECDSA_SHA_256,
                COSEAlgorithmIdentifier.RSASSA_PKCS1_v1_5_SHA_256,
            ]
        )
        
        # Store challenge in session
        pending_verifications[session_id]['webauthn_challenge'] = base64.b64encode(options.challenge).decode('utf-8')
        
        print(f'✅ Registration options generated')
        print('='*80 + '\n')
        
        # Convert to JSON and return
        return jsonify(json.loads(options_to_json(options)))
    
    except Exception as e:
        print(f'\n❌ ERROR: {str(e)}\n')
        return jsonify({
            'success': False,
            'error': str(e)
        }), 500


@api_bp.route('/webauthn/register-verify', methods=['POST', 'OPTIONS'])
def webauthn_register_verify():
    """
    Verify WebAuthn registration response
    
    Expected payload:
    {
        "session_id": "relay_session_...",
        "credential": {...}  // WebAuthn credential response
    }
    """
    if request.method == 'OPTIONS':
        return jsonify({}), 200
    
    try:
        data = request.get_json()
        session_id = data.get('session_id')
        credential = data.get('credential')
        
        print('\n' + '='*80)
        print('🔐 RELAY - WEBAUTHN REGISTRATION VERIFY')
        print('='*80)
        print(f'\n📋 Session ID: {session_id}')
        
        if session_id not in pending_verifications:
            return jsonify({
                'success': False,
                'error': 'Invalid or expired session'
            }), 400
        
        session_data = pending_verifications[session_id]
        challenge = base64.b64decode(session_data['webauthn_challenge'])
        
        # Get WebAuthn configuration
        origin = current_app.config.get('WEBAUTHN_ORIGIN', 'http://127.0.0.1:5000')
        rp_id = current_app.config.get('WEBAUTHN_RP_ID', 'localhost')
        
        # Verify the registration response
        verification = verify_registration_response(
            credential=credential,
            expected_challenge=challenge,
            expected_origin=origin,
            expected_rp_id=rp_id
        )
        
        print(f'✅ WebAuthn registration verified')
        
        # Create or update identity
        identity_id = session_data.get('identity_id')
        
        if not identity_id:
            # Create new identity
            identity = RelayIdentity()
            identity.mfa_methods = [{
                'type': 'webauthn',
                'credential_id': base64.b64encode(verification.credential_id).decode('utf-8'),
                'public_key': base64.b64encode(verification.credential_public_key).decode('utf-8'),
                'sign_count': verification.sign_count
            }]
            db.session.add(identity)
            db.session.flush()
            identity_id = identity.id
            
            print(f'🆕 Created new identity: {identity_id}')
            
            # Create payment method
            payment_method = PaymentMethod(
                identity_id=identity_id,
                vendor='RELAY',
                fingerprint=session_data['card_hash'],
                is_verified=True
            )
            db.session.add(payment_method)
        else:
            # Update existing identity
            identity = RelayIdentity.query.get(identity_id)
            mfa_methods = identity.mfa_methods
            mfa_methods.append({
                'type': 'webauthn',
                'credential_id': base64.b64encode(verification.credential_id).decode('utf-8'),
                'public_key': base64.b64encode(verification.credential_public_key).decode('utf-8'),
                'sign_count': verification.sign_count
            })
            identity.mfa_methods = mfa_methods
            print(f'🔐 Added WebAuthn to existing identity: {identity_id}')
        
        # Create verification event
        verification_event = VerificationEvent(
            shop_id=session_data['shop_id'],
            identity_id=identity_id,
            payment_fingerprint=session_data['card_hash'],
            status='SUCCESS',
            transaction_amount=session_data.get('amount'),
            ip_address=request.remote_addr,
            user_agent=request.headers.get('User-Agent'),
            notes='WebAuthn verification successful'
        )
        db.session.add(verification_event)
        
        # Commit all changes
        db.session.commit()
        
        print(f'💾 Database updated successfully')
        print('='*80 + '\n')
        
        # Clean up session
        del pending_verifications[session_id]
        
        return jsonify({
            'success': True,
            'message': 'WebAuthn registration successful',
            'identity_id': identity_id
        })
    
    except Exception as e:
        db.session.rollback()
        print(f'\n❌ ERROR: {str(e)}\n')
        
        # Log failed WebAuthn registration attempt
        try:
            if session_id in pending_verifications:
                session_data = pending_verifications[session_id]
                failed_event = VerificationEvent(
                    shop_id=session_data['shop_id'],
                    identity_id=session_data.get('identity_id'),
                    payment_fingerprint=session_data['card_hash'],
                    status='FAILED',
                    transaction_amount=session_data.get('amount'),
                    ip_address=request.remote_addr,
                    user_agent=request.headers.get('User-Agent'),
                    notes=f'WebAuthn registration failed: {str(e)}'
                )
                db.session.add(failed_event)
                db.session.commit()
        except:
            pass  # Don't fail if logging fails
        
        return jsonify({
            'success': False,
            'error': str(e)
        }), 500


@api_bp.route('/webauthn/auth-options', methods=['POST', 'OPTIONS'])
def webauthn_auth_options():
    """
    Generate WebAuthn authentication options for existing credential
    
    Expected payload:
    {
        "session_id": "relay_session_..."
    }
    
    Returns WebAuthn authentication options
    """
    if request.method == 'OPTIONS':
        return jsonify({}), 200
    
    try:
        data = request.get_json()
        session_id = data.get('session_id')
        
        print('\n' + '='*80)
        print('🔐 RELAY - WEBAUTHN AUTHENTICATION OPTIONS')
        print('='*80)
        print(f'\n📋 Session ID: {session_id}')
        
        if session_id not in pending_verifications:
            return jsonify({
                'success': False,
                'error': 'Invalid or expired session'
            }), 400
        
        session_data = pending_verifications[session_id]
        identity_id = session_data.get('identity_id')
        
        if not identity_id:
            return jsonify({
                'success': False,
                'error': 'No existing identity found'
            }), 400
        
        # Get existing credentials
        identity = RelayIdentity.query.get(identity_id)
        allowed_credentials = []
        
        for method in identity.mfa_methods:
            if method.get('type') == 'webauthn':
                allowed_credentials.append(
                    PublicKeyCredentialDescriptor(
                        id=base64.b64decode(method['credential_id'])
                    )
                )
        
        if not allowed_credentials:
            return jsonify({
                'success': False,
                'error': 'No WebAuthn credentials found'
            }), 400
        
        # Get WebAuthn configuration
        rp_id = current_app.config.get('WEBAUTHN_RP_ID', 'localhost')
        
        # Generate authentication options
        options = generate_authentication_options(
            rp_id=rp_id,
            allow_credentials=allowed_credentials,
            user_verification=UserVerificationRequirement.PREFERRED
        )
        
        # Store challenge in session
        pending_verifications[session_id]['webauthn_challenge'] = base64.b64encode(options.challenge).decode('utf-8')
        
        print(f'✅ Authentication options generated')
        print('='*80 + '\n')
        
        # Convert to JSON and return
        return jsonify(json.loads(options_to_json(options)))
    
    except Exception as e:
        print(f'\n❌ ERROR: {str(e)}\n')
        return jsonify({
            'success': False,
            'error': str(e)
        }), 500


@api_bp.route('/webauthn/auth-verify', methods=['POST', 'OPTIONS'])
def webauthn_auth_verify():
    """
    Verify WebAuthn authentication response
    
    Expected payload:
    {
        "session_id": "relay_session_...",
        "credential": {...}  // WebAuthn assertion response
    }
    """
    if request.method == 'OPTIONS':
        return jsonify({}), 200
    
    try:
        data = request.get_json()
        session_id = data.get('session_id')
        credential = data.get('credential')
        
        print('\n' + '='*80)
        print('🔐 RELAY - WEBAUTHN AUTHENTICATION VERIFY')
        print('='*80)
        print(f'\n📋 Session ID: {session_id}')
        
        if session_id not in pending_verifications:
            return jsonify({
                'success': False,
                'error': 'Invalid or expired session'
            }), 400
        
        session_data = pending_verifications[session_id]
        challenge = base64.b64decode(session_data['webauthn_challenge'])
        identity_id = session_data.get('identity_id')
        
        if not identity_id:
            return jsonify({
                'success': False,
                'error': 'No existing identity found'
            }), 400
        
        # Get the credential from database
        identity = RelayIdentity.query.get(identity_id)
        credential_id_b64 = base64.b64encode(base64.b64decode(credential['id'])).decode('utf-8')
        
        credential_data = None
        for method in identity.mfa_methods:
            if method.get('type') == 'webauthn' and method.get('credential_id') == credential_id_b64:
                credential_data = method
                break
        
        if not credential_data:
            return jsonify({
                'success': False,
                'error': 'Credential not found'
            }), 400
        
        # Get WebAuthn configuration
        origin = current_app.config.get('WEBAUTHN_ORIGIN', 'http://127.0.0.1:5000')
        rp_id = current_app.config.get('WEBAUTHN_RP_ID', 'localhost')
        
        # Verify the authentication response
        verification = verify_authentication_response(
            credential=credential,
            expected_challenge=challenge,
            expected_origin=origin,
            expected_rp_id=rp_id,
            credential_public_key=base64.b64decode(credential_data['public_key']),
            credential_current_sign_count=credential_data['sign_count']
        )
        
        print(f'✅ WebAuthn authentication verified')
        
        # Update sign count
        mfa_methods = identity.mfa_methods
        for method in mfa_methods:
            if method.get('type') == 'webauthn' and method.get('credential_id') == credential_id_b64:
                method['sign_count'] = verification.new_sign_count
                break
        identity.mfa_methods = mfa_methods
        
        # Create verification event
        verification_event = VerificationEvent(
            shop_id=session_data['shop_id'],
            identity_id=identity_id,
            payment_fingerprint=session_data['card_hash'],
            status='SUCCESS',
            transaction_amount=session_data.get('amount'),
            ip_address=request.remote_addr,
            user_agent=request.headers.get('User-Agent'),
            notes='WebAuthn authentication successful'
        )
        db.session.add(verification_event)
        
        # Commit all changes
        db.session.commit()
        
        print(f'💾 Database updated successfully')
        print('='*80 + '\n')
        
        # Clean up session
        del pending_verifications[session_id]
        
        return jsonify({
            'success': True,
            'message': 'WebAuthn authentication successful',
            'identity_id': identity_id
        })
    
    except Exception as e:
        db.session.rollback()
        print(f'\n❌ ERROR: {str(e)}\n')
        
        # Log failed WebAuthn authentication attempt
        try:
            if session_id in pending_verifications:
                session_data = pending_verifications[session_id]
                failed_event = VerificationEvent(
                    shop_id=session_data['shop_id'],
                    identity_id=session_data.get('identity_id'),
                    payment_fingerprint=session_data['card_hash'],
                    status='FAILED',
                    transaction_amount=session_data.get('amount'),
                    ip_address=request.remote_addr,
                    user_agent=request.headers.get('User-Agent'),
                    notes=f'WebAuthn authentication failed: {str(e)}'
                )
                db.session.add(failed_event)
                db.session.commit()
        except:
            pass  # Don't fail if logging fails
        
        return jsonify({
            'success': False,
            'error': str(e)
        }), 500