from flask import Flask
from flask_login import LoginManager
import json
import os


def create_app():
    """Initialize the Flask application"""
    app = Flask(__name__)
    
    # Load configuration from config.json
    config_path = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'config.json')
    config_path = os.path.abspath(config_path)
    
    if os.path.exists(config_path):
        with open(config_path) as config_file:
            config_data = json.load(config_file)
            for key, value in config_data.items():
                app.config[key.upper()] = value
    else:
        # Fallback configuration if config.json doesn't exist
        app.config['SECRET_KEY'] = 'dev-secret-key-change-in-production'
        app.config['DATABASE_URL'] = 'sqlite:///db.sqlite3'
    
    # Set SQLAlchemy database URI
    app.config['SQLALCHEMY_DATABASE_URI'] = app.config.get('DATABASE_URL', 'sqlite:///db.sqlite3')
    app.config['SQLALCHEMY_TRACK_MODIFICATIONS'] = False
    
    # Initialize database
    from app.database import init_db
    init_db(app)
    
    # Initialize Flask-Login
    login_manager = LoginManager()
    login_manager.init_app(app)
    login_manager.login_view = 'auth.login'
    login_manager.login_message = 'Please log in to access this page.'
    login_manager.login_message_category = 'info'
    
    @login_manager.user_loader
    def load_user(user_id):
        from app.models.user import User
        return User.query.get(int(user_id))
    
    # Register blueprints
    from app.routes.main import main_bp
    app.register_blueprint(main_bp)
    
    from app.routes.auth import auth_bp
    app.register_blueprint(auth_bp)
    
    from app.routes.user import user_bp
    app.register_blueprint(user_bp)
    
    from app.routes.shop import shop_bp
    app.register_blueprint(shop_bp)
    
    from app.routes.api import api_bp
    app.register_blueprint(api_bp)
    
    return app

