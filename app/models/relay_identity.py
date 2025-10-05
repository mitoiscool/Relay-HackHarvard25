from datetime import datetime
from app.database import db
import json


class RelayIdentity(db.Model):
    """RelayIdentity model for end-customers"""
    __tablename__ = 'relay_identities'
    
    id = db.Column(db.Integer, primary_key=True)
    created_at = db.Column(db.DateTime, nullable=False, default=datetime.utcnow)
    
    # Store MFA methods as JSON text
    mfa_methods_json = db.Column(db.Text, default='[]')
    
    # Relationships
    payment_methods = db.relationship('PaymentMethod', backref='identity', lazy='dynamic', cascade='all, delete-orphan')
    verification_events = db.relationship('VerificationEvent', backref='identity', lazy='dynamic')
    
    def __repr__(self):
        return f'<RelayIdentity {self.id}>'
    
    @property
    def mfa_methods(self):
        """Parse MFA methods from JSON"""
        return json.loads(self.mfa_methods_json) if self.mfa_methods_json else []
    
    @mfa_methods.setter
    def mfa_methods(self, value):
        """Store MFA methods as JSON"""
        self.mfa_methods_json = json.dumps(value)
    
    def to_dict(self, include_payment_methods=False):
        """Convert relay identity object to dictionary"""
        data = {
            'id': self.id,
            'created_at': self.created_at.isoformat(),
            'mfa_methods': self.mfa_methods
        }
        if include_payment_methods:
            data['payment_methods'] = [pm.to_dict() for pm in self.payment_methods]
        return data

