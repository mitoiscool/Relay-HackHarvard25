from datetime import datetime
from app.database import db


class VerificationEvent(db.Model):
    """VerificationEvent model for audit logs of verification attempts"""
    __tablename__ = 'verification_events'
    
    id = db.Column(db.Integer, primary_key=True)
    shop_id = db.Column(db.Integer, db.ForeignKey('shops.id'), nullable=False, index=True)
    identity_id = db.Column(db.Integer, db.ForeignKey('relay_identities.id'), nullable=False, index=True)
    payment_fingerprint = db.Column(db.String(255), nullable=False, index=True)
    
    # Status options: 'SUCCESS', 'FAILED', 'PENDING', 'FLAGGED'
    status = db.Column(db.String(20), nullable=False, default='PENDING')
    
    # Additional context
    transaction_amount = db.Column(db.Numeric(10, 2))
    ip_address = db.Column(db.String(45))  # Supports IPv6
    user_agent = db.Column(db.Text)
    notes = db.Column(db.Text)
    
    timestamp = db.Column(db.DateTime, nullable=False, default=datetime.utcnow, index=True)
    
    def __repr__(self):
        return f'<VerificationEvent {self.id} - {self.status}>'
    
    def to_dict(self):
        """Convert verification event object to dictionary"""
        return {
            'id': self.id,
            'shop_id': self.shop_id,
            'identity_id': self.identity_id,
            'payment_fingerprint': self.payment_fingerprint,
            'status': self.status,
            'transaction_amount': str(self.transaction_amount) if self.transaction_amount else None,
            'ip_address': self.ip_address,
            'user_agent': self.user_agent,
            'notes': self.notes,
            'timestamp': self.timestamp.isoformat()
        }

