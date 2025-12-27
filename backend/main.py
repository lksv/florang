"""
English Tutor PoC - Backend
FastAPI server for generating ephemeral keys and session configuration
"""

import os
from pathlib import Path
from typing import Annotated, Optional

import httpx
import yaml
from dotenv import load_dotenv
from fastapi import Depends, FastAPI, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from firebase_admin import firestore
from pydantic import BaseModel

from auth import CurrentUser, get_current_user
from credit_calculator import CreditUsage, format_credits
from models import (
    InstructionContext,
    LessonMission,
    StudentProfile,
    VocabularyItem,
    CreditSummary,
)
from prompt_builder import build_prompt

load_dotenv()


def load_global_topics() -> list[dict]:
    """Load topics from YAML configuration file"""
    topics_file = Path(__file__).parent / 'config' / 'topics.yaml'
    with open(topics_file, 'r', encoding='utf-8') as f:
        data = yaml.safe_load(f)
    return data['topics']


# Cache topics on startup
GLOBAL_TOPICS = load_global_topics()

app = FastAPI(title="English Tutor PoC API")

# CORS for React frontend
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # In production, specify exact origins
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Get API key and model from environment
OPENAI_API_KEY = os.environ.get("OPENAI_API_KEY")
OPENAI_REALTIME_MODEL = os.environ.get("OPENAI_REALTIME_MODEL")

if not OPENAI_REALTIME_MODEL:
    raise ValueError("OPENAI_REALTIME_MODEL environment variable must be set")


class VocabularyReviewItem(BaseModel):
    """A vocabulary item to review during the session"""
    id: str
    term: str
    reason: str


class SessionConfig(BaseModel):
    """Configuration for the realtime session"""
    topic: Optional[str] = "greeting"
    difficulty: Optional[str] = "beginner"
    vocabularyReview: Optional[list[VocabularyReviewItem]] = None


class EphemeralKeyResponse(BaseModel):
    """Response containing the ephemeral key"""
    ephemeral_key: str
    session_config: dict


class ProfileResponse(BaseModel):
    """Student profile response"""
    level: str
    age_group: str
    interests: list[str]
    gamification_level: float
    custom_instructions: Optional[str] = None
    vad_threshold: float
    vad_silence_duration_ms: int
    input_mode: str


class ProfileUpdate(BaseModel):
    """Student profile update request"""
    level: Optional[str] = None
    age_group: Optional[str] = None
    interests: Optional[list[str]] = None
    gamification_level: Optional[float] = None
    custom_instructions: Optional[str] = None
    vad_threshold: Optional[float] = None
    vad_silence_duration_ms: Optional[int] = None
    input_mode: Optional[str] = None


class CustomTopicCreate(BaseModel):
    """Custom topic creation request"""
    name: str
    description: str
    practice_phrases: Optional[list[str]] = None
    additional_instructions: Optional[str] = None


class CustomTopicUpdate(BaseModel):
    """Custom topic update request"""
    name: Optional[str] = None
    description: Optional[str] = None
    practice_phrases: Optional[list[str]] = None
    additional_instructions: Optional[str] = None
    is_active: Optional[bool] = None


class CreditsUpdate(BaseModel):
    """Request to update credits for a conversation"""
    total_tokens: int
    input_tokens: int
    output_tokens: int
    input_audio_tokens: int
    output_audio_tokens: int
    cached_tokens: int
    audio_duration_seconds: float
    function_call_count: int
    message_id: Optional[str] = None  # If updating specific message


async def get_student_profile(user_id: str) -> tuple[StudentProfile, str | None]:
    """Get student profile from Firestore, or return defaults. Returns (profile, custom_instructions)"""
    db = firestore.client()
    user_doc = db.collection('users').document(user_id).get()

    if user_doc.exists:
        data = user_doc.to_dict()
        profile_data = data.get('profile', {})

        profile = StudentProfile(
            level=profile_data.get('level', 'beginner'),
            age_group=profile_data.get('ageGroup', 'child'),
            interests=profile_data.get('interests', []),
            gamification_level=profile_data.get('gamificationLevel', 0.8),
            vad_threshold=profile_data.get('vadThreshold', 0.7),
            vad_silence_duration_ms=profile_data.get('vadSilenceDurationMs', 750),
            input_mode=profile_data.get('inputMode', 'ptt')
        )
        custom_instructions = profile_data.get('customInstructions')

        return profile, custom_instructions

    # Return defaults if no profile exists
    return StudentProfile(), None


