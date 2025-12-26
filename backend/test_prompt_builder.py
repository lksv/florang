"""
Tests for mission-based prompt builder.
"""

from models import StudentProfile, LessonMission, VocabularyItem, InstructionContext
from prompt_builder import (
    build_prompt,
    _build_identity,
    _build_mission,
    _build_vocab_elicitation,
    _build_constraints,
    _get_gamification_instruction,
    _auto_select_game_mode,
)


class TestBuildPrompt:
    """Tests for the main build_prompt function."""

    def test_build_prompt_returns_string(self):
        student = StudentProfile()
        mission = LessonMission(
            topic_id="greeting",
            topic_name="Greetings",
            topic_description="Learn to say hello",
            primary_goal="Practice greetings"
        )
        context = InstructionContext(student=student, mission=mission)

        result = build_prompt(context)

        assert isinstance(result, str)
        assert len(result) > 0

    def test_build_prompt_includes_identity(self):
        student = StudentProfile(age_group="child")
        mission = LessonMission(
            topic_id="greeting",
            topic_name="Greetings",
            topic_description="Learn to say hello",
            primary_goal="Practice greetings"
        )
        context = InstructionContext(student=student, mission=mission)

        result = build_prompt(context)

        assert "IDENTITY" in result
        assert "friendly" in result

    def test_build_prompt_includes_mission(self):
        student = StudentProfile()
        mission = LessonMission(
            topic_id="colors",
            topic_name="Colors",
            topic_description="Learn color names",
            primary_goal="Practice colors"
        )
        context = InstructionContext(student=student, mission=mission)

        result = build_prompt(context)

        assert "CURRENT MISSION" in result
        assert "Colors" in result

    def test_build_prompt_includes_tools(self):
        student = StudentProfile()
        mission = LessonMission(
            topic_id="greeting",
            topic_name="Greetings",
            topic_description="Learn to say hello",
            primary_goal="Practice greetings"
        )
        context = InstructionContext(student=student, mission=mission)

        result = build_prompt(context)

        assert "report_vocabulary" in result
        assert "report_vocabulary_review" in result

    def test_build_prompt_includes_safety(self):
        student = StudentProfile()
        mission = LessonMission(
            topic_id="greeting",
            topic_name="Greetings",
            topic_description="Learn to say hello",
            primary_goal="Practice greetings"
        )
        context = InstructionContext(student=student, mission=mission)

        result = build_prompt(context)

        assert "SAFETY" in result
        assert "age-appropriate" in result

    def test_build_prompt_with_custom_instructions(self):
        student = StudentProfile()
        mission = LessonMission(
            topic_id="greeting",
            topic_name="Greetings",
            topic_description="Learn to say hello",
            primary_goal="Practice greetings"
        )
        context = InstructionContext(
            student=student,
            mission=mission,
            custom_instructions="Focus on pronunciation"
        )

        result = build_prompt(context)

        assert "CUSTOM INSTRUCTIONS" in result
        assert "Focus on pronunciation" in result


class TestBuildIdentity:
    """Tests for identity section building."""

    def test_child_identity(self):
        student = StudentProfile(age_group="child", level="beginner")

        result = _build_identity(student, "greeting")

        assert "friendly" in result
        assert "IDENTITY" in result

    def test_teen_identity(self):
        student = StudentProfile(age_group="teen", level="elementary")

        result = _build_identity(student, "greeting")

        assert "cool" in result or "relatable" in result

    def test_adult_identity(self):
        student = StudentProfile(age_group="adult", level="intermediate")

        result = _build_identity(student, "greeting")

        assert "professional" in result

    def test_unknown_age_group_defaults_to_child(self):
        student = StudentProfile(age_group="unknown", level="beginner")
        # Post-init should have corrected to "child"

        assert student.age_group == "child"


class TestBuildMission:
    """Tests for mission section building."""

    def test_mission_includes_topic_name(self):
        mission = LessonMission(
            topic_id="animals",
            topic_name="Animals",
            topic_description="Learn animal names",
            primary_goal="Practice animal vocabulary"
        )

        result = _build_mission(mission)

        assert "Animals" in result
        assert "CURRENT MISSION" in result

    def test_mission_includes_primary_goal(self):
        mission = LessonMission(
            topic_id="food",
            topic_name="Food",
            topic_description="Learn food vocabulary",
            primary_goal="Order food at a restaurant"
        )

        result = _build_mission(mission)

        assert "Order food at a restaurant" in result


