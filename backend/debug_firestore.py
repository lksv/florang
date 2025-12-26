#!/usr/bin/env python3
"""
Debug script for Firestore conversations and vocabulary data.
Use this to diagnose issues with VOCAB_DETECTED markers.

Usage:
    uv run python debug_firestore.py list [--limit N]
    uv run python debug_firestore.py messages <conversation_id>
    uv run python debug_firestore.py insert-debug <user_id>
    uv run python debug_firestore.py vocab <user_id>
    uv run python debug_firestore.py list-users [--limit N]
    uv run python debug_firestore.py create-user <email> <password>
    uv run python debug_firestore.py verify-user <email> <password>
    uv run python debug_firestore.py set-password <email> <password>
"""

import argparse
import os
import sys

import firebase_admin
from dotenv import load_dotenv
from firebase_admin import credentials, firestore, auth

load_dotenv()


def get_firestore_client():
    """Initialize Firebase and return Firestore client"""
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

    return firestore.client()


def list_conversations(limit: int = 10):
    """List recent conversations"""
    db = get_firestore_client()

    print(f"\n{'='*80}")
    print(f"RECENT CONVERSATIONS (limit: {limit})")
    print(f"{'='*80}\n")

    conversations_ref = db.collection('conversations')
    query = conversations_ref.order_by('startedAt', direction=firestore.Query.DESCENDING).limit(limit)

    docs = query.stream()
    count = 0

    for doc in docs:
        count += 1
        data = doc.to_dict()
        started_at = data.get('startedAt')
        if started_at:
            started_str = started_at.strftime('%Y-%m-%d %H:%M:%S')
        else:
            started_str = 'N/A'

        print(f"ID: {doc.id}")
        print(f"  userId: {data.get('userId', 'N/A')}")
        print(f"  startedAt: {started_str}")
        print(f"  topic: {data.get('topic', 'N/A')}")
        print(f"  status: {data.get('status', 'N/A')}")
        print(f"  messageCount: {data.get('messageCount', 0)}")

        # Credit/Usage information
        total_credits = data.get('totalCredits')
        if total_credits is not None:
            print(f"  --- CREDIT USAGE ---")
            print(f"  totalCredits: {total_credits}")
            print(f"  totalTokens: {data.get('totalTokens', 'N/A')}")
            print(f"  inputTokens: {data.get('inputTokens', 'N/A')}")
            print(f"  outputTokens: {data.get('outputTokens', 'N/A')}")
            print(f"  inputAudioTokens: {data.get('inputAudioTokens', 'N/A')}")
            print(f"  outputAudioTokens: {data.get('outputAudioTokens', 'N/A')}")
            print(f"  cachedTokens: {data.get('cachedTokens', 'N/A')}")
            print(f"  audioDurationSeconds: {data.get('audioDurationSeconds', 'N/A')}")
            print(f"  functionCallCount: {data.get('functionCallCount', 'N/A')}")
        else:
            print(f"  (No credit usage data - conversation created before credit tracking)")
        print()

    if count == 0:
        print("No conversations found.")
    else:
        print(f"Total: {count} conversation(s)")