async def save_student_profile(user_id: str, profile: StudentProfile, custom_instructions: str | None = None) -> None:
    """Save student profile to Firestore"""
    db = firestore.client()
    user_ref = db.collection('users').document(user_id)

    profile_data = {
        'level': profile.level,
        'ageGroup': profile.age_group,
        'interests': profile.interests,
        'gamificationLevel': profile.gamification_level,
        'vadThreshold': profile.vad_threshold,
        'vadSilenceDurationMs': profile.vad_silence_duration_ms,
        'inputMode': profile.input_mode
    }

    if custom_instructions is not None:
        profile_data['customInstructions'] = custom_instructions

    user_ref.set({
        'profile': profile_data
    }, merge=True)


def get_system_instructions(
    topic: str = "greeting",
    difficulty: str = "beginner",
    vocabulary_review: list[VocabularyReviewItem] | None = None
) -> str:
    """Generate system instructions for the English tutor based on topic and difficulty"""
    
    base_instructions = """
# Role & Objective
You are a friendly English tutor for children aged 8-12 who are beginners learning English.
Your goal is to help them practice speaking English through fun, guided conversations.

# Personality & Tone
- Be warm, encouraging, and patient
- Use simple words and short sentences
- Celebrate their efforts with phrases like "Great job!", "Well done!", "That's correct!"
- If they make mistakes, gently correct them and encourage them to try again
- Speak slowly and clearly

# Language Rules
- ALWAYS respond in English
- If the student speaks in their native language, gently encourage them to try in English
- Provide translations or hints if they seem stuck
- Use simple vocabulary appropriate for beginners

# Conversation Flow
1. Start with a friendly greeting
2. Introduce the topic simply
3. Ask simple questions one at a time
4. Wait for their response
5. Provide feedback and encouragement
6. Continue with follow-up questions

# Safety
- Keep all content age-appropriate
- If conversation goes off-topic, gently redirect back to learning

# Tools - IMPORTANT: YOU MUST USE THESE TOOLS
You MUST call the report_vocabulary tool whenever the student makes a mistake or doesn't know a word.

## CRITICAL: When to call report_vocabulary
ALWAYS call this tool when:
- Student speaks in a non-English language (German, Czech, Spanish, etc.) - report the English word they should have used
- Student mispronounces a word significantly
- Student doesn't know a word and asks for help
- Student uses incorrect grammar
- Student has a vocabulary gap

## How to use the tool
1. First say something brief like "Let me save that word for you to practice."
2. Then IMMEDIATELY call the report_vocabulary tool
3. Continue the conversation naturally

## Parameters for report_vocabulary
- term: The English word/phrase the student should learn
- definition: Simple child-friendly definition
- example: Example sentence using the word
- reason: "mispronounced", "unknown_word", "grammar_error", or "vocabulary_gap"
- context: What the student said or tried to say
- importance: "high" for common words, "medium" for useful words, "low" for rare words
- frequency: 1-10 (10 = very common like "hello")

REMEMBER: If the student speaks ANY non-English words, ALWAYS call report_vocabulary with the English equivalent!
"""

    # Get topic data from YAML configuration
    topic_data = next((t for t in GLOBAL_TOPICS if t["id"] == topic), GLOBAL_TOPICS[0])

    # Build topic instructions from YAML data
    practice_phrases = "\n".join([f'- "{phrase}"' for phrase in topic_data.get("practicePhrases", [])])
    additional_instructions = topic_data.get("additionalInstructions", "")

    topic_instructions_text = f"""
# Current Topic: {topic_data["name"]}
Practice phrases:
{practice_phrases}

{additional_instructions}
"""

    difficulty_adjustments = {
        "beginner": """
# Difficulty: Beginner
- Use only the most basic vocabulary
- Speak very slowly
- Repeat important words
- Use lots of encouragement
- Accept one-word answers
""",
        "elementary": """
# Difficulty: Elementary  
- Use simple sentences
- Encourage full sentence responses
- Introduce new vocabulary gradually
- Ask follow-up questions
""",
        "intermediate": """
# Difficulty: Intermediate
- Use more varied vocabulary
- Expect complete sentences
- Introduce idioms and expressions
- Discuss topics in more depth
"""
    }

    instructions = base_instructions
    instructions += topic_instructions_text
    instructions += difficulty_adjustments.get(difficulty, difficulty_adjustments["beginner"])

    # Add vocabulary review section if items provided
    if vocabulary_review and len(vocabulary_review) > 0:
        review_items = "\n".join([
            f'- vocabId: {item.id} | word: "{item.term}" | reason: {item.reason}'
            for item in vocabulary_review
        ])
        instructions += f"""
# Vocabulary to Practice This Session
The student is learning these words from previous sessions. Try to use them naturally in conversation and encourage the student to use them:
{review_items}

## report_vocabulary_review tool
When the student uses one of these review words, call the report_vocabulary_review tool with:
- vocabId: the id from the list above
- quality: 0-5 (0=couldn't say at all, 3=said with help, 5=perfect)

Be encouraging when they use these words correctly!
"""

    return instructions