class TestVocabElicitation:
    """Tests for vocabulary elicitation section."""

    def test_no_vocab_returns_empty(self):
        result = _build_vocab_elicitation([])

        assert result == ""

    def test_vocab_includes_elicitation_instructions(self):
        vocab = [
            VocabularyItem(id="1", term="apple", reason="unknown_word"),
            VocabularyItem(id="2", term="banana", reason="mispronounced"),
        ]

        result = _build_vocab_elicitation(vocab)

        assert "apple" in result
        assert "banana" in result
        assert "STUDENT must say" in result or "Create situations" in result

    def test_vocab_limited_to_three(self):
        vocab = [
            VocabularyItem(id="1", term="one", reason="test"),
            VocabularyItem(id="2", term="two", reason="test"),
            VocabularyItem(id="3", term="three", reason="test"),
            VocabularyItem(id="4", term="four", reason="test"),
            VocabularyItem(id="5", term="five", reason="test"),
        ]

        result = _build_vocab_elicitation(vocab)

        assert "one" in result
        assert "two" in result
        assert "three" in result
        assert "four" not in result
        assert "five" not in result


class TestGamification:
    """Tests for gamification instruction generation."""

    def test_high_gamification_includes_game(self):
        result = _get_gamification_instruction(0.9, "greeting")

        assert "game" in result.lower() or "fun" in result.lower()

    def test_medium_gamification_is_playful(self):
        result = _get_gamification_instruction(0.5, "greeting")

        assert "playful" in result.lower() or "encouraging" in result.lower()

    def test_low_gamification_is_professional(self):
        result = _get_gamification_instruction(0.2, "greeting")

        assert "professional" in result.lower() or "practical" in result.lower()


class TestAutoSelectGameMode:
    """Tests for automatic game mode selection."""

    def test_greeting_uses_roleplay(self):
        result = _auto_select_game_mode("greeting")
        assert result == "roleplay"

    def test_colors_uses_i_spy(self):
        result = _auto_select_game_mode("colors")
        assert result == "i_spy"

    def test_animals_uses_quiz(self):
        result = _auto_select_game_mode("animals")
        assert result == "quiz"

    def test_family_uses_story(self):
        result = _auto_select_game_mode("family")
        assert result == "story"

    def test_unknown_topic_uses_default(self):
        result = _auto_select_game_mode("unknown_topic")
        assert result == "quiz"  # Default from config


class TestConstraints:
    """Tests for constraint building."""

    def test_constraints_include_level_info(self):
        student = StudentProfile(level="beginner", age_group="child")

        result = _build_constraints(student)

        assert "STRICT RULES" in result
        assert "Sentence length" in result

    def test_beginner_has_short_sentences(self):
        student = StudentProfile(level="beginner", age_group="child")

        result = _build_constraints(student)

        assert "short" in result.lower() or "3-6" in result


class TestStudentProfile:
    """Tests for StudentProfile dataclass."""

    def test_default_values(self):
        student = StudentProfile()

        assert student.level == "beginner"
        assert student.age_group == "child"
        assert student.gamification_level == 0.8

    def test_gamification_clamped_to_max(self):
        student = StudentProfile(gamification_level=1.5)

        assert student.gamification_level == 1.0

    def test_gamification_clamped_to_min(self):
        student = StudentProfile(gamification_level=-0.5)

        assert student.gamification_level == 0.0

    def test_invalid_level_defaults_to_beginner(self):
        student = StudentProfile(level="invalid")

        assert student.level == "beginner"

    def test_invalid_age_group_defaults_to_child(self):
        student = StudentProfile(age_group="invalid")

        assert student.age_group == "child"


class TestLessonMission:
    """Tests for LessonMission dataclass."""

    def test_vocab_limited_to_three(self):
        vocab = [
            VocabularyItem(id=str(i), term=f"word{i}", reason="test")
            for i in range(5)
        ]
        mission = LessonMission(
            topic_id="test",
            topic_name="Test",
            topic_description="Test",
            primary_goal="Test",
            target_vocab=vocab
        )

        assert len(mission.target_vocab) == 3
