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
    it('calculates credits for text input tokens', () => {
      const credits = calculateCredits({
        totalTokens: 1000,
        inputTokens: 1000,
        outputTokens: 0,
        inputAudioTokens: 0,
        outputAudioTokens: 0,
        cachedTokens: 0,
        audioDurationSeconds: 0,
        functionCallCount: 0,
      })
      // 1000 / 250 = 4 credits
      expect(credits).toBe(4)
    })

    it('calculates credits for text output tokens', () => {
      const credits = calculateCredits({
        totalTokens: 500,
        inputTokens: 0,
        outputTokens: 500,
        inputAudioTokens: 0,
        outputAudioTokens: 0,
        cachedTokens: 0,
        audioDurationSeconds: 0,
        functionCallCount: 0,
      })
      // 500 / 62.5 = 8 credits
      expect(credits).toBe(8)
    })

    it('calculates credits for audio input tokens', () => {
      const credits = calculateCredits({
        totalTokens: 500,
        inputTokens: 500,
        outputTokens: 0,
        inputAudioTokens: 500,
        outputAudioTokens: 0,
        cachedTokens: 0,
        audioDurationSeconds: 0,
        functionCallCount: 0,
      })
      // 500 / 31.25 = 16 credits
      expect(credits).toBe(16)
    })

    it('calculates credits for audio output tokens', () => {
      const credits = calculateCredits({
        totalTokens: 200,
        inputTokens: 0,
        outputTokens: 200,
        inputAudioTokens: 0,
        outputAudioTokens: 200,
        cachedTokens: 0,
        audioDurationSeconds: 0,
        functionCallCount: 0,
      })
      // 200 / 15.625 = 12.8 credits
      expect(credits).toBe(13) // rounded
    })

    it('calculates credits for mixed text and audio input', () => {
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
      // 500 text / 250 = 2 credits
      // 500 audio / 31.25 = 16 credits
      expect(credits).toBe(18)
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
      // 1000 text / 250 = 4 credits
      // 500 cached / 2500 = 0.2 credits
      expect(credits).toBe(4) // rounded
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
        totalTokens: 3000,
        inputTokens: 1500, // 800 text + 500 audio - 200 cached
        outputTokens: 500, // 300 text + 200 audio
        inputAudioTokens: 500,
        outputAudioTokens: 200,
        cachedTokens: 200,
        audioDurationSeconds: 0,
        functionCallCount: 1,
      })
      // Text input: (1500 - 500 - 200) = 800 / 250 = 3.2
      // Audio input: 500 / 31.25 = 16
      // Text output: 300 / 62.5 = 4.8
      // Audio output: 200 / 15.625 = 12.8
      // Cached: 200 / 2500 = 0.08
      // Function call: 1
      // Total ≈ 37.88, rounded = 38
      expect(credits).toBe(38)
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

    it('handles undefined and null values', () => {
      expect(formatCredits(undefined)).toBe('0')
      expect(formatCredits(null)).toBe('0')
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

    it('handles undefined and null values', () => {
      expect(formatTokens(undefined)).toBe('0')
      expect(formatTokens(null)).toBe('0')
    })
  })
})