def show_messages(conversation_id: str):
    """Show all messages for a conversation"""
    db = get_firestore_client()

    print(f"\n{'='*80}")
    print(f"MESSAGES FOR CONVERSATION: {conversation_id}")
    print(f"{'='*80}\n")

    # First, show conversation metadata
    conv_ref = db.collection('conversations').document(conversation_id)
    conv_doc = conv_ref.get()

    if not conv_doc.exists:
        print(f"ERROR: Conversation '{conversation_id}' not found!")
        return

    conv_data = conv_doc.to_dict()
    print(f"Topic: {conv_data.get('topic', 'N/A')}")
    print(f"Status: {conv_data.get('status', 'N/A')}")
    print(f"User ID: {conv_data.get('userId', 'N/A')}")
    print(f"Message Count: {conv_data.get('messageCount', 0)}")

    # Show credit usage at conversation level
    total_credits = conv_data.get('totalCredits')
    if total_credits is not None:
        print(f"\n--- CONVERSATION CREDIT USAGE ---")
        print(f"totalCredits: {total_credits}")
        print(f"totalTokens: {conv_data.get('totalTokens', 'N/A')}")
        print(f"inputTokens: {conv_data.get('inputTokens', 'N/A')}")
        print(f"outputTokens: {conv_data.get('outputTokens', 'N/A')}")
        print(f"inputAudioTokens: {conv_data.get('inputAudioTokens', 'N/A')}")
        print(f"outputAudioTokens: {conv_data.get('outputAudioTokens', 'N/A')}")
        print(f"cachedTokens: {conv_data.get('cachedTokens', 'N/A')}")
        print(f"audioDurationSeconds: {conv_data.get('audioDurationSeconds', 'N/A')}")
        print(f"functionCallCount: {conv_data.get('functionCallCount', 'N/A')}")

        # Calculate credit breakdown
        total_tokens = conv_data.get('totalTokens', 0)
        input_tokens = conv_data.get('inputTokens', 0)
        output_tokens = conv_data.get('outputTokens', 0)
        cached_tokens = conv_data.get('cachedTokens', 0)
        input_audio = conv_data.get('inputAudioTokens', 0)
        output_audio = conv_data.get('outputAudioTokens', 0)

        print(f"\n--- TOKEN BREAKDOWN ---")
        print(f"Text input tokens: {input_tokens - cached_tokens} (excluding cached)")
        print(f"Cached tokens: {cached_tokens}")
        print(f"Text output tokens: {output_tokens - output_audio}")
        print(f"Audio input tokens: {input_audio}")
        print(f"Audio output tokens: {output_audio}")
    else:
        print(f"\n(No credit usage data - conversation created before credit tracking)")
    print()

    # Get messages
    messages_ref = conv_ref.collection('messages')
    query = messages_ref.order_by('order')

    docs = query.stream()
    count = 0
    has_vocab_markers = False
    has_raw_text = False
    total_message_credits = 0

    for doc in docs:
        count += 1
        data = doc.to_dict()
        role = data.get('role', 'unknown')
        text = data.get('text', '')
        raw_text = data.get('rawText')
        order = data.get('order', '?')

        print(f"--- Message #{order} ({role.upper()}) ---")
        print(f"Text: {text[:200]}{'...' if len(text) > 200 else ''}")

        # Show credit info for this message
        msg_credits = data.get('creditsConsumed')
        if msg_credits is not None:
            total_message_credits += msg_credits
            print(f"\n[MESSAGE CREDIT USAGE]:")
            print(f"  creditsConsumed: {msg_credits}")
            print(f"  totalTokens: {data.get('totalTokens', 'N/A')}")
            print(f"  inputTokens: {data.get('inputTokens', 'N/A')}")
            print(f"  outputTokens: {data.get('outputTokens', 'N/A')}")
            print(f"  audioDurationSeconds: {data.get('audioDurationSeconds', 'N/A')}")

        if raw_text:
            has_raw_text = True
            print("\n[RAW TEXT PRESENT]:")
            print(f"  {raw_text[:500]}{'...' if len(raw_text) > 500 else ''}")

            # Check for VOCAB markers
            if '[VOCAB_DETECTED]' in raw_text:
                has_vocab_markers = True
                print("  >>> Contains [VOCAB_DETECTED] marker!")
            if '[VOCAB_REVIEWED]' in raw_text:
                has_vocab_markers = True
                print("  >>> Contains [VOCAB_REVIEWED] marker!")

        print()

    if count == 0:
        print("No messages found in this conversation.")
    else:
        print(f"\nTotal: {count} message(s)")
        print(f"Has rawText fields: {has_raw_text}")
        print(f"Has VOCAB markers: {has_vocab_markers}")
        if total_message_credits > 0:
            print(f"Sum of message credits: {total_message_credits}")


