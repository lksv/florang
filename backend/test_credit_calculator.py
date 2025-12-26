"""
Unit tests for credit calculator
"""

import pytest
from credit_calculator import CreditUsage, format_credits, format_duration, ConversationCredits


def test_calculate_input_tokens_credits():
    """Test credit calculation for input tokens"""
    usage = CreditUsage(
        total_tokens=1000,
        input_tokens=1000,
        output_tokens=0,
        input_audio_tokens=500,
        output_audio_tokens=0,
        cached_tokens=0,
    )
    credits = usage.calculate_credits()
    assert credits > 0
    # Credits should be approximately: 1000 * input_rate
    expected_credits = 1000 * (1 / 0.0000025)
    assert credits == pytest.approx(expected_credits, rel=0.1)


def test_calculate_output_tokens_credits():
    """Test credit calculation for output tokens"""
    usage = CreditUsage(
        total_tokens=500,
        input_tokens=0,
        output_tokens=500,
        input_audio_tokens=0,
        output_audio_tokens=200,
        cached_tokens=0,
    )
    credits = usage.calculate_credits()
    assert credits > 0
    # Credits should be approximately: 500 * output_rate
    expected_credits = 500 * (1 / 0.000010)
    assert credits == pytest.approx(expected_credits, rel=0.1)


def test_calculate_cached_tokens_credits():
    """Test credit calculation for cached tokens (discounted rate)"""
    usage = CreditUsage(
        total_tokens=1500,
        input_tokens=1500,
        output_tokens=0,
        cached_tokens=500,
    )
    credits = usage.calculate_credits()
    assert credits > 0
    # Non-cached tokens + cached tokens (discounted)
    expected_credits = (
        1000 * (1 / 0.0000025) +
        500 * (1 / 0.00000125)
    )
    assert credits == pytest.approx(expected_credits, rel=0.1)


def test_calculate_function_call_credits():
    """Test credit calculation for function calls"""
    usage = CreditUsage(
        function_call_count=3,
    )
    credits = usage.calculate_credits()
    assert credits == 300  # 3 * 100


def test_calculate_combined_credits():
    """Test combined credit calculation"""
    usage = CreditUsage(
        total_tokens=2000,
        input_tokens=1500,
        output_tokens=500,
        cached_tokens=200,
        function_call_count=1,
    )
    credits = usage.calculate_credits()
    assert credits > 100
    # Should include all sources
    assert credits > 100  # At least the function call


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
            cached_tokens=100,
            audio_duration_seconds=30.5,
            function_call_count=1,
        )
    )

    assert conv_credits.total_tokens == 1000
    assert conv_credits.input_tokens == 800
    assert conv_credits.output_tokens == 200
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
            cached_tokens=50,
            audio_duration_seconds=15.0,
            function_call_count=0,
        )
    )

    assert conv_credits.total_tokens == 1500
    assert conv_credits.input_tokens == 1200
    assert conv_credits.output_tokens == 300
    assert conv_credits.cached_tokens == 150
    assert conv_credits.audio_duration_seconds == pytest.approx(45.5)
    assert conv_credits.function_call_count == 1
    assert conv_credits.message_count == 2
