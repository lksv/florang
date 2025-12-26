"""
English Tutor PoC - Backend
FastAPI server for generating ephemeral keys and session configuration
"""

import os
import httpx
from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Depends
from typing import Annotated

load_dotenv()
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from typing import Optional

from auth import get_current_user, CurrentUser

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

    topic_instructions = {
        "greeting": """
# Current Topic: Greetings and Introductions
Practice phrases:
- "Hello! My name is..."
- "What is your name?"
- "How are you?"
- "I am fine, thank you."
- "Nice to meet you!"

Start by greeting the student and asking their name. Then practice basic greeting exchanges.
""",
        "colors": """
# Current Topic: Colors
Practice phrases:
- "What color is this?"
- "My favorite color is..."
- "The sky is blue."
- "The grass is green."

Ask about their favorite color, then practice naming colors of common objects.
""",
        "animals": """
# Current Topic: Animals
Practice phrases:
- "Do you have a pet?"
- "I like dogs/cats..."
- "What sound does a [animal] make?"
- "My favorite animal is..."

Talk about pets and favorite animals. Practice animal names and sounds.
""",
        "family": """
# Current Topic: Family
Practice phrases:
- "This is my mother/father..."
- "I have a brother/sister."
- "How many people are in your family?"

Ask about their family members and practice family vocabulary.
""",
        "food": """
# Current Topic: Food
Practice phrases:
- "I like pizza/ice cream..."
- "What is your favorite food?"
- "I am hungry/thirsty."
- "Can I have some water, please?"

Discuss favorite foods and practice polite requests.
"""
    }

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
    instructions += topic_instructions.get(topic, topic_instructions["greeting"])
    instructions += difficulty_adjustments.get(difficulty, difficulty_adjustments["beginner"])

    # Add vocabulary review section if items provided
    if vocabulary_review and len(vocabulary_review) > 0:
        review_items = "\n".join([
            f'- "{item.term}" (id: {item.id}) - {item.reason}'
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
        }
    ]

    # Build session configuration
    session_config = {
        "model": OPENAI_REALTIME_MODEL,
        "instructions": get_system_instructions(
            config.topic,
            config.difficulty,
            config.vocabularyReview
        ),
        "voice": "shimmer",
        "input_audio_transcription": {
            "model": "whisper-1"
        },
        "turn_detection": {
            "type": "server_vad",
            "threshold": 0.5,
            "prefix_padding_ms": 300,
            "silence_duration_ms": 500
        },
        "tools": tools,
        "tool_choice": "auto"
    }
    
    return EphemeralKeyResponse(
        ephemeral_key=ephemeral_key,
        session_config=session_config
    )


@app.get("/api/topics")
async def get_topics():
    """Get available conversation topics"""
    return {
        "topics": [
            {"id": "greeting", "name": "Greetings", "description": "Learn to say hello and introduce yourself"},
            {"id": "colors", "name": "Colors", "description": "Learn color names"},
            {"id": "animals", "name": "Animals", "description": "Talk about animals and pets"},
            {"id": "family", "name": "Family", "description": "Learn family vocabulary"},
            {"id": "food", "name": "Food", "description": "Discuss favorite foods"},
        ],
        "difficulties": [
            {"id": "beginner", "name": "Beginner", "description": "For complete beginners"},
            {"id": "elementary", "name": "Elementary", "description": "Basic English speakers"},
            {"id": "intermediate", "name": "Intermediate", "description": "More advanced practice"},
        ]
    }


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
