from flask_sqlalchemy import SQLAlchemy
from flask_migrate import Migrate

# Initialize SQLAlchemy and Migrate
db = SQLAlchemy()
migrate = Migrate()


def init_db(app):
    """Initialize database with Flask app"""
    db.init_app(app)
    migrate.init_app(app, db)
    
    # Import all models to register them with SQLAlchemy
    from app.models import (  # noqa: F401
        user,
        shop,
        relay_identity,
        payment_method,
        verification_event
    )

