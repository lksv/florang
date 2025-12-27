"""
Data models for English Tutor instruction system.

Based on instruction-access.md philosophy:
- StudentProfile: Who is the student
- LessonMission: What is the current lesson objective
- InstructionContext: Full context for prompt generation
"""

from dataclasses import dataclass, field
from typing import List, Optional


@dataclass
class StudentProfile:
    """
    Student profile - stored in Firestore users/{userId}.

    Attributes:
        level: Student's English level (beginner, elementary, intermediate)
        age_group: Age category affecting teaching style (child, teen, adult)
        interests: List of interests for personalization
        gamification_level: How playful the lessons should be (0.0-1.0)
        vad_threshold: Voice Activity Detection sensitivity (0.0-1.0)
        vad_silence_duration_ms: Milliseconds of silence before turn ends (200-2000)
        input_mode: User's preferred input mode (ptt or vad)
    """
    level: str = "beginner"  # "beginner", "elementary", "intermediate"
    age_group: str = "child"  # "child" (6-12), "teen" (13-17), "adult" (18+)
    interests: List[str] = field(default_factory=list)  # ["dragons", "cars", "music"]
    gamification_level: float = 0.8  # 0.0 (formal) to 1.0 (pure game)
    vad_threshold: float = 0.7  # VAD sensitivity (0.0-1.0)
    vad_silence_duration_ms: int = 750  # Silence before turn ends (ms)
    input_mode: str = "ptt"  # "ptt" (push-to-talk) or "vad" (voice activity detection)

    def __post_init__(self):
        # Clamp gamification_level to valid range
        self.gamification_level = max(0.0, min(1.0, self.gamification_level))

        # Clamp vad_threshold to valid range
        self.vad_threshold = max(0.0, min(1.0, self.vad_threshold))

        # Clamp silence duration to reasonable range
        self.vad_silence_duration_ms = max(200, min(2000, self.vad_silence_duration_ms))

        # Validate level
        valid_levels = ["beginner", "elementary", "intermediate"]
        if self.level not in valid_levels:
            self.level = "beginner"

        # Validate age_group
        valid_age_groups = ["child", "teen", "adult"]
        if self.age_group not in valid_age_groups:
            self.age_group = "child"

        # Validate input_mode
        valid_input_modes = ["ptt", "vad"]
        if self.input_mode not in valid_input_modes:
            self.input_mode = "ptt"


@dataclass
class VocabularyItem:
    """A vocabulary item for review during the lesson."""
    id: str
    term: str
    reason: str  # Why this word needs practice


@dataclass
class LessonMission:
    """
    Mission for the current lesson - constructed dynamically per session.

    Key principle from instruction-access.md:
    "Define ONE main mission instead of list of requirements.
    LLM works better with a clear goal."

    Attributes:
        topic_id: Topic identifier
        topic_name: Human-readable topic name
        topic_description: What this topic covers
        primary_goal: Main objective for this lesson
        target_vocab: Words to practice (MAX 3 to avoid overwhelming the model)
        game_mode: Optional game mode (auto-selected based on topic and gamification_level)
    """
    topic_id: str
    topic_name: str
    topic_description: str
    primary_goal: str  # e.g., "Practice greeting phrases"
    target_vocab: List[VocabularyItem] = field(default_factory=list)  # MAX 3 words!
    game_mode: Optional[str] = None  # "roleplay", "i_spy", "quiz", "story"

    def __post_init__(self):
        # Limit vocabulary to max 3 items (key principle from instruction-access.md)
        if len(self.target_vocab) > 3:
            self.target_vocab = self.target_vocab[:3]


@dataclass
class InstructionContext:
    """
    Complete context for building the prompt.

    This combines all the information needed to generate
    appropriate system instructions for the AI tutor.
    """
    student: StudentProfile
    mission: LessonMission
    custom_instructions: Optional[str] = None  # User-provided custom instructions


@dataclass
class CreditUsage:
    """
    Credit usage data from a single OpenAI Realtime API response.

    Captures token-based billing information from response.done events.
    """
    total_tokens: int = 0
    input_tokens: int = 0
    output_tokens: int = 0
    input_audio_tokens: int = 0
    output_audio_tokens: int = 0
    cached_tokens: int = 0
    audio_duration_seconds: float = 0
    function_call_count: int = 0


@dataclass
class ConversationCredits:
    """Aggregated credits for a conversation."""
    conversation_id: str
    total_credits: float = 0.0
    total_tokens: int = 0
    input_tokens: int = 0
    output_tokens: int = 0
    input_audio_tokens: int = 0
    output_audio_tokens: int = 0
    cached_tokens: int = 0
    audio_duration_seconds: float = 0.0
    function_call_count: int = 0
    message_count: int = 0


@dataclass
class CreditSummary:
    """User credit summary response."""
    total_credits: float
    total_conversations: int
    total_tokens: int
    total_input_tokens: int
    total_output_tokens: int
    total_audio_duration_seconds: float
    total_input_audio_tokens: int
    total_output_audio_tokens: int
    total_function_calls: int
    average_credits_per_conversation: float