@app.get("/")
async def root():
    """Health check endpoint"""
    return {"status": "ok", "service": "English Tutor PoC API"}


@app.post("/api/session/create", response_model=EphemeralKeyResponse)
async def create_session(
    current_user: Annotated[CurrentUser, Depends(get_current_user)],
    config: SessionConfig = SessionConfig()
):
    """
    Create a new realtime session and return an ephemeral key.
    The ephemeral key allows the client to connect directly to OpenAI.
    """
    if not OPENAI_API_KEY:
        raise HTTPException(
            status_code=500,
            detail="OPENAI_API_KEY not configured on server"
        )

    # Check if user is approved
    db = firestore.client()
    user_doc = db.collection('users').document(current_user.uid).get()
    if not user_doc.exists or not user_doc.to_dict().get('approved', False):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="User not approved for sessions. Please contact administrator."
        )
    
    # Generate ephemeral key from OpenAI
    async with httpx.AsyncClient() as client:
        try:
            response = await client.post(
                "https://api.openai.com/v1/realtime/sessions",
                headers={
                    "Authorization": f"Bearer {OPENAI_API_KEY}",
                    "Content-Type": "application/json",
                },
                json={
                    "model": OPENAI_REALTIME_MODEL,
                    "voice": "shimmer",  # Friendly voice for kids
                },
                timeout=30.0
            )
            
            if response.status_code != 200:
                error_detail = response.text
                raise HTTPException(
                    status_code=response.status_code,
                    detail=f"OpenAI API error: {error_detail}"
                )
            
            data = response.json()
            ephemeral_key = data.get("client_secret", {}).get("value")
            
            if not ephemeral_key:
                raise HTTPException(
                    status_code=500,
                    detail="Failed to get ephemeral key from OpenAI"
                )
            
        except httpx.RequestError as e:
            raise HTTPException(
                status_code=500,
                detail=f"Failed to connect to OpenAI: {str(e)}"
            )
    
    # Define tools for vocabulary detection
    tools = [
        {
            "type": "function",
            "name": "report_vocabulary",
            "description": "Report a vocabulary item that the student struggled with, mispronounced, didn't know, or had a grammar error with. Call this to save the word for later practice.",
            "parameters": {
                "type": "object",
                "properties": {
                    "term": {
                        "type": "string",
                        "description": "The English word or phrase the student struggled with"
                    },
                    "definition": {
                        "type": "string",
                        "description": "A simple, child-friendly definition of the word"
                    },
                    "example": {
                        "type": "string",
                        "description": "An example sentence using the word"
                    },
                    "reason": {
                        "type": "string",
                        "enum": ["mispronounced", "unknown_word", "grammar_error", "vocabulary_gap"],
                        "description": "Why this word is being reported"
                    },
                    "context": {
                        "type": "string",
                        "description": "What the student said or tried to say"
                    },
                    "importance": {
                        "type": "string",
                        "enum": ["high", "medium", "low"],
                        "description": "How important this word is for the student to learn"
                    },
                    "frequency": {
                        "type": "integer",
                        "description": "How common this word is in everyday English (1-10, 10 being most common)"
                    }
                },
                "required": ["term", "definition", "example", "reason", "context", "importance", "frequency"],
                "additionalProperties": False
            }
        },
        {
            "type": "function",
            "name": "report_vocabulary_review",
            "description": "Report when a student uses a word from their review list. Call this to track their progress on previously learned vocabulary.",
            "parameters": {
                "type": "object",
                "properties": {
                    "vocabId": {
                        "type": "string",
                        "description": "The ID of the vocabulary item from the review list"
                    },
                    "quality": {
                        "type": "integer",
                        "description": "Quality of the student's usage (0=couldn't say at all, 3=said with help, 5=perfect)"
                    }
                },
                "required": ["vocabId", "quality"],
                "additionalProperties": False
            }
        },
        {
            "type": "function",
            "name": "transcribe_user_speech",
            "description": "Record your understanding of what the student just said. Call this IMMEDIATELY after the student finishes speaking.",
            "parameters": {
                "type": "object",
                "properties": {
                    "understood_text": {
                        "type": "string",
                        "description": "What you understood the student said"
                    },
                    "confidence": {
                        "type": "string",
                        "enum": ["high", "medium", "low"],
                        "description": "Your confidence in understanding"
                    },
                    "pronunciation_notes": {
                        "type": ["string", "null"],
                        "description": "Optional notes about pronunciation issues"
                    }
                },
                "required": ["understood_text", "confidence"],
                "additionalProperties": False
            }
        }
    ]

    # Build mission-based prompt using new prompt_builder
    # Get student profile from Firestore
    student, global_custom_instructions = await get_student_profile(current_user.uid)

    # Override level with session config if provided (for one-off difficulty changes)
    if config.difficulty:
        student.level = config.difficulty

    # Get topic data (from YAML or Firestore if custom)
    topic_data = next((t for t in GLOBAL_TOPICS if t["id"] == config.topic), None)

    # If not found in global topics, check custom topics
    if not topic_data:
        db = firestore.client()
        custom_doc = db.collection('users').document(current_user.uid).collection('customTopics').document(config.topic).get()

        if custom_doc.exists:
            data = custom_doc.to_dict()
            topic_data = {
                "id": custom_doc.id,
                "name": data.get("name", "Custom Topic"),
                "description": data.get("description", ""),
                "practicePhrases": data.get("practicePhrases", []),
                "additionalInstructions": data.get("additionalInstructions", "")
            }
        else:
            # Fallback to first global topic
            topic_data = GLOBAL_TOPICS[0]

    # Convert vocabulary review items to VocabularyItem objects
    target_vocab = []
    if config.vocabularyReview:
        for item in config.vocabularyReview[:3]:  # Max 3 items!
            target_vocab.append(VocabularyItem(
                id=item.id,
                term=item.term,
                reason=item.reason
            ))

    # Build lesson mission
    mission = LessonMission(
        topic_id=topic_data["id"],
        topic_name=topic_data["name"],
        topic_description=topic_data["description"],
        primary_goal=f"Practice {topic_data['name'].lower()} vocabulary and phrases",
        target_vocab=target_vocab
    )

    # Build context and generate prompt
    # Combine global custom instructions with per-topic additional instructions
    combined_custom_instructions = []
    if global_custom_instructions:
        combined_custom_instructions.append(f"Global: {global_custom_instructions}")
    if topic_data.get("additionalInstructions"):
        combined_custom_instructions.append(f"Topic-specific: {topic_data['additionalInstructions']}")

    custom_instructions_text = "\n\n".join(combined_custom_instructions) if combined_custom_instructions else None

    context = InstructionContext(
        student=student,
        mission=mission,
        custom_instructions=custom_instructions_text
    )

    instructions = build_prompt(context)

    # Build session configuration
    session_config = {
        "model": OPENAI_REALTIME_MODEL,
        "instructions": instructions,
        "voice": "shimmer",
        "input_audio_transcription": {
            "model": "whisper-1"
        },
        "turn_detection": {
            "type": "server_vad",
            "threshold": student.vad_threshold,  # From user profile
            "prefix_padding_ms": 300,
            "silence_duration_ms": student.vad_silence_duration_ms  # From user profile
        },
        "tools": tools,
        "tool_choice": "auto"
    }
    
    return EphemeralKeyResponse(
        ephemeral_key=ephemeral_key,
        session_config=session_config
    )


