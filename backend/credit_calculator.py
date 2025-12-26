"""
Credit calculation utilities for OpenAI Realtime API

Based on OpenAI Realtime API pricing:
https://openai.com/pricing

NOTE: Pricing is subject to change. Verify current rates.
"""

from dataclasses import dataclass
from typing import Optional


# Credit rates - VERIFY WITH ACTUAL PRICING
# Using token-based pricing for gpt-realtime model
# As of 2025, approximate pricing (verify with OpenAI docs)
CREDIT_RATES = {
    # Input tokens: $X per 1M tokens -> convert to credits
    # Example: if $2.50 per 1M input tokens, and we want 1 credit = $0.001
    # then: 1 token = 2.5 / 1,000,000 credits = 0.0000025 credits
    "input_token_per_credit": 1 / 0.0000025,  # Credits per input token

    # Output tokens: typically more expensive
    "output_token_per_credit": 1 / 0.000010,  # Credits per output token

    # Cached tokens: discounted rate
    "cached_token_per_credit": 1 / 0.00000125,  # Credits per cached token

    # Audio tokens: same as text tokens for gpt-realtime
    # (audio is already converted to tokens by the API)

    # Function calls: base cost per call
    "function_call_base": 100,  # Base credits per function call
}


@dataclass
class CreditUsage:
    """
    Credit usage data from a single OpenAI Realtime API response.

    Based on the response.done event structure:
    response.usage: {
        total_tokens: int,
        input_tokens: int,
        output_tokens: int,
        input_token_details: { text_tokens, audio_tokens, cached_tokens },
        output_token_details: { text_tokens, audio_tokens }
    }
    """
    total_tokens: int = 0
    input_tokens: int = 0
    output_tokens: int = 0
    input_audio_tokens: int = 0
    output_audio_tokens: int = 0
    cached_tokens: int = 0
    audio_duration_seconds: float = 0  # From transcription event
    function_call_count: int = 0

    def calculate_credits(self) -> float:
        """
        Calculate total credits for this usage.

        Returns:
            float: Total credits consumed
        """
        # Input token credits (excluding cached tokens)
        input_credits = (self.input_tokens - self.cached_tokens) * CREDIT_RATES["input_token_per_credit"]

        # Output token credits
        output_credits = self.output_tokens * CREDIT_RATES["output_token_per_credit"]

        # Cached token credits (discounted rate)
        cached_credits = self.cached_tokens * CREDIT_RATES["cached_token_per_credit"]

        # Function call credits
        function_call_credits = self.function_call_count * CREDIT_RATES["function_call_base"]

        # Total credits
        total_credits = round(input_credits + output_credits + cached_credits + function_call_credits, 2)

        return max(0, total_credits)  # Ensure non-negative


def format_credits(credits: float) -> str:
    """
    Format credits for display.

    Args:
        credits: Number of credits

    Returns:
        Formatted string (e.g., "500", "1.5K", "1.5M")
    """
    if credits >= 1_000_000:
        return f"{credits / 1_000_000:.1f}M"
    elif credits >= 1_000:
        return f"{credits / 1_000:.1f}K"
    return str(int(credits))


def format_duration(seconds: float) -> str:
    """
    Format audio duration for display.

    Args:
        seconds: Duration in seconds

    Returns:
        Formatted string (e.g., "2:30", "45s")
    """
    if seconds < 60:
        return f"{int(seconds)}s"
    minutes = int(seconds // 60)
    secs = int(seconds % 60)
    return f"{minutes}:{secs:02d}"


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

    def add_usage(self, usage: "CreditUsage") -> None:
        """Add usage data to this conversation's totals."""
        self.total_credits += usage.calculate_credits()
        self.total_tokens += usage.total_tokens
        self.input_tokens += usage.input_tokens
        self.output_tokens += usage.output_tokens
        self.input_audio_tokens += usage.input_audio_tokens
        self.output_audio_tokens += usage.output_audio_tokens
        self.cached_tokens += usage.cached_tokens
        self.audio_duration_seconds += usage.audio_duration_seconds
        self.function_call_count += usage.function_call_count
        self.message_count += 1