def insert_debug_conversation(user_id: str):
    """Insert a debug conversation with VOCAB_DETECTED markers"""
    db = get_firestore_client()

    print(f"\n{'='*80}")
    print(f"INSERTING DEBUG CONVERSATION FOR USER: {user_id}")
    print(f"{'='*80}\n")

    # Create conversation
    conv_ref = db.collection('conversations').document()
    conv_data = {
        'userId': user_id,
        'startedAt': firestore.SERVER_TIMESTAMP,
        'endedAt': firestore.SERVER_TIMESTAMP,
        'durationMs': 60000,
        'topic': 'greeting',
        'difficulty': 'beginner',
        'voice': 'shimmer',
        'messageCount': 4,
        'userMessageCount': 2,
        'assistantMessageCount': 2,
        'status': 'completed',
        'errorMessage': None,
    }
    conv_ref.set(conv_data)

    print(f"Created conversation: {conv_ref.id}")

    # Create messages
    messages = [
        {
            'id': 'msg-1',
            'role': 'user',
            'text': 'Hello, my name is Jan.',
            'timestamp': firestore.SERVER_TIMESTAMP,
            'order': 1,
        },
        {
            'id': 'msg-2',
            'role': 'assistant',
            'text': 'Hello Jan! Nice to meet you! How are you today?',
            'rawText': 'Hello Jan! Nice to meet you! How are you today? [VOCAB_DETECTED]{"term":"nice to meet you","definition":"a polite greeting when you meet someone","example":"Nice to meet you, my name is Sarah.","reason":"unknown_word","context":"student may not know this phrase","importance":"high","frequency":9,"topics":["greeting"]}[/VOCAB_DETECTED]',
            'timestamp': firestore.SERVER_TIMESTAMP,
            'order': 2,
        },
        {
            'id': 'msg-3',
            'role': 'user',
            'text': 'I am good, thank you. What is your name?',
            'timestamp': firestore.SERVER_TIMESTAMP,
            'order': 3,
        },
        {
            'id': 'msg-4',
            'role': 'assistant',
            'text': "My name is Florang. I'm your English tutor. Great job asking a question!",
            'rawText': "My name is Florang. I'm your English tutor. Great job asking a question! [VOCAB_DETECTED]{\"term\":\"tutor\",\"definition\":\"a teacher who helps you learn\",\"example\":\"My tutor helps me learn English.\",\"reason\":\"vocabulary_gap\",\"context\":\"introducing the word tutor\",\"importance\":\"medium\",\"frequency\":6,\"topics\":[\"greeting\",\"school\"]}[/VOCAB_DETECTED] [VOCAB_REVIEWED]{\"vocabId\":\"test-vocab-123\",\"quality\":4}[/VOCAB_REVIEWED]",
            'timestamp': firestore.SERVER_TIMESTAMP,
            'order': 4,
        },
    ]

    messages_ref = conv_ref.collection('messages')
    for msg in messages:
        messages_ref.add(msg)
        print(f"  Added message: {msg['id']} ({msg['role']})")
        if msg.get('rawText'):
            print("    -> Has rawText with VOCAB markers")

    print(f"\nDone! Conversation ID: {conv_ref.id}")
    print("You can view it in the History page or run:")
    print(f"  uv run python debug_firestore.py messages {conv_ref.id}")


