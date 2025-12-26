/**
 * Credit calculation utilities for OpenAI Realtime API
 *
 * Based on OpenAI Realtime API pricing:
 * https://openai.com/pricing
 *
 * NOTE: Pricing is subject to change. Verify current rates.
 */

/**
 * Credit calculation constants based on OpenAI Realtime API pricing.
 *
 * These values must be verified against current OpenAI documentation.
 * The rates below are approximate examples - update with actual pricing.
 */
export const CREDIT_RATES = {
  // Input tokens: credits per token
  // Example calculation: if $2.50 per 1M input tokens, and 1 credit = $0.001
  // then: 1 token = 2.5 / 1,000,000 credits = 0.0000025 credits
  INPUT_TOKEN_PER_CREDIT: 1 / 0.0000025,

  // Output tokens: typically more expensive
  OUTPUT_TOKEN_PER_CREDIT: 1 / 0.000010,

  // Cached tokens: discounted rate
  CACHED_TOKEN_PER_CREDIT: 1 / 0.00000125,

  // Function calls: base cost per call
  FUNCTION_CALL_BASE: 100,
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
 * @param usage - The usage data from OpenAI response
 * @returns Total credits consumed (rounded)
 */
export function calculateCredits(usage: CreditUsage): number {
  const inputCredits = (usage.inputTokens - usage.cachedTokens) * CREDIT_RATES.INPUT_TOKEN_PER_CREDIT
  const outputCredits = usage.outputTokens * CREDIT_RATES.OUTPUT_TOKEN_PER_CREDIT
  const cachedCredits = usage.cachedTokens * CREDIT_RATES.CACHED_TOKEN_PER_CREDIT
  const functionCallCredits = usage.functionCallCount * CREDIT_RATES.FUNCTION_CALL_BASE

  const totalCredits = Math.round(
    inputCredits + outputCredits + cachedCredits + functionCallCredits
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
