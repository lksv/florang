"""
Unit tests for credit calculator

Based on OpenAI Realtime API pricing (December 2025):
- Text input: 250 tokens per credit ($4.00 / 1M)
- Text output: 62.5 tokens per credit ($16.00 / 1M)
- Cached tokens: 2500 tokens per credit ($0.40 / 1M)
- Audio input: 31.25 tokens per credit ($32.00 / 1M)
- Audio output: 15.625 tokens per credit ($64.00 / 1M)
- Function calls: 1 credit per call
"""

import pytest
from credit_calculator import CreditUsage, CREDIT_RATES, format_credits, format_duration, ConversationCredits


def test_calculate_text_input_tokens_credits():
    """Test credit calculation for text input tokens"""
    usage = CreditUsage(
        total_tokens=1000,
        input_tokens=1000,
        output_tokens=0,
        input_audio_tokens=0,
        output_audio_tokens=0,
        cached_tokens=0,
    )
    credits = usage.calculate_credits()
    # 1000 text input tokens / 250 tokens per credit = 4 credits
    assert credits == 4


def test_calculate_text_output_tokens_credits():
    """Test credit calculation for text output tokens"""
    usage = CreditUsage(
        total_tokens=500,
        input_tokens=0,
        output_tokens=500,
        input_audio_tokens=0,
        output_audio_tokens=0,
        cached_tokens=0,
    )
    credits = usage.calculate_credits()
    # 500 text output tokens / 62.5 tokens per credit = 8 credits
    assert credits == 8


def test_calculate_audio_input_tokens_credits():
    """Test credit calculation for audio input tokens"""
    usage = CreditUsage(
        total_tokens=500,
        input_tokens=500,
        output_tokens=0,
        input_audio_tokens=500,
        output_audio_tokens=0,
        cached_tokens=0,
    )
    credits = usage.calculate_credits()
    # 500 audio input tokens / 31.25 tokens per credit = 16 credits
    assert credits == 16


def test_calculate_audio_output_tokens_credits():
    """Test credit calculation for audio output tokens"""
    usage = CreditUsage(
        total_tokens=200,
        input_tokens=0,
        output_tokens=200,
        input_audio_tokens=0,
        output_audio_tokens=200,
        cached_tokens=0,
    )
    credits = usage.calculate_credits()
    # 200 audio output tokens / 15.625 tokens per credit ≈ 12.8 credits
    assert credits == 13  # rounded


def test_calculate_mixed_tokens_credits():
    """Test credit calculation for mixed text and audio tokens"""
    # 1000 input tokens: 500 text + 500 audio
    usage = CreditUsage(
        total_tokens=1000,
        input_tokens=1000,
        output_tokens=0,
        input_audio_tokens=500,
        output_audio_tokens=0,
        cached_tokens=0,
    )
    credits = usage.calculate_credits()
    # 500 text / 250 = 2 credits
    # 500 audio / 31.25 = 16 credits
    # Total = 18 credits
    assert credits == 18


def test_calculate_cached_tokens_credits():
    """Test credit calculation for cached tokens (discounted rate)"""
    usage = CreditUsage(
        total_tokens=1500,
        input_tokens=1500,
        output_tokens=0,
        input_audio_tokens=0,
        output_audio_tokens=0,
        cached_tokens=500,
    )
    credits = usage.calculate_credits()
    # 1000 text input / 250 = 4 credits
    # 500 cached / 2500 = 0.2 credits
    # Total = 4.2 credits
    assert credits == 4  # rounded


def test_calculate_function_call_credits():
    """Test credit calculation for function calls"""
    usage = CreditUsage(
        function_call_count=3,
    )
    credits = usage.calculate_credits()
    assert credits == 3  # 3 * 1


def test_calculate_combined_credits():
    """Test combined credit calculation with all sources"""
    usage = CreditUsage(
        total_tokens=3000,
        input_tokens=1500,  # 800 text + 500 audio - 200 cached
        output_tokens=500,  # 300 text + 200 audio
        cached_tokens=200,
        function_call_count=1,
        input_audio_tokens=500,
        output_audio_tokens=200,
    )
    credits = usage.calculate_credits()
    # Text input: (1500 - 500 - 200) = 800 / 250 = 3.2
    # Audio input: 500 / 31.25 = 16
    # Text output: 300 / 62.5 = 4.8
    # Audio output: 200 / 15.625 = 12.8
    # Cached: 200 / 2500 = 0.08
    # Function call: 1
    # Total ≈ 37.88, rounded = 38
    assert credits == 38


def test_calculate_zero_usage():
    """Test credit calculation with no usage"""
    usage = CreditUsage()
    credits = usage.calculate_credits()
    assert credits == 0


def test_format_credits():
    """Test credit formatting"""
    assert format_credits(0) == "0"
    assert format_credits(500) == "500"
    assert format_credits(1500) == "1.5K"
    assert format_credits(1500000) == "1.5M"


def test_format_duration():
    """Test duration formatting"""
    assert format_duration(0) == "0s"
    assert format_duration(30) == "30s"
    assert format_duration(90) == "1:30"
    assert format_duration(3661) == "61:01"


def test_conversation_credits_aggregation():
    """Test ConversationCredits aggregation"""
    conv_credits = ConversationCredits(conversation_id="test-conv")

    # Add first usage
    conv_credits.add_usage(
        CreditUsage(
            total_tokens=1000,
            input_tokens=800,
            output_tokens=200,
            input_audio_tokens=500,
            output_audio_tokens=100,
            cached_tokens=100,
            audio_duration_seconds=30.5,
            function_call_count=1,
        )
    )

    assert conv_credits.total_tokens == 1000
    assert conv_credits.input_tokens == 800
    assert conv_credits.output_tokens == 200
    assert conv_credits.input_audio_tokens == 500
    assert conv_credits.output_audio_tokens == 100
    assert conv_credits.cached_tokens == 100
    assert conv_credits.audio_duration_seconds == pytest.approx(30.5)
    assert conv_credits.function_call_count == 1
    assert conv_credits.message_count == 1

    # Add second usage
    conv_credits.add_usage(
        CreditUsage(
            total_tokens=500,
            input_tokens=400,
            output_tokens=100,
            input_audio_tokens=200,
            output_audio_tokens=50,
            cached_tokens=50,
            audio_duration_seconds=15.0,
            function_call_count=0,
        )
    )

    assert conv_credits.total_tokens == 1500
    assert conv_credits.input_tokens == 1200
    assert conv_credits.output_tokens == 300
    assert conv_credits.input_audio_tokens == 700
    assert conv_credits.output_audio_tokens == 150
    assert conv_credits.cached_tokens == 150
    assert conv_credits.audio_duration_seconds == pytest.approx(45.5)
    assert conv_credits.function_call_count == 1
    assert conv_credits.message_count == 2
