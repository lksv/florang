"""
Credit calculation utilities for OpenAI Realtime API

Credit definition: 1 credit = $0.001 (1/10 of a cent)

Pricing is loaded from ../CREDIT_RATES.json (shared configuration)
"""

from dataclasses import dataclass
from typing import Optional
import json
from pathlib import Path

# Load credit rates from shared configuration file
_CREDIT_RATES_PATH = Path(__file__).parent.parent / "CREDIT_RATES.json"
_CREDIT_RATES_RAW = json.loads(_CREDIT_RATES_PATH.read_text())

# Map JSON keys to Python naming convention
CREDIT_RATES = {
    "text_input_token_per_credit": _CREDIT_RATES_RAW["rates"]["text_input_tokens_per_credit"],
    "text_output_token_per_credit": _CREDIT_RATES_RAW["rates"]["text_output_tokens_per_credit"],
    "cached_token_per_credit": _CREDIT_RATES_RAW["rates"]["cached_tokens_per_credit"],
    "audio_input_token_per_credit": _CREDIT_RATES_RAW["rates"]["audio_input_tokens_per_credit"],
    "audio_output_token_per_credit": _CREDIT_RATES_RAW["rates"]["audio_output_tokens_per_credit"],
    "function_call_base": _CREDIT_RATES_RAW["rates"]["function_call_base"],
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

        Separates text and audio tokens for accurate pricing.

        Returns:
            float: Total credits consumed
        """
        # Calculate text token credits (input - cached)
        # Text portion of input tokens = total input - audio input
        text_input_tokens = self.input_tokens - self.input_audio_tokens - self.cached_tokens
        text_input_credits = text_input_tokens / CREDIT_RATES["text_input_token_per_credit"]

        # Audio input token credits
        audio_input_credits = self.input_audio_tokens / CREDIT_RATES["audio_input_token_per_credit"]

        # Output token credits (split text and audio)
        text_output_tokens = self.output_tokens - self.output_audio_tokens
        text_output_credits = text_output_tokens / CREDIT_RATES["text_output_token_per_credit"]

        # Audio output token credits
        audio_output_credits = self.output_audio_tokens / CREDIT_RATES["audio_output_token_per_credit"]

        # Cached token credits (same rate for text and audio)
        cached_credits = self.cached_tokens / CREDIT_RATES["cached_token_per_credit"]

        # Function call credits
        function_call_credits = self.function_call_count * CREDIT_RATES["function_call_base"]

        # Total credits (round to nearest integer)
        total_credits = round(
            text_input_credits + audio_input_credits +
            text_output_credits + audio_output_credits +
            cached_credits + function_call_credits
        )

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
