from datetime import datetime
from app.database import db


class PaymentMethod(db.Model):
    """PaymentMethod model linked to RelayIdentities"""
    __tablename__ = 'payment_methods'
    
    id = db.Column(db.Integer, primary_key=True)
    identity_id = db.Column(db.Integer, db.ForeignKey('relay_identities.id'), nullable=False, index=True)
    vendor = db.Column(db.String(50), nullable=False)  # e.g., 'STRIPE', 'PAYPAL'
    fingerprint = db.Column(db.String(255), nullable=False, index=True)
    
    # Additional payment method metadata
    last_four = db.Column(db.String(4))
    brand = db.Column(db.String(50))  # e.g., 'Visa', 'Mastercard'
    exp_month = db.Column(db.Integer)
    exp_year = db.Column(db.Integer)
    
    created_at = db.Column(db.DateTime, nullable=False, default=datetime.utcnow)
    is_verified = db.Column(db.Boolean, default=False)
    
    def __repr__(self):
        return f'<PaymentMethod {self.vendor}:{self.fingerprint[:8]}...>'
    
    def to_dict(self):
        """Convert payment method object to dictionary"""
        return {
            'id': self.id,
            'identity_id': self.identity_id,
            'vendor': self.vendor,
            'fingerprint': self.fingerprint,
            'last_four': self.last_four,
            'brand': self.brand,
            'exp_month': self.exp_month,
            'exp_year': self.exp_year,
            'created_at': self.created_at.isoformat(),
            'is_verified': self.is_verified
        }

