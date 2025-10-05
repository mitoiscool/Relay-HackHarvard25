"""
Shop routes for creating, viewing, and deleting shops.
"""

import secrets
import json
from flask import Blueprint, render_template, request, redirect, url_for, flash, abort, jsonify
from flask_login import login_required, current_user
from app.database import db
from app.models.shop import Shop

# Create the shop blueprint with URL prefix /shop
shop_bp = Blueprint('shop', __name__, url_prefix='/shop')


@shop_bp.route('/create', methods=['GET', 'POST'])
@login_required
def create():
    """Create a new shop"""
    if request.method == 'POST':
        name = request.form.get('name', '').strip()
        
        # Validate input
        if not name:
            flash('Shop name is required.', 'error')
            return render_template('user/shop/create.html')
        
        # Generate unique API key and secret
        api_key = 'relay_' + secrets.token_urlsafe(32)
        api_secret = secrets.token_urlsafe(48)
        
        # Create new shop
        new_shop = Shop(
            name=name,
            api_key=api_key,
            api_secret=api_secret,
            owner_id=current_user.id
        )
        
        try:
            db.session.add(new_shop)
            db.session.commit()
            flash(f'Shop "{new_shop.name}" has been created successfully!', 'success')
            return redirect(url_for('shop.dashboard', shop_id=new_shop.id))
        except Exception as e:
            db.session.rollback()
            flash('An error occurred while creating the shop. Please try again.', 'error')
            return render_template('user/shop/create.html')
    
    return render_template('user/shop/create.html')


@shop_bp.route('/<int:shop_id>')
@login_required
def dashboard(shop_id):
    """View shop dashboard"""
    from app.models.verification_event import VerificationEvent
    
    shop = Shop.query.get_or_404(shop_id)
    
    # Verify ownership
    if shop.owner_id != current_user.id:
        flash('You do not have permission to view this shop.', 'error')
        abort(403)
    
    # Get recent verification events (last 10, ordered by timestamp desc)
    recent_events = VerificationEvent.query.filter_by(
        shop_id=shop_id
    ).order_by(
        VerificationEvent.timestamp.desc()
    ).limit(10).all()
    
    return render_template('user/shop/dashboard.html', 
                         shop=shop, 
                         recent_events=recent_events,
                         selectedSection='dashboard')


@shop_bp.route('/<int:shop_id>/analytics')
@login_required
def analytics(shop_id):
    """View shop analytics with charts"""
    from app.models.verification_event import VerificationEvent
    from app.models.relay_identity import RelayIdentity
    from sqlalchemy import func, distinct, case
    from datetime import datetime, timedelta
    from collections import defaultdict
    
    shop = Shop.query.get_or_404(shop_id)
    
    # Verify ownership
    if shop.owner_id != current_user.id:
        flash('You do not have permission to view this shop.', 'error')
        abort(403)
    
    # Time range: last 30 days
    thirty_days_ago = datetime.utcnow() - timedelta(days=30)
    
    # === Summary Stats ===
    total_events = VerificationEvent.query.filter_by(shop_id=shop_id).count()
    successful_events = VerificationEvent.query.filter_by(shop_id=shop_id, status='SUCCESS').count()
    failed_events = VerificationEvent.query.filter_by(shop_id=shop_id, status='FAILED').count()
    
    success_rate = (successful_events / total_events * 100) if total_events > 0 else 0
    fraud_rate = (failed_events / total_events * 100) if total_events > 0 else 0
    
    total_revenue = db.session.query(
        func.sum(VerificationEvent.transaction_amount)
    ).filter(
        VerificationEvent.shop_id == shop_id,
        VerificationEvent.status == 'SUCCESS',
        VerificationEvent.transaction_amount.isnot(None)
    ).scalar() or 0
    
    avg_transaction = (total_revenue / successful_events) if successful_events > 0 else 0
    
    unique_customers = db.session.query(
        func.count(distinct(VerificationEvent.identity_id))
    ).filter(
        VerificationEvent.shop_id == shop_id
    ).scalar() or 0
    
    return render_template('user/shop/analytics.html',
                         shop=shop,
                         selectedSection='analytics',
                         # Summary stats are still passed directly
                         total_events=total_events,
                         successful_events=successful_events,
                         failed_events=failed_events,
                         success_rate=success_rate,
                         fraud_rate=fraud_rate,
                         total_revenue=float(total_revenue),
                         avg_transaction=float(avg_transaction),
                         unique_customers=unique_customers)


