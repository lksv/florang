#!/usr/bin/env python3
"""
Debug script for Firestore conversations and vocabulary data.
Use this to diagnose issues with VOCAB_DETECTED markers.

Usage:
    uv run python debug_firestore.py list [--limit N]
    uv run python debug_firestore.py messages <conversation_id>
    uv run python debug_firestore.py insert-debug <user_id>
    uv run python debug_firestore.py vocab <user_id>
"""

import os
import sys
import argparse
from datetime import datetime
from dotenv import load_dotenv

load_dotenv()

import firebase_admin
from firebase_admin import credentials, firestore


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
    print()

    # Get messages
    messages_ref = conv_ref.collection('messages')
    query = messages_ref.order_by('order')

    docs = query.stream()
    count = 0
    has_vocab_markers = False
    has_raw_text = False

    for doc in docs:
        count += 1
        data = doc.to_dict()
        role = data.get('role', 'unknown')
        text = data.get('text', '')
        raw_text = data.get('rawText')
        order = data.get('order', '?')

        print(f"--- Message #{order} ({role.upper()}) ---")
        print(f"Text: {text[:200]}{'...' if len(text) > 200 else ''}")

        if raw_text:
            has_raw_text = True
            print(f"\n[RAW TEXT PRESENT]:")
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
            print(f"    -> Has rawText with VOCAB markers")

    print(f"\nDone! Conversation ID: {conv_ref.id}")
    print(f"You can view it in the History page or run:")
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
        print(f"Arguments:")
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


def main():
    parser = argparse.ArgumentParser(
        description='Debug Firestore conversations and vocabulary',
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog="""
Examples:
  uv run python debug_firestore.py list
  uv run python debug_firestore.py list --limit 5
  uv run python debug_firestore.py messages abc123def456
  uv run python debug_firestore.py toolcalls abc123def456
  uv run python debug_firestore.py insert-debug user123
  uv run python debug_firestore.py vocab user123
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
    else:
        parser.print_help()
        sys.exit(1)


if __name__ == '__main__':
    main()