def show_vocabulary(user_id: str):
    """Show vocabulary items for a user"""
    db = get_firestore_client()

    print(f"\n{'='*80}")
    print(f"VOCABULARY FOR USER: {user_id}")
    print(f"{'='*80}\n")

    vocab_ref = db.collection('users').document(user_id).collection('vocabulary')
    docs = vocab_ref.stream()

    count = 0
    for doc in docs:
        count += 1
        data = doc.to_dict()

        print(f"ID: {doc.id}")
        print(f"  term: {data.get('term', 'N/A')}")
        print(f"  definition: {data.get('definition', 'N/A')}")
        print(f"  importance: {data.get('importance', 'N/A')}")
        print(f"  status: {data.get('status', 'N/A')}")
        print(f"  detectedReason: {data.get('detectedReason', 'N/A')}")
        print(f"  sourceTopic: {data.get('sourceTopic', 'N/A')}")
        print(f"  sourceConversationId: {data.get('sourceConversationId', 'N/A')}")
        print()

    if count == 0:
        print("No vocabulary items found for this user.")
        print("\nPossible reasons:")
        print("  1. AI is not outputting [VOCAB_DETECTED] markers")
        print("  2. Vocabulary parsing is not working")
        print("  3. Saving to Firestore is failing")
        print("\nTo debug:")
        print("  1. Run: uv run python debug_firestore.py messages <conversation_id>")
        print("  2. Check if rawText contains [VOCAB_DETECTED] markers")
        print("  3. If no rawText, AI is not outputting markers")
    else:
        print(f"Total: {count} vocabulary item(s)")


def show_toolcalls(conversation_id: str):
    """Show tool calls for a conversation"""
    db = get_firestore_client()

    print(f"\n{'='*80}")
    print(f"TOOL CALLS FOR CONVERSATION: {conversation_id}")
    print(f"{'='*80}\n")

    # First, verify conversation exists
    conv_ref = db.collection('conversations').document(conversation_id)
    conv_doc = conv_ref.get()

    if not conv_doc.exists:
        print(f"ERROR: Conversation '{conversation_id}' not found!")
        return

    conv_data = conv_doc.to_dict()
    print(f"Topic: {conv_data.get('topic', 'N/A')}")
    print(f"Status: {conv_data.get('status', 'N/A')}")
    print()

    # Get tool calls
    toolcalls_ref = conv_ref.collection('toolCalls')
    query = toolcalls_ref.order_by('order')

    docs = query.stream()
    count = 0

    for doc in docs:
        count += 1
        data = doc.to_dict()
        function_name = data.get('functionName', 'unknown')
        call_id = data.get('callId', 'N/A')
        order = data.get('order', '?')
        arguments = data.get('arguments', {})
        output = data.get('output', {})

        print(f"--- Tool Call #{order} ---")
        print(f"ID: {doc.id}")
        print(f"Call ID: {call_id}")
        print(f"Function: {function_name}")
        print("Arguments:")
        for key, value in arguments.items():
            print(f"  {key}: {value}")
        print(f"Output: {output}")
        print()

    if count == 0:
        print("No tool calls found in this conversation.")
        print("\nThis means either:")
        print("  1. The AI didn't call any functions during the conversation")
        print("  2. Tool calls weren't saved to Firestore")
    else:
        print(f"Total: {count} tool call(s)")


def list_users(limit: int = 10):
    """List Firebase Authentication users"""
    # Initialize Firebase if not already done
    get_firestore_client()

    print(f"\n{'='*80}")
    print(f"FIREBASE AUTHENTICATION USERS (limit: {limit})")
    print(f"{'='*80}\n")

    # List users
    page = auth.list_users(max_results=limit)
    count = 0

    for user in page.users:
        count += 1
        print(f"UID: {user.uid}")
        print(f"  Email: {user.email or 'N/A'}")
        print(f"  Display Name: {user.display_name or 'N/A'}")
        print(f"  Email Verified: {user.email_verified}")
        print(f"  Disabled: {user.disabled}")
        print(f"  Created: {user.user_metadata.creation_timestamp}")
        print()

    if count == 0:
        print("No users found.")
    else:
        print(f"Total: {count} user(s)")


