import { describe, it, expect } from 'vitest'
import {
  calculateCredits,
  formatCredits,
  formatDuration,
  formatTokens,
  CREDIT_RATES,
} from './creditCalculator'

describe('Credit Calculator', () => {
  describe('calculateCredits', () => {
    it('calculates credits for input tokens only', () => {
      const credits = calculateCredits({
        totalTokens: 1000,
        inputTokens: 1000,
        outputTokens: 0,
        inputAudioTokens: 500,
        outputAudioTokens: 0,
        cachedTokens: 0,
        audioDurationSeconds: 0,
        functionCallCount: 0,
      })
      expect(credits).toBeGreaterThan(0)
      expect(credits).toBe(Math.round(1000 * CREDIT_RATES.INPUT_TOKEN_PER_CREDIT))
    })

    it('calculates credits for output tokens only', () => {
      const credits = calculateCredits({
        totalTokens: 500,
        inputTokens: 0,
        outputTokens: 500,
        inputAudioTokens: 0,
        outputAudioTokens: 200,
        cachedTokens: 0,
        audioDurationSeconds: 0,
        functionCallCount: 0,
      })
      expect(credits).toBeGreaterThan(0)
      expect(credits).toBe(Math.round(500 * CREDIT_RATES.OUTPUT_TOKEN_PER_CREDIT))
    })

    it('calculates credits for cached tokens (discounted)', () => {
      const credits = calculateCredits({
        totalTokens: 1500,
        inputTokens: 1500,
        outputTokens: 0,
        inputAudioTokens: 0,
        outputAudioTokens: 0,
        cachedTokens: 500,
        audioDurationSeconds: 0,
        functionCallCount: 0,
      })
      const expectedCredits = Math.round(
        1000 * CREDIT_RATES.INPUT_TOKEN_PER_CREDIT +
        500 * CREDIT_RATES.CACHED_TOKEN_PER_CREDIT
      )
      expect(credits).toBe(expectedCredits)
    })

    it('calculates credits for function calls', () => {
      const credits = calculateCredits({
        totalTokens: 0,
        inputTokens: 0,
        outputTokens: 0,
        inputAudioTokens: 0,
        outputAudioTokens: 0,
        cachedTokens: 0,
        audioDurationSeconds: 0,
        functionCallCount: 3,
      })
      expect(credits).toBe(3 * CREDIT_RATES.FUNCTION_CALL_BASE)
    })

    it('sums all credit sources', () => {
      const credits = calculateCredits({
        totalTokens: 1500,
        inputTokens: 1000,
        outputTokens: 500,
        inputAudioTokens: 0,
        outputAudioTokens: 0,
        cachedTokens: 100,
        audioDurationSeconds: 0,
        functionCallCount: 1,
      })
      const expectedCredits = Math.round(
        900 * CREDIT_RATES.INPUT_TOKEN_PER_CREDIT +
        500 * CREDIT_RATES.OUTPUT_TOKEN_PER_CREDIT +
        100 * CREDIT_RATES.CACHED_TOKEN_PER_CREDIT +
        CREDIT_RATES.FUNCTION_CALL_BASE
      )
      expect(credits).toBe(expectedCredits)
    })

    it('returns 0 for empty usage', () => {
      const credits = calculateCredits({
        totalTokens: 0,
        inputTokens: 0,
        outputTokens: 0,
        inputAudioTokens: 0,
        outputAudioTokens: 0,
        cachedTokens: 0,
        audioDurationSeconds: 0,
        functionCallCount: 0,
      })
      expect(credits).toBe(0)
    })
  })

  describe('formatCredits', () => {
    it('formats small numbers as-is', () => {
      expect(formatCredits(0)).toBe('0')
      expect(formatCredits(500)).toBe('500')
      expect(formatCredits(999)).toBe('999')
    })

    it('formats thousands with K suffix', () => {
      expect(formatCredits(1000)).toBe('1.0K')
      expect(formatCredits(1500)).toBe('1.5K')
      expect(formatCredits(12345)).toBe('12.3K')
      expect(formatCredits(999999)).toBe('1000.0K')
    })

    it('formats millions with M suffix', () => {
      expect(formatCredits(1000000)).toBe('1.0M')
      expect(formatCredits(1500000)).toBe('1.5M')
      expect(formatCredits(123456789)).toBe('123.5M')
    })
  })

  describe('formatDuration', () => {
    it('formats seconds as-is', () => {
      expect(formatDuration(0)).toBe('0s')
      expect(formatDuration(30)).toBe('30s')
      expect(formatDuration(59)).toBe('59s')
    })

    it('formats minutes and seconds', () => {
      expect(formatDuration(60)).toBe('1:00')
      expect(formatDuration(90)).toBe('1:30')
      expect(formatDuration(120)).toBe('2:00')
      expect(formatDuration(3661)).toBe('61:01')
    })
  })

  describe('formatTokens', () => {
    it('formats small token counts as-is', () => {
      expect(formatTokens(0)).toBe('0')
      expect(formatTokens(500)).toBe('500')
      expect(formatTokens(999)).toBe('999')
    })

    it('formats thousands with K suffix', () => {
      expect(formatTokens(1000)).toBe('1.0K')
      expect(formatTokens(1500)).toBe('1.5K')
      expect(formatTokens(12345)).toBe('12.3K')
    })

    it('formats millions with M suffix', () => {
      expect(formatTokens(1000000)).toBe('1.0M')
      expect(formatTokens(1500000)).toBe('1.5M')
      expect(formatTokens(123456789)).toBe('123.5M')
    })
  })
})
