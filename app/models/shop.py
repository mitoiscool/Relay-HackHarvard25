from datetime import datetime
from app.database import db
import json


class Shop(db.Model):
    """Shop model for unique storefronts owned by users"""
    __tablename__ = 'shops'
    
    id = db.Column(db.Integer, primary_key=True)
    owner_id = db.Column(db.Integer, db.ForeignKey('users.id'), nullable=False, index=True)
    name = db.Column(db.String(200), nullable=False, index=True)
    api_key = db.Column(db.String(100), unique=True, nullable=False, index=True)
    api_secret = db.Column(db.String(100), nullable=False)
    created_at = db.Column(db.DateTime, nullable=False, default=datetime.utcnow)
    
    # Store rules as JSON text
    rules_json = db.Column(db.Text, default='[]')
    
    # Relationships
    verification_events = db.relationship('VerificationEvent', backref='shop', lazy='dynamic', cascade='all, delete-orphan')
    
    def __repr__(self):
        return f'<Shop {self.name}>'
    
    @property
    def rules(self):
        """Parse rules from JSON"""
        return json.loads(self.rules_json) if self.rules_json else []
    
    @rules.setter
    def rules(self, value):
        """Store rules as JSON"""
        self.rules_json = json.dumps(value)
    
    def to_dict(self, include_rules=True, include_secret=False):
        """Convert shop object to dictionary"""
        data = {
            'id': self.id,
            'owner_id': self.owner_id,
            'name': self.name,
            'api_key': self.api_key,
            'created_at': self.created_at.isoformat()
        }
        if include_secret:
            data['api_secret'] = self.api_secret
        if include_rules:
            data['rules'] = self.rules
        return data