def create_user(email: str, password: str):
    """Create a new Firebase Authentication user"""
    # Initialize Firebase if not already done
    get_firestore_client()

    print(f"\n{'='*80}")
    print(f"CREATING USER: {email}")
    print(f"{'='*80}\n")

    try:
        user = auth.create_user(
            email=email,
            password=password,
            email_verified=True
        )
        print(f"✅ Successfully created user!")
        print(f"  UID: {user.uid}")
        print(f"  Email: {user.email}")
        print(f"  Email Verified: {user.email_verified}")
    except auth.EmailAlreadyExistsError:
        print(f"❌ ERROR: User with email '{email}' already exists!")
        print(f"\nTo update password, use:")
        print(f"  uv run python debug_firestore.py set-password {email} <new_password>")
    except Exception as e:
        print(f"❌ ERROR: {e}")


def verify_user(email: str, password: str):
    """Verify if a user exists and check password (note: Firebase doesn't support password verification in Admin SDK)"""
    # Initialize Firebase if not already done
    get_firestore_client()

    print(f"\n{'='*80}")
    print(f"VERIFYING USER: {email}")
    print(f"{'='*80}\n")

    try:
        user = auth.get_user_by_email(email)
        print(f"✅ User exists!")
        print(f"  UID: {user.uid}")
        print(f"  Email: {user.email}")
        print(f"  Email Verified: {user.email_verified}")
        print(f"  Disabled: {user.disabled}")
        print(f"\n⚠️  Note: Firebase Admin SDK cannot verify passwords.")
        print(f"   Password verification only works through client SDKs.")
        print(f"   Use the frontend to test login with this password.")
    except auth.UserNotFoundError:
        print(f"❌ User with email '{email}' not found!")
        print(f"\nTo create this user, run:")
        print(f"  uv run python debug_firestore.py create-user {email} {password}")
    except Exception as e:
        print(f"❌ ERROR: {e}")


def set_password(email: str, password: str):
    """Set/update password for a user"""
    # Initialize Firebase if not already done
    get_firestore_client()

    print(f"\n{'='*80}")
    print(f"SETTING PASSWORD FOR: {email}")
    print(f"{'='*80}\n")

    try:
        user = auth.get_user_by_email(email)
        auth.update_user(user.uid, password=password)
        print(f"✅ Successfully updated password!")
        print(f"  UID: {user.uid}")
        print(f"  Email: {user.email}")
    except auth.UserNotFoundError:
        print(f"❌ User with email '{email}' not found!")
        print(f"\nTo create this user, run:")
        print(f"  uv run python debug_firestore.py create-user {email} {password}")
    except Exception as e:
        print(f"❌ ERROR: {e}")


def list_users_approval(limit: int = 20):
    """List Firebase Authentication users with approval status"""
    # Initialize Firebase if not already done
    get_firestore_client()
    db = firestore.client()

    print(f"\n{'='*80}")
    print(f"FIREBASE AUTH USERS WITH APPROVAL STATUS (limit: {limit})")
    print(f"{'='*80}\n")

    # List users
    page = auth.list_users(max_results=limit)
    count = 0

    for user in page.users:
        count += 1
        # Check Firestore for approval status
        user_doc = db.collection('users').document(user.uid).get()
        approved = user_doc.to_dict().get('approved', False) if user_doc.exists else False

        print(f"UID: {user.uid}")
        print(f"  Email: {user.email or 'N/A'}")
        print(f"  Approved: {approved}")
        print()

    if count == 0:
        print("No users found.")
    else:
        print(f"Total: {count} user(s)")


def set_approved(user_id: str, approved: bool):
    """Set approved field for a user in Firestore"""
    # Initialize Firebase if not already done
    get_firestore_client()
    db = firestore.client()

    print(f"\n{'='*80}")
    print(f"SETTING APPROVED: {user_id} -> {approved}")
    print(f"{'='*80}\n")

    try:
        user_ref = db.collection('users').document(user_id)
        user_ref.update({'approved': approved})
        print(f"✅ Successfully set approved={approved} for user {user_id}")
    except Exception as e:
        print(f"❌ ERROR: {e}")