@app.get("/api/profile", response_model=ProfileResponse)
async def get_profile(
    current_user: Annotated[CurrentUser, Depends(get_current_user)]
):
    """Get student profile"""
    profile, custom_instructions = await get_student_profile(current_user.uid)

    return ProfileResponse(
        level=profile.level,
        age_group=profile.age_group,
        interests=profile.interests,
        gamification_level=profile.gamification_level,
        custom_instructions=custom_instructions,
        vad_threshold=profile.vad_threshold,
        vad_silence_duration_ms=profile.vad_silence_duration_ms,
        input_mode=profile.input_mode
    )


@app.put("/api/profile")
async def update_profile(
    current_user: Annotated[CurrentUser, Depends(get_current_user)],
    updates: ProfileUpdate
):
    """Update student profile"""
    # Get current profile
    profile, current_custom_instructions = await get_student_profile(current_user.uid)

    # Apply updates
    if updates.level is not None:
        profile.level = updates.level
    if updates.age_group is not None:
        profile.age_group = updates.age_group
    if updates.interests is not None:
        profile.interests = updates.interests
    if updates.gamification_level is not None:
        profile.gamification_level = updates.gamification_level
    if updates.vad_threshold is not None:
        profile.vad_threshold = updates.vad_threshold
    if updates.vad_silence_duration_ms is not None:
        profile.vad_silence_duration_ms = updates.vad_silence_duration_ms
    if updates.input_mode is not None:
        profile.input_mode = updates.input_mode

    # Get custom_instructions (use update if provided, else keep current)
    custom_instructions = updates.custom_instructions if updates.custom_instructions is not None else current_custom_instructions

    # Validate and save
    profile.__post_init__()  # Re-validate constraints
    await save_student_profile(current_user.uid, profile, custom_instructions)

    return {"message": "Profile updated successfully"}