@shop_bp.route('/<int:shop_id>/analytics/data')
@login_required
def analytics_data(shop_id):
    """Return analytics data as JSON for charts"""
    from app.models.verification_event import VerificationEvent
    from sqlalchemy import func, text
    from datetime import datetime, timedelta

    shop = Shop.query.get_or_404(shop_id)

    # Verify ownership
    if shop.owner_id != current_user.id:
        abort(403)

    # Time range: last 30 days
    end_date = datetime.utcnow()
    start_date = end_date - timedelta(days=29)  # 29 days ago + today = 30 days

    # Initialize arrays for 30 days
    dates = []
    successful_verifications = []
    failed_verifications = []
    revenue_data = []
    
    # Build the date arrays and initialize with zeros
    for i in range(30):
        current_date = start_date + timedelta(days=i)
        dates.append(current_date.strftime('%b %d'))
        successful_verifications.append(0)
        failed_verifications.append(0)
        revenue_data.append(0)

    # Get all verification events for the last 30 days
    events = VerificationEvent.query.filter(
        VerificationEvent.shop_id == shop_id,
        VerificationEvent.timestamp >= start_date,
        VerificationEvent.timestamp < end_date + timedelta(days=1)  # Include today's full day
    ).all()

    # Process events and populate the arrays
    for event in events:
        # Calculate which day index this event belongs to
        days_from_start = (event.timestamp.date() - start_date.date()).days
        
        # Skip if outside our range (shouldn't happen with our filter, but just in case)
        if days_from_start < 0 or days_from_start >= 30:
            continue
            
        # Update counts based on status
        if event.status == 'SUCCESS':
            successful_verifications[days_from_start] += 1
            # Add revenue if present
            if event.transaction_amount:
                revenue_data[days_from_start] += float(event.transaction_amount)
        elif event.status == 'FAILED':
            failed_verifications[days_from_start] += 1
    
    # === Verification Method Distribution ===
    method_counts = {
        'phone': 0,
        'webauthn': 0,
        'other': 0
    }
    
    for event in events:
        if event.notes:
            notes_lower = event.notes.lower()
            if 'phone' in notes_lower or 'sms' in notes_lower:
                method_counts['phone'] += 1
            elif 'webauthn' in notes_lower or 'biometric' in notes_lower:
                method_counts['webauthn'] += 1
            else:
                method_counts['other'] += 1
        else:
            method_counts['other'] += 1
    
    # === Hourly Distribution (last 7 days) ===
    seven_days_ago = datetime.utcnow() - timedelta(days=7)
    hourly_dist = [0] * 24
    
    recent_events = VerificationEvent.query.filter(
        VerificationEvent.shop_id == shop_id,
        VerificationEvent.timestamp >= seven_days_ago
    ).all()
    
    for event in recent_events:
        hour = event.timestamp.hour
        hourly_dist[hour] += 1

    # Round revenue data to 2 decimal places
    revenue_data = [round(amount, 2) for amount in revenue_data]

    return jsonify({
        'dates': dates,
        'successful_verifications': successful_verifications,
        'failed_verifications': failed_verifications,
        'revenue_data': revenue_data,
        'method_counts': method_counts,
        'hourly_dist': hourly_dist,
    })


