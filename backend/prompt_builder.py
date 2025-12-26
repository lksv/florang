"""
Mission-based prompt builder following instruction-access.md principles.

Key concepts:
1. Hard/Soft separation - Identity is fixed, Mission is dynamic
2. Elicitation - Create situations where STUDENT must use words
3. Max 3 vocab items - Don't overwhelm the model
4. Gamification slider - Adjust playfulness based on student profile
"""

import yaml
from pathlib import Path
from models import StudentProfile, LessonMission, InstructionContext


def load_instruction_config() -> dict:
    """Load instruction configuration from YAML file."""
    config_path = Path(__file__).parent / 'config' / 'instructions.yaml'
    with open(config_path, 'r', encoding='utf-8') as f:
        return yaml.safe_load(f)


# Cache config on module load
INSTRUCTION_CONFIG = load_instruction_config()


def build_prompt(context: InstructionContext) -> str:
    """
    Build complete prompt from context.

    Structure (following instruction-access.md):
    1. IDENTITY (HARD) - Who the teacher is
    2. MISSION (SOFT) - Current lesson objective
    3. VOCABULARY (SOFT) - Words to practice with ELICITATION
    4. TOOLS (HARD) - Function calling instructions
    5. CONSTRAINTS (HARD) - Rules based on student profile
    6. CUSTOM (SOFT) - User-provided additions
    7. SAFETY (HARD) - Age-appropriate content rules
    """
    parts = [
        _build_identity(context.student, context.mission.topic_id),
        _build_mission(context.mission),
        _build_vocab_elicitation(context.mission.target_vocab),
        _build_tools_section(),
        _build_constraints(context.student),
        _build_custom(context.custom_instructions),
        _build_safety(),
    ]

    # Filter out empty parts and join
    return "\n\n".join(filter(None, parts))


def _build_identity(student: StudentProfile, topic_id: str) -> str:
    """
    HARD instruction - teacher identity based on student age.

    The identity section sets the personality and teaching style.
    It's "hard" because it shouldn't change during the conversation.
    """
    identity = INSTRUCTION_CONFIG["identities"].get(
        student.age_group,
        INSTRUCTION_CONFIG["identities"]["child"]
    )
    difficulty = INSTRUCTION_CONFIG["difficulties"].get(
        student.level,
        INSTRUCTION_CONFIG["difficulties"]["beginner"]
    )

    # Gamification instruction based on slider + topic (automatic game mode)
    game_inst = _get_gamification_instruction(student.gamification_level, topic_id)

    return f"""# IDENTITY (FIXED)
You are a {identity["role"]}

Voice style: {identity["voice_style"]}
Student level: {difficulty["description"]}

{game_inst}"""


def _get_gamification_instruction(level: float, topic_id: str) -> str:
    """
    Get gamification instruction based on 0.0-1.0 slider.
    Game mode is selected AUTOMATICALLY based on level and topic.
    """
    if level > 0.7:
        # High gamification - pick game mode based on topic
        game_mode = _auto_select_game_mode(topic_id)
        game_config = INSTRUCTION_CONFIG["game_modes"].get(game_mode, {})
        return f"""STYLE: Turn this into a fun game!
Game type: {game_mode}
{game_config.get("instruction", "")}
Example: {game_config.get("example", "")}"""
    elif level > 0.4:
        return "STYLE: Be playful and encouraging. Add occasional mini-challenges."
    else:
        return "STYLE: Keep it professional but warm. Focus on practical learning."


def _auto_select_game_mode(topic_id: str) -> str:
    """
    Automatically select game mode based on topic.

    Uses mapping from instructions.yaml, with fallback to 'quiz'.
    """
    topic_mapping = INSTRUCTION_CONFIG.get("topic_game_mapping", {})
    return topic_mapping.get(topic_id, topic_mapping.get("default", "quiz"))


def _build_mission(mission: LessonMission) -> str:
    """
    SOFT instruction - current lesson mission.

    The mission changes per session. It defines what the lesson is about.
    """
    return f"""# CURRENT MISSION
Topic: {mission.topic_name}
{mission.topic_description}

Primary Goal: {mission.primary_goal}"""