def main():
    parser = argparse.ArgumentParser(
        description='Debug Firestore conversations and vocabulary',
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog="""
Examples:
  # Conversations
  uv run python debug_firestore.py list
  uv run python debug_firestore.py list --limit 5
  uv run python debug_firestore.py messages abc123def456
  uv run python debug_firestore.py toolcalls abc123def456
  uv run python debug_firestore.py insert-debug user123
  uv run python debug_firestore.py vocab user123

  # Users
  uv run python debug_firestore.py list-users
  uv run python debug_firestore.py create-user test@example.com password123
  uv run python debug_firestore.py verify-user test@example.com password123
  uv run python debug_firestore.py set-password test@example.com newpassword123
  uv run python debug_firestore.py list-users-approval
  uv run python debug_firestore.py set-approved USER_ID true
        """
    )

    subparsers = parser.add_subparsers(dest='command', help='Available commands')

    # list command
    list_parser = subparsers.add_parser('list', help='List recent conversations')
    list_parser.add_argument('--limit', type=int, default=10, help='Maximum number of conversations to show')

    # messages command
    messages_parser = subparsers.add_parser('messages', help='Show messages for a conversation')
    messages_parser.add_argument('conversation_id', help='Conversation ID')

    # insert-debug command
    insert_parser = subparsers.add_parser('insert-debug', help='Insert a debug conversation with VOCAB markers')
    insert_parser.add_argument('user_id', help='User ID to create conversation for')

    # vocab command
    vocab_parser = subparsers.add_parser('vocab', help='Show vocabulary items for a user')
    vocab_parser.add_argument('user_id', help='User ID')

    # toolcalls command
    toolcalls_parser = subparsers.add_parser('toolcalls', help='Show tool calls for a conversation')
    toolcalls_parser.add_argument('conversation_id', help='Conversation ID')

    # list-users command
    list_users_parser = subparsers.add_parser('list-users', help='List Firebase Authentication users')
    list_users_parser.add_argument('--limit', type=int, default=10, help='Maximum number of users to show')

    # create-user command
    create_user_parser = subparsers.add_parser('create-user', help='Create a new Firebase Authentication user')
    create_user_parser.add_argument('email', help='User email')
    create_user_parser.add_argument('password', help='User password')

    # verify-user command
    verify_user_parser = subparsers.add_parser('verify-user', help='Verify if a user exists')
    verify_user_parser.add_argument('email', help='User email')
    verify_user_parser.add_argument('password', help='User password (for reference only)')

    # set-password command
    set_password_parser = subparsers.add_parser('set-password', help='Set/update password for a user')
    set_password_parser.add_argument('email', help='User email')
    set_password_parser.add_argument('password', help='New password')

    # list-users-approval command
    list_approval_parser = subparsers.add_parser('list-users-approval', help='List Firebase Auth users with approval status')
    list_approval_parser.add_argument('--limit', type=int, default=20, help='Maximum number of users to show')

    # set-approved command
    set_approved_parser = subparsers.add_parser('set-approved', help='Set user approval status')
    set_approved_parser.add_argument('user_id', help='User ID')
    set_approved_parser.add_argument('approved', type=str, help='Approved status (true/false)')

    args = parser.parse_args()

    if args.command == 'list':
        list_conversations(args.limit)
    elif args.command == 'messages':
        show_messages(args.conversation_id)
    elif args.command == 'insert-debug':
        insert_debug_conversation(args.user_id)
    elif args.command == 'vocab':
        show_vocabulary(args.user_id)
    elif args.command == 'toolcalls':
        show_toolcalls(args.conversation_id)
    elif args.command == 'list-users':
        list_users(args.limit)
    elif args.command == 'create-user':
        create_user(args.email, args.password)
    elif args.command == 'verify-user':
        verify_user(args.email, args.password)
    elif args.command == 'set-password':
        set_password(args.email, args.password)
    elif args.command == 'list-users-approval':
        list_users_approval(args.limit)
    elif args.command == 'set-approved':
        set_approved(args.user_id, args.approved.lower() == 'true')
    else:
        parser.print_help()
        sys.exit(1)


if __name__ == '__main__':
    main()
