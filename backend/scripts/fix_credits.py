#!/usr/bin/env python3
"""
Fix bad credit data in Firestore by clearing totalCredits field.
This will force recalculation on next update.
"""

import firebase_admin
import os
from firebase_admin import credentials, firestore
from dotenv import load_dotenv

load_dotenv()

# Initialize Firebase
if not firebase_admin._apps:
    service_account_path = os.environ.get(
        "FIREBASE_SERVICE_ACCOUNT_PATH",
        "./firebase-service-account.json"
    )
    if os.path.exists(service_account_path):
        cred = credentials.Certificate(service_account_path)
        firebase_admin.initialize_app(cred)
    else:
        # Try Application Default Credentials
        firebase_admin.initialize_app()

db = firestore.client()

def clear_credit_data():
    """Clear totalCredits from all conversations to trigger recalculation."""
    conversations_ref = db.collection('conversations')

    print("Fetching conversations...")
    conversations = list(conversations_ref.stream())
    print(f"Found {len(conversations)} conversations")

    updated = 0
    for conv in conversations:
        data = conv.to_dict()
        total_credits = data.get('totalCredits', 0)

        # If totalCredits is unreasonably large ( > 1 million), clear it
        if total_credits > 1_000_000:
            print(f"Clearing bad data for conversation {conv.id}: {total_credits} credits")
            conv.reference.update({
                'totalCredits': firestore.DELETE_FIELD,
                'inputTokens': firestore.DELETE_FIELD,
                'outputTokens': firestore.DELETE_FIELD,
                'inputAudioTokens': firestore.DELETE_FIELD,
                'outputAudioTokens': firestore.DELETE_FIELD,
                'cachedTokens': firestore.DELETE_FIELD,
                'audioDurationSeconds': firestore.DELETE_FIELD,
                'functionCallCount': firestore.DELETE_FIELD,
            })
            updated += 1

    print(f"\nUpdated {updated} conversations")
    print("Credits will be recalculated on next conversation update")

if __name__ == '__main__':
    clear_credit_data()
