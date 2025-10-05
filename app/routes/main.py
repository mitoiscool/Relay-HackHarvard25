from flask import Blueprint, render_template, redirect, url_for

# Create the main blueprint
main_bp = Blueprint('main', __name__)


@main_bp.route('/')
def index():
    """Home page route - redirects to login"""
    return redirect(url_for('auth.login'))


@main_bp.route('/about')
def about():
    """About page route"""
    return render_template('about.html')