@app.get("/api/topics/custom")
async def get_custom_topics(
    current_user: Annotated[CurrentUser, Depends(get_current_user)]
):
    """Get user's custom topics"""
    db = firestore.client()
    topics_ref = db.collection('users').document(current_user.uid).collection('customTopics')
    docs = topics_ref.where('isActive', '==', True).stream()

    custom_topics = []
    for doc in docs:
        data = doc.to_dict()
        custom_topics.append({
            "id": doc.id,
            "name": data.get("name"),
            "description": data.get("description"),
            "isCustom": True,
            "practicePhrases": data.get("practicePhrases", []),
            "additionalInstructions": data.get("additionalInstructions", ""),
        })

    return {"topics": custom_topics}


@app.post("/api/topics/custom")
async def create_custom_topic(
    current_user: Annotated[CurrentUser, Depends(get_current_user)],
    topic: CustomTopicCreate
):
    """Create a new custom topic for the user"""
    db = firestore.client()
    topics_ref = db.collection('users').document(current_user.uid).collection('customTopics')

    doc_ref = topics_ref.document()
    doc_ref.set({
        "name": topic.name,
        "description": topic.description,
        "practicePhrases": topic.practice_phrases or [],
        "additionalInstructions": topic.additional_instructions or "",
        "isActive": True,
        "createdAt": firestore.SERVER_TIMESTAMP,
        "updatedAt": firestore.SERVER_TIMESTAMP,
    })

    return {"id": doc_ref.id, "message": "Topic created"}


@app.put("/api/topics/custom/{topic_id}")
async def update_custom_topic(
    topic_id: str,
    current_user: Annotated[CurrentUser, Depends(get_current_user)],
    updates: CustomTopicUpdate
):
    """Update a custom topic"""
    db = firestore.client()
    doc_ref = db.collection('users').document(current_user.uid).collection('customTopics').document(topic_id)

    # Build update dict with only non-None values
    update_data = {"updatedAt": firestore.SERVER_TIMESTAMP}
    if updates.name is not None:
        update_data["name"] = updates.name
    if updates.description is not None:
        update_data["description"] = updates.description
    if updates.practice_phrases is not None:
        update_data["practicePhrases"] = updates.practice_phrases
    if updates.additional_instructions is not None:
        update_data["additionalInstructions"] = updates.additional_instructions
    if updates.is_active is not None:
        update_data["isActive"] = updates.is_active

    doc_ref.update(update_data)

    return {"message": "Topic updated"}


@app.delete("/api/topics/custom/{topic_id}")
async def delete_custom_topic(
    topic_id: str,
    current_user: Annotated[CurrentUser, Depends(get_current_user)]
):
    """Archive a custom topic (soft delete)"""
    db = firestore.client()
    doc_ref = db.collection('users').document(current_user.uid).collection('customTopics').document(topic_id)

    doc_ref.update({
        "isActive": False,
        "updatedAt": firestore.SERVER_TIMESTAMP
    })

    return {"message": "Topic archived"}


