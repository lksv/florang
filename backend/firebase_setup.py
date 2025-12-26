"""
Firebase Admin SDK setup
Initializes Firebase for backend token verification
"""

import os
from functools import lru_cache

import firebase_admin
from firebase_admin import credentials, auth


@lru_cache(maxsize=1)
def get_firebase_app():
    """Initialize Firebase Admin SDK (singleton pattern)"""
    # Check if already initialized
    if firebase_admin._apps:
        return firebase_admin.get_app()

    # Try to initialize with service account
    service_account_path = os.environ.get("FIREBASE_SERVICE_ACCOUNT_PATH")

    if service_account_path and os.path.exists(service_account_path):
        cred = credentials.Certificate(service_account_path)
        return firebase_admin.initialize_app(cred)

    # Try Application Default Credentials (for Cloud Run, GCE, etc.)
    try:
        return firebase_admin.initialize_app()
    except ValueError:
        # Already initialized
        return firebase_admin.get_app()


def verify_id_token(id_token: str) -> dict:
    """
    Verify a Firebase ID token and return the decoded token.

    Args:
        id_token: The Firebase ID token to verify

    Returns:
        Decoded token containing user info (uid, email, etc.)

    Raises:
        firebase_admin.auth.InvalidIdTokenError: If token is invalid
        firebase_admin.auth.ExpiredIdTokenError: If token is expired
    """
    get_firebase_app()
    return auth.verify_id_token(id_token)


def get_user(uid: str):
    """
    Get user info from Firebase Auth.

    Args:
        uid: Firebase user ID

    Returns:
        UserRecord object with user details
    """
    get_firebase_app()
    return auth.get_user(uid)