@shop_bp.route('/<int:shop_id>/settings', methods=['GET', 'POST'])
@login_required
def settings(shop_id):
    """View and update shop settings"""
    shop = Shop.query.get_or_404(shop_id)
    
    # Verify ownership
    if shop.owner_id != current_user.id:
        flash('You do not have permission to view this shop.', 'error')
        abort(403)
    
    return render_template('user/shop/settings.html', shop=shop, selectedSection='settings')


@shop_bp.route('/<int:shop_id>/settings/update', methods=['POST'])
@login_required
def update_settings(shop_id):
    """Update shop settings"""
    shop = Shop.query.get_or_404(shop_id)
    
    # Verify ownership
    if shop.owner_id != current_user.id:
        flash('You do not have permission to update this shop.', 'error')
        abort(403)
    
    # Get form data
    new_name = request.form.get('name', '').strip()
    
    # Validate input
    if not new_name:
        flash('Shop name cannot be empty.', 'error')
        return redirect(url_for('shop.settings', shop_id=shop_id))
    
    # Update shop name
    old_name = shop.name
    shop.name = new_name
    
    try:
        db.session.commit()
        flash(f'Shop name updated from "{old_name}" to "{new_name}".', 'success')
    except Exception as e:
        db.session.rollback()
        flash('An error occurred while updating the shop. Please try again.', 'error')
    
    return redirect(url_for('shop.settings', shop_id=shop_id))


@shop_bp.route('/<int:shop_id>/rules')
@login_required
def rules(shop_id):
    """View shop rules"""
    shop = Shop.query.get_or_404(shop_id)
    
    # Verify ownership
    if shop.owner_id != current_user.id:
        flash('You do not have permission to view this shop.', 'error')
        abort(403)
    
    return render_template('user/shop/rules.html', shop=shop, selectedSection='rules')


@shop_bp.route('/<int:shop_id>/rules/save', methods=['POST'])
@login_required
def save_rules(shop_id):
    """Save rules for a shop"""
    shop = Shop.query.get_or_404(shop_id)
    
    # Verify ownership
    if shop.owner_id != current_user.id:
        return jsonify({'success': False, 'error': 'Unauthorized'}), 403
    
    try:
        # Get rules from request
        rules_data = request.get_json()
        
        if not isinstance(rules_data, list):
            return jsonify({'success': False, 'error': 'Rules must be an array'}), 400
        
        # Validate each rule has required fields
        for rule in rules_data:
            required_fields = ['name', 'condition_type', 'operator', 'value', 'action']
            if not all(field in rule for field in required_fields):
                return jsonify({'success': False, 'error': 'Invalid rule structure'}), 400
        
        # Save rules to shop
        shop.rules = rules_data
        db.session.commit()
        
        return jsonify({'success': True, 'message': 'Rules saved successfully'})
    
    except Exception as e:
        db.session.rollback()
        return jsonify({'success': False, 'error': str(e)}), 500


@shop_bp.route('/<int:shop_id>/rules/load', methods=['GET'])
@login_required
def load_rules(shop_id):
    """Load rules for a shop"""
    shop = Shop.query.get_or_404(shop_id)
    
    # Verify ownership
    if shop.owner_id != current_user.id:
        return jsonify({'success': False, 'error': 'Unauthorized'}), 403
    
    return jsonify({'success': True, 'rules': shop.rules})


@shop_bp.route('/<int:shop_id>/delete', methods=['POST'])
@login_required
def delete(shop_id):
    """Delete a shop"""
    shop = Shop.query.get_or_404(shop_id)
    
    # Verify ownership
    if shop.owner_id != current_user.id:
        flash('You do not have permission to delete this shop.', 'error')
        abort(403)
    
    shop_name = shop.name
    
    try:
        db.session.delete(shop)
        db.session.commit()
        flash(f'Shop "{shop_name}" has been deleted successfully.', 'success')
    except Exception as e:
        db.session.rollback()
        flash('An error occurred while deleting the shop. Please try again.', 'error')
    
    return redirect(url_for('user.view'))