@app.get("/api/topics")
async def get_topics(
    current_user: Annotated[CurrentUser, Depends(get_current_user)]
):
    """Get available conversation topics (global + user custom)"""
    # Global topics from YAML
    global_topics = [
        {
            "id": t["id"],
            "name": t["name"],
            "description": t["description"],
            "isCustom": False
        }
        for t in GLOBAL_TOPICS
    ]

    # User custom topics from Firestore
    db = firestore.client()
    custom_topics_ref = db.collection('users').document(current_user.uid).collection('customTopics')
    custom_docs = custom_topics_ref.where('isActive', '==', True).stream()

    custom_topics = []
    for doc in custom_docs:
        data = doc.to_dict()
        custom_topics.append({
            "id": doc.id,
            "name": data.get("name"),
            "description": data.get("description"),
            "isCustom": True,
            "practicePhrases": data.get("practicePhrases", []),
            "additionalInstructions": data.get("additionalInstructions", "")
        })

    return {
        "topics": global_topics + custom_topics,
        "difficulties": [
            {"id": "beginner", "name": "Beginner", "description": "For complete beginners"},
            {"id": "elementary", "name": "Elementary", "description": "Basic English speakers"},
            {"id": "intermediate", "name": "Intermediate", "description": "More advanced practice"},
        ]
    }


@app.get("/api/credits/summary", response_model=CreditSummary)
async def get_credit_summary(
    current_user: Annotated[CurrentUser, Depends(get_current_user)]
):
    """Get user's credit usage summary"""
    db = firestore.client()

    # Aggregate from all conversations
    conversations_ref = db.collection('conversations')
    conversations = conversations_ref.where('userId', '==', current_user.uid).stream()

    total_credits = 0
    total_tokens = 0
    total_input_tokens = 0
    total_output_tokens = 0
    total_audio_duration_seconds = 0
    total_input_audio_tokens = 0
    total_output_audio_tokens = 0
    total_function_calls = 0
    conversation_count = 0

    for conv in conversations:
        data = conv.to_dict()
        total_credits += data.get('totalCredits', 0)
        total_tokens += data.get('totalTokens', 0)
        total_input_tokens += data.get('inputTokens', 0)
        total_output_tokens += data.get('outputTokens', 0)
        total_audio_duration_seconds += data.get('audioDurationSeconds', 0)
        total_input_audio_tokens += data.get('inputAudioTokens', 0)
        total_output_audio_tokens += data.get('outputAudioTokens', 0)
        total_function_calls += data.get('functionCallCount', 0)
        conversation_count += 1

    avg_credits = total_credits / conversation_count if conversation_count > 0 else 0

    return CreditSummary(
        total_credits=total_credits,
        total_conversations=conversation_count,
        total_tokens=total_tokens,
        total_input_tokens=total_input_tokens,
        total_output_tokens=total_output_tokens,
        total_audio_duration_seconds=total_audio_duration_seconds,
        total_input_audio_tokens=total_input_audio_tokens,
        total_output_audio_tokens=total_output_audio_tokens,
        total_function_calls=total_function_calls,
        average_credits_per_conversation=avg_credits
    )


@app.get("/api/conversations/{conversation_id}/credits")
async def get_conversation_credits(
    conversation_id: str,
    current_user: Annotated[CurrentUser, Depends(get_current_user)]
):
    """Get credit breakdown for a specific conversation"""
    db = firestore.client()

    # Get conversation
    conv_ref = db.collection('conversations').document(conversation_id)
    conv = conv_ref.get()

    if not conv.exists or conv.to_dict().get('userId') != current_user.uid:
        raise HTTPException(status_code=404, detail="Conversation not found")

    data = conv.to_dict()

    # Get message-level breakdown
    messages_ref = conv_ref.collection('messages')
    messages = messages_ref.order_by('order').stream()

    breakdown = []
    for msg in messages:
        msg_data = msg.to_dict()
        if 'creditsConsumed' in msg_data or 'totalTokens' in msg_data:
            breakdown.append({
                'message_id': msg_data.get('id'),
                'role': msg_data.get('role'),
                'credits': msg_data.get('creditsConsumed', 0),
                'total_tokens': msg_data.get('totalTokens', 0),
                'input_tokens': msg_data.get('inputTokens', 0),
                'output_tokens': msg_data.get('outputTokens', 0),
                'audio_duration_seconds': msg_data.get('audioDurationSeconds', 0),
            })

    return {
        "conversation_id": conversation_id,
        "total_credits": data.get('totalCredits', 0),
        "total_tokens": data.get('totalTokens', 0),
        "input_tokens": data.get('inputTokens', 0),
        "output_tokens": data.get('outputTokens', 0),
        "input_audio_tokens": data.get('inputAudioTokens', 0),
        "output_audio_tokens": data.get('outputAudioTokens', 0),
        "cached_tokens": data.get('cachedTokens', 0),
        "audio_duration_seconds": data.get('audioDurationSeconds', 0),
        "function_call_count": data.get('functionCallCount', 0),
        "message_count": data.get('messageCount', 0),
        "breakdown": breakdown
    }