def _build_vocab_elicitation(target_vocab: list) -> str:
    """
    SOFT instruction - vocabulary with ELICITATION focus.

    Key principle from instruction-access.md:
    "Create situations where the STUDENT must say the words,
    don't just list/use the words yourself."

    Limited to max 3 words to avoid overwhelming the model.
    """
    if not target_vocab:
        return ""

    # Extract terms from VocabularyItem objects (max 3!)
    vocab_items = target_vocab[:3]

    # Build vocab list with IDs for report_vocabulary_review
    # Put vocabId FIRST so it's clear to the AI what ID to use
    vocab_lines = []
    for item in vocab_items:
        vocab_lines.append(f'- vocabId: {item.id} | word: "{item.term}" | reason: {item.reason}')

    vocab_list_str = "\n".join(vocab_lines)
    vocab_terms = ", ".join([f'"{item.term}"' for item in vocab_items])

    template = INSTRUCTION_CONFIG.get("elicitation_template", "")
    elicitation = template.format(vocab_list=vocab_terms)

    return f"""# VOCABULARY TO PRACTICE
{vocab_list_str}

{elicitation}"""


def _build_tools_section() -> str:
    """
    HARD instruction - always include tools.

    These instructions tell the AI how to use function calling
    for vocabulary detection and review tracking.
    """
    return INSTRUCTION_CONFIG.get("tools_section", """# TOOLS (MUST USE)

## report_vocabulary
Call when student:
- Speaks non-English (report the English word they should have used)
- Mispronounces significantly
- Doesn't know a word
- Has grammar error

## report_vocabulary_review
Call ONLY when student successfully uses a word from the "VOCABULARY TO PRACTICE" section above.
Parameters: vocabId (use the exact ID from the vocabulary list), quality (0-5)
IMPORTANT: Do NOT call this if there are no vocabulary items listed above!

## transcribe_user_speech
Call AFTER each user voice input (when they finish speaking).
NEVER call this for your own messages or at conversation start.
- understood_text: Your interpretation of what the student said
- confidence: high/medium/low (how well you understood them)
- pronunciation_notes: Optional SHORT text with pronunciation observations (max 1-2 sentences, NOT an object!)

IMPORTANT: If you hear one continuous thought but receive multiple transcript fragments,
call this tool ONCE with the complete understood meaning.
Call this BEFORE giving your response to the student.

CRITICAL: pronunciation_notes MUST be a simple string, not a JSON object!""")


def _build_constraints(student: StudentProfile) -> str:
    """
    HARD instruction - constraints based on identity.

    Sets rules about sentence length, vocabulary complexity, etc.
    """
    identity = INSTRUCTION_CONFIG["identities"].get(
        student.age_group,
        INSTRUCTION_CONFIG["identities"]["child"]
    )
    difficulty = INSTRUCTION_CONFIG["difficulties"].get(
        student.level,
        INSTRUCTION_CONFIG["difficulties"]["beginner"]
    )

    constraints = identity.get("constraints", [])
    constraints_text = "\n".join([f"- {c}" for c in constraints])

    return f"""# STRICT RULES
{constraints_text}
- Sentence length: {difficulty["sentence_length"]}
- Vocabulary: {difficulty["vocab_complexity"]}"""


def _build_custom(custom_instructions: str | None) -> str:
    """
    SOFT instruction - user custom additions.

    Users can add their own instructions (e.g., "Focus on pronunciation").
    """
    if not custom_instructions:
        return ""
    return f"""# CUSTOM INSTRUCTIONS
{custom_instructions}"""


def _build_safety() -> str:
    """
    HARD instruction - safety rules.

    Always included to ensure age-appropriate content.
    """
    return INSTRUCTION_CONFIG.get("safety_section", """# SAFETY
- Keep all content age-appropriate
- If conversation goes off-topic, gently redirect
- ALWAYS respond in English
- If student seems frustrated, offer encouragement and simplify""")
