from datetime import datetime
from flask_login import UserMixin
from werkzeug.security import generate_password_hash, check_password_hash
from app.database import db


class User(UserMixin, db.Model):
    """User model for developers/store owners who sign up for Relay"""
    __tablename__ = 'users'
    
    id = db.Column(db.Integer, primary_key=True)
    email = db.Column(db.String(120), unique=True, nullable=False, index=True)
    hashed_password = db.Column(db.String(255), nullable=False)
    name = db.Column(db.String(100), nullable=False)
    created_at = db.Column(db.DateTime, nullable=False, default=datetime.utcnow)
    
    # Relationships
    shops = db.relationship('Shop', backref='owner', lazy='dynamic', cascade='all, delete-orphan')
    
    def __repr__(self):
        return f'<User {self.email}>'
    
    def set_password(self, password):
        """Hash and set the user's password"""
        self.hashed_password = generate_password_hash(password)
    
    def check_password(self, password):
        """Check if the provided password matches the hashed password"""
        return check_password_hash(self.hashed_password, password)
    
    def to_dict(self, include_shops=False):
        """Convert user object to dictionary"""
        data = {
            'id': self.id,
            'email': self.email,
            'name': self.name,
            'created_at': self.created_at.isoformat()
        }
        if include_shops:
            data['shops'] = [shop.to_dict(include_rules=False) for shop in self.shops]
        return data

