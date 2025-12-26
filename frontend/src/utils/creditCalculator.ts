/**
 * Credit calculation utilities for OpenAI Realtime API
 *
 * Credit definition: 1 credit = $0.001 (1/10 of a cent)
 *
 * Pricing is loaded from ../../CREDIT_RATES.json (shared configuration)
 */

import CREDIT_RATES_RAW from '../../../CREDIT_RATES.json'

/**
 * Credit calculation constants loaded from shared configuration.
 * Edit CREDIT_RATES.json in project root to update pricing.
 */
export const CREDIT_RATES = {
  TEXT_INPUT_TOKENS_PER_CREDIT: CREDIT_RATES_RAW.rates.text_input_tokens_per_credit,
  TEXT_OUTPUT_TOKENS_PER_CREDIT: CREDIT_RATES_RAW.rates.text_output_tokens_per_credit,
  CACHED_TOKENS_PER_CREDIT: CREDIT_RATES_RAW.rates.cached_tokens_per_credit,
  AUDIO_INPUT_TOKENS_PER_CREDIT: CREDIT_RATES_RAW.rates.audio_input_tokens_per_credit,
  AUDIO_OUTPUT_TOKENS_PER_CREDIT: CREDIT_RATES_RAW.rates.audio_output_tokens_per_credit,
  FUNCTION_CALL_BASE: CREDIT_RATES_RAW.rates.function_call_base,
} as const

/**
 * Credit usage data from a single OpenAI Realtime API response.
 *
 * Based on the response.done event structure from OpenAI Realtime API.
 */
export interface CreditUsage {
  totalTokens: number
  inputTokens: number
  outputTokens: number
  inputAudioTokens: number
  outputAudioTokens: number
  cachedTokens: number
  audioDurationSeconds: number
  functionCallCount: number
}

/**
 * Calculate credits consumed for a given usage.
 *
 * Separates text and audio tokens for accurate pricing based on OpenAI's rates.
 *
 * @param usage - The usage data from OpenAI response
 * @returns Total credits consumed (rounded)
 */
export function calculateCredits(usage: CreditUsage): number {
  // Text portion of input tokens = total input - audio input - cached
  const textInputTokens = usage.inputTokens - usage.inputAudioTokens - usage.cachedTokens
  const textInputCredits = textInputTokens / CREDIT_RATES.TEXT_INPUT_TOKENS_PER_CREDIT

  // Audio input token credits
  const audioInputCredits = usage.inputAudioTokens / CREDIT_RATES.AUDIO_INPUT_TOKENS_PER_CREDIT

  // Text output tokens = total output - audio output
  const textOutputTokens = usage.outputTokens - usage.outputAudioTokens
  const textOutputCredits = textOutputTokens / CREDIT_RATES.TEXT_OUTPUT_TOKENS_PER_CREDIT

  // Audio output token credits
  const audioOutputCredits = usage.outputAudioTokens / CREDIT_RATES.AUDIO_OUTPUT_TOKENS_PER_CREDIT

  // Cached token credits (same rate for text and audio)
  const cachedCredits = usage.cachedTokens / CREDIT_RATES.CACHED_TOKENS_PER_CREDIT

  // Function call credits
  const functionCallCredits = usage.functionCallCount * CREDIT_RATES.FUNCTION_CALL_BASE

  const totalCredits = Math.round(
    textInputCredits + audioInputCredits +
    textOutputCredits + audioOutputCredits +
    cachedCredits + functionCallCredits
  )

  return Math.max(0, totalCredits)
}

/**
 * Format credits for display.
 *
 * @param credits - Number of credits
 * @returns Formatted string (e.g., "500", "1.5K", "1.5M")
 */
export function formatCredits(credits: number | undefined | null): string {
  if (credits === undefined || credits === null) {
    return '0'
  }
  if (credits >= 1_000_000) {
    return `${(credits / 1_000_000).toFixed(1)}M`
  } else if (credits >= 1_000) {
    return `${(credits / 1_000).toFixed(1)}K`
  }
  return credits.toString()
}

/**
 * Format audio duration for display.
 *
 * @param seconds - Duration in seconds
 * @returns Formatted string (e.g., "2:30", "45s")
 */
export function formatDuration(seconds: number): string {
  if (seconds < 60) {
    return `${Math.floor(seconds)}s`
  }
  const minutes = Math.floor(seconds / 60)
  const secs = Math.floor(seconds % 60)
  return `${minutes}:${secs.toString().padStart(2, '0')}`
}

/**
 * Format token count for display.
 *
 * @param tokens - Number of tokens
 * @returns Formatted string (e.g., "1.5K", "2.3M")
 */
export function formatTokens(tokens: number | undefined | null): string {
  if (tokens === undefined || tokens === null) {
    return '0'
  }
  if (tokens >= 1_000_000) {
    return `${(tokens / 1_000_000).toFixed(1)}M`
  } else if (tokens >= 1_000) {
    return `${(tokens / 1_000).toFixed(1)}K`
  }
  return tokens.toString()
}
