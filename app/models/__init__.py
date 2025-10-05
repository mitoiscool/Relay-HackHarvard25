"""
Models package - contains all database models for Relay
"""
from app.database import db

# Import all models here to make them easily accessible
from app.models.user import User
from app.models.shop import Shop
from app.models.relay_identity import RelayIdentity
from app.models.payment_method import PaymentMethod
from app.models.verification_event import VerificationEvent

__all__ = [
    'db',
    'User',
    'Shop',
    'RelayIdentity',
    'PaymentMethod',
    'VerificationEvent'
]