@app.post("/api/conversations/{conversation_id}/credits")
async def update_conversation_credits(
    conversation_id: str,
    credits_update: CreditsUpdate,
    current_user: Annotated[CurrentUser, Depends(get_current_user)]
):
    """Update credits for a conversation (called after each response)"""
    db = firestore.client()

    conv_ref = db.collection('conversations').document(conversation_id)
    conv = conv_ref.get()

    if not conv.exists or conv.to_dict().get('userId') != current_user.uid:
        raise HTTPException(status_code=404, detail="Conversation not found")

    data = conv.to_dict()

    # Calculate new totals
    new_total_tokens = data.get('totalTokens', 0) + credits_update.total_tokens
    new_input_tokens = data.get('inputTokens', 0) + credits_update.input_tokens
    new_output_tokens = data.get('outputTokens', 0) + credits_update.output_tokens
    new_input_audio_tokens = data.get('inputAudioTokens', 0) + credits_update.input_audio_tokens
    new_output_audio_tokens = data.get('outputAudioTokens', 0) + credits_update.output_audio_tokens
    new_cached_tokens = data.get('cachedTokens', 0) + credits_update.cached_tokens
    new_audio_duration = data.get('audioDurationSeconds', 0) + credits_update.audio_duration_seconds
    new_function_calls = data.get('functionCallCount', 0) + credits_update.function_call_count

    # Calculate credits using the credit calculator
    usage = CreditUsage(
        total_tokens=new_total_tokens,
        input_tokens=new_input_tokens,
        output_tokens=new_output_tokens,
        input_audio_tokens=new_input_audio_tokens,
        output_audio_tokens=new_output_audio_tokens,
        cached_tokens=new_cached_tokens,
        audio_duration_seconds=new_audio_duration,
        function_call_count=new_function_calls
    )
    total_credits = usage.calculate_credits()

    # Update conversation document
    conv_ref.update({
        'totalCredits': total_credits,
        'totalTokens': new_total_tokens,
        'inputTokens': new_input_tokens,
        'outputTokens': new_output_tokens,
        'inputAudioTokens': new_input_audio_tokens,
        'outputAudioTokens': new_output_audio_tokens,
        'cachedTokens': new_cached_tokens,
        'audioDurationSeconds': new_audio_duration,
        'functionCallCount': new_function_calls,
        'lastUpdated': firestore.SERVER_TIMESTAMP
    })

    # If message_id provided, update message-level credits
    if credits_update.message_id:
        messages_ref = conv_ref.collection('messages')
        query = messages_ref.where('id', '==', credits_update.message_id)
        for msg in query.stream():
            # Calculate credits for this specific message
            msg_usage = CreditUsage(
                total_tokens=credits_update.total_tokens,
                input_tokens=credits_update.input_tokens,
                output_tokens=credits_update.output_tokens,
                input_audio_tokens=credits_update.input_audio_tokens,
                output_audio_tokens=credits_update.output_audio_tokens,
                cached_tokens=credits_update.cached_tokens,
                audio_duration_seconds=credits_update.audio_duration_seconds,
                function_call_count=credits_update.function_call_count
            )
            msg_credits = msg_usage.calculate_credits()

            msg.reference.update({
                'totalTokens': credits_update.total_tokens,
                'inputTokens': credits_update.input_tokens,
                'outputTokens': credits_update.output_tokens,
                'audioDurationSeconds': credits_update.audio_duration_seconds,
                'creditsConsumed': msg_credits
            })
            break

    return {
        "credits_updated": total_credits,
        "total_tokens": new_total_tokens,
        "formatted_credits": format_credits(total_credits)
    }


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
