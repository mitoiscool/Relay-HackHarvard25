"""
User routes for dashboard and profile management.
"""

from flask import Blueprint, render_template
from flask_login import login_required, current_user
from app.models.shop import Shop
from app.models.verification_event import VerificationEvent
from app.models.relay_identity import RelayIdentity
from app.database import db
from sqlalchemy import func, distinct
from datetime import datetime, timedelta

# Create the user blueprint with URL prefix /user
user_bp = Blueprint('user', __name__, url_prefix='/user')


@user_bp.route('/')
@login_required
def view():
    """User dashboard - view shops and stats"""
    # Fetch user's shops
    shops = Shop.query.filter_by(owner_id=current_user.id).all()
    shop_ids = [shop.id for shop in shops]
    
    # Calculate aggregate stats
    total_shops = len(shops)
    
    # Total unique relay identities across all user's shops
    total_relays = db.session.query(
        func.count(distinct(VerificationEvent.identity_id))
    ).join(Shop).filter(
        Shop.owner_id == current_user.id
    ).scalar() or 0
    
    # Total verification events
    total_verifications = VerificationEvent.query.join(Shop).filter(
        Shop.owner_id == current_user.id
    ).count()
    
    # Active relays (verified in the last 30 days)
    thirty_days_ago = datetime.utcnow() - timedelta(days=30)
    active_relays = db.session.query(
        func.count(distinct(VerificationEvent.identity_id))
    ).join(Shop).filter(
        Shop.owner_id == current_user.id,
        VerificationEvent.timestamp >= thirty_days_ago
    ).scalar() or 0
    
    # Calculate total revenue from successful verifications
    total_revenue_result = db.session.query(
        func.sum(VerificationEvent.transaction_amount)
    ).join(Shop).filter(
        Shop.owner_id == current_user.id,
        VerificationEvent.status == 'SUCCESS',
        VerificationEvent.transaction_amount.isnot(None)
    ).scalar()
    
    total_revenue = float(total_revenue_result) if total_revenue_result else 0.0
    
    # Fraud detection: Count failed verifications
    failed_verifications = VerificationEvent.query.join(Shop).filter(
        Shop.owner_id == current_user.id,
        VerificationEvent.status == 'FAILED'
    ).count()
    
    # Fraud detection: Count suspicious identities (3+ failed attempts)
    suspicious_identities = db.session.query(
        VerificationEvent.identity_id,
        func.count(VerificationEvent.id).label('failed_count')
    ).join(Shop).filter(
        Shop.owner_id == current_user.id,
        VerificationEvent.status == 'FAILED'
    ).group_by(
        VerificationEvent.identity_id
    ).having(
        func.count(VerificationEvent.id) >= 3
    ).count()
    
    # Calculate fraud rate
    fraud_rate = (failed_verifications / total_verifications * 100) if total_verifications > 0 else 0
    
    # Calculate revenue saved from fraud
    # Since failed verifications don't have transaction amounts, we'll estimate based on:
    # 1. Average transaction amount from successful verifications
    # 2. Number of failed verifications
    avg_transaction_result = db.session.query(
        func.avg(VerificationEvent.transaction_amount)
    ).join(Shop).filter(
        Shop.owner_id == current_user.id,
        VerificationEvent.status == 'SUCCESS',
        VerificationEvent.transaction_amount.isnot(None)
    ).scalar()
    
    avg_transaction = float(avg_transaction_result) if avg_transaction_result else 0.0
    fraud_savings = failed_verifications * avg_transaction
    
    # Calculate per-shop stats
    shop_stats = {}
    for shop in shops:
        # Total unique identities for this shop
        shop_total_relays = db.session.query(
            func.count(distinct(VerificationEvent.identity_id))
        ).filter(
            VerificationEvent.shop_id == shop.id
        ).scalar() or 0
        
        # Active identities (last 30 days) for this shop
        shop_active_relays = db.session.query(
            func.count(distinct(VerificationEvent.identity_id))
        ).filter(
            VerificationEvent.shop_id == shop.id,
            VerificationEvent.timestamp >= thirty_days_ago
        ).scalar() or 0
        
        # Shop revenue
        shop_revenue_result = db.session.query(
            func.sum(VerificationEvent.transaction_amount)
        ).filter(
            VerificationEvent.shop_id == shop.id,
            VerificationEvent.status == 'SUCCESS',
            VerificationEvent.transaction_amount.isnot(None)
        ).scalar()
        
        shop_revenue = float(shop_revenue_result) if shop_revenue_result else 0.0
        
        # Success rate
        shop_total_events = VerificationEvent.query.filter_by(shop_id=shop.id).count()
        shop_successful_events = VerificationEvent.query.filter_by(
            shop_id=shop.id, 
            status='SUCCESS'
        ).count()
        
        success_rate = (shop_successful_events / shop_total_events * 100) if shop_total_events > 0 else 0
        
        # Fraud detection for this shop
        shop_failed_events = VerificationEvent.query.filter_by(
            shop_id=shop.id,
            status='FAILED'
        ).count()
        
        shop_suspicious_identities = db.session.query(
            VerificationEvent.identity_id
        ).filter(
            VerificationEvent.shop_id == shop.id,
            VerificationEvent.status == 'FAILED'
        ).group_by(
            VerificationEvent.identity_id
        ).having(
            func.count(VerificationEvent.id) >= 3
        ).count()
        
        fraud_rate = (shop_failed_events / shop_total_events * 100) if shop_total_events > 0 else 0
        
        # Calculate fraud savings for this shop
        # Estimate based on average transaction amount and failed verifications
        shop_avg_transaction_result = db.session.query(
            func.avg(VerificationEvent.transaction_amount)
        ).filter(
            VerificationEvent.shop_id == shop.id,
            VerificationEvent.status == 'SUCCESS',
            VerificationEvent.transaction_amount.isnot(None)
        ).scalar()
        
        shop_avg_transaction = float(shop_avg_transaction_result) if shop_avg_transaction_result else 0.0
        shop_fraud_savings = shop_failed_events * shop_avg_transaction
        
        shop_stats[shop.id] = {
            'total_relays': shop_total_relays,
            'active_relays': shop_active_relays,
            'revenue': shop_revenue,
            'events': shop_total_events,
            'success_rate': success_rate,
            'failed_events': shop_failed_events,
            'suspicious_identities': shop_suspicious_identities,
            'fraud_rate': fraud_rate,
            'fraud_savings': shop_fraud_savings
        }
    
    return render_template('user/user.html', 
                         shops=shops,
                         shop_stats=shop_stats,
                         total_shops=total_shops,
                         total_relays=total_relays,
                         active_relays=active_relays,
                         total_verifications=total_verifications,
                         total_revenue=total_revenue,
                         failed_verifications=failed_verifications,
                         suspicious_identities=suspicious_identities,
                         fraud_rate=fraud_rate,
                         fraud_savings=fraud_savings)

