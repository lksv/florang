import { describe, it, expect } from 'vitest'
import {
  calculateSM2,
  calculateMasteryScore,
  calculateNextReviewDate,
  qualityToText,
  getQualityButtons,
  getDefaultSM2State,
  isMastered,
} from './sm2Algorithm'

describe('SM-2 Algorithm', () => {
  describe('calculateSM2', () => {
    it('resets on quality < 3 (failed recall)', () => {
      const result = calculateSM2(2.5, 10, 5, 2)
      expect(result.repetitions).toBe(0)
      expect(result.interval).toBe(1)
    })

    it('resets on quality 0 (complete blackout)', () => {
      const result = calculateSM2(2.5, 30, 10, 0)
      expect(result.repetitions).toBe(0)
      expect(result.interval).toBe(1)
    })

    it('sets interval to 1 on first success', () => {
      const result = calculateSM2(2.5, 0, 0, 4)
      expect(result.interval).toBe(1)
      expect(result.repetitions).toBe(1)
    })

    it('sets interval to 6 on second success', () => {
      const result = calculateSM2(2.5, 1, 1, 4)
      expect(result.interval).toBe(6)
      expect(result.repetitions).toBe(2)
    })

    it('multiplies interval by ease factor after second success', () => {
      const result = calculateSM2(2.5, 6, 2, 4)
      expect(result.interval).toBe(15) // 6 * 2.5 = 15
      expect(result.repetitions).toBe(3)
    })

    it('continues growing interval with ease factor', () => {
      const result = calculateSM2(2.5, 15, 3, 4)
      expect(result.interval).toBe(38) // 15 * 2.5 = 37.5 -> 38
      expect(result.repetitions).toBe(4)
    })

    it('increases ease factor for perfect quality (5)', () => {
      const result = calculateSM2(2.5, 1, 1, 5)
      expect(result.easeFactor).toBeGreaterThan(2.5)
    })

    it('decreases ease factor for quality 3', () => {
      const result = calculateSM2(2.5, 1, 1, 3)
      expect(result.easeFactor).toBeLessThan(2.5)
    })

    it('never lets ease factor go below 1.3', () => {
      // Start with minimum ease factor and fail
      const result = calculateSM2(1.3, 1, 1, 0)
      expect(result.easeFactor).toBeGreaterThanOrEqual(1.3)
    })

    it('clamps quality to valid range', () => {
      const resultHigh = calculateSM2(2.5, 0, 0, 10) // Should clamp to 5
      const resultLow = calculateSM2(2.5, 0, 0, -5) // Should clamp to 0

      expect(resultHigh.repetitions).toBe(1) // Quality 5 = success
      expect(resultLow.repetitions).toBe(0) // Quality 0 = fail
    })

    it('rounds ease factor to 2 decimal places', () => {
      const result = calculateSM2(2.5, 1, 1, 4)
      const decimalPlaces = (result.easeFactor.toString().split('.')[1] || '').length
      expect(decimalPlaces).toBeLessThanOrEqual(2)
    })
  })

  describe('calculateMasteryScore', () => {
    it('returns 0-100 range', () => {
      const score = calculateMasteryScore(5, 4, 50)
      expect(score).toBeGreaterThanOrEqual(0)
      expect(score).toBeLessThanOrEqual(100)
    })

    it('increases with higher quality', () => {
      const lowQuality = calculateMasteryScore(5, 2, 50)
      const highQuality = calculateMasteryScore(5, 5, 50)
      expect(highQuality).toBeGreaterThan(lowQuality)
    })

    it('increases with more repetitions', () => {
      const fewReps = calculateMasteryScore(2, 4, 50)
      const manyReps = calculateMasteryScore(8, 4, 50)
      expect(manyReps).toBeGreaterThan(fewReps)
    })

    it('considers previous mastery', () => {
      const lowPrev = calculateMasteryScore(5, 4, 20)
      const highPrev = calculateMasteryScore(5, 4, 80)
      expect(highPrev).toBeGreaterThan(lowPrev)
    })

    it('returns integer value', () => {
      const score = calculateMasteryScore(3, 3, 45)
      expect(Number.isInteger(score)).toBe(true)
    })

    it('starts low for new items with quality 3', () => {
      const score = calculateMasteryScore(0, 3, 0)
      expect(score).toBeLessThan(50)
    })

    it('reaches high score with many reps and perfect quality', () => {
      const score = calculateMasteryScore(10, 5, 90)
      expect(score).toBeGreaterThanOrEqual(90)
    })
  })

  describe('calculateNextReviewDate', () => {
    it('returns date in the future', () => {
      const now = new Date()
      const next = calculateNextReviewDate(5)
      expect(next.getTime()).toBeGreaterThan(now.getTime())
    })

    it('adds correct number of days', () => {
      const now = new Date()
      const todayStart = new Date(now)
      todayStart.setHours(0, 0, 0, 0)
      const next = calculateNextReviewDate(7)
      const diffDays = Math.round(
        (next.getTime() - todayStart.getTime()) / (1000 * 60 * 60 * 24)
      )
      expect(diffDays).toBe(7)
    })

    it('sets time to start of day', () => {
      const next = calculateNextReviewDate(1)
      expect(next.getHours()).toBe(0)
      expect(next.getMinutes()).toBe(0)
      expect(next.getSeconds()).toBe(0)
    })

    it('handles 0 days (due today)', () => {
      const next = calculateNextReviewDate(0)
      const today = new Date()
      expect(next.getDate()).toBe(today.getDate())
    })
  })

  describe('qualityToText', () => {
    it('returns correct text for each quality level', () => {
      expect(qualityToText(0)).toBe('No recall')
      expect(qualityToText(1)).toBe('Barely remembered')
      expect(qualityToText(2)).toBe('Recalled with difficulty')
      expect(qualityToText(3)).toBe('Correct with effort')
      expect(qualityToText(4)).toBe('Good recall')
      expect(qualityToText(5)).toBe('Perfect!')
    })

    it('returns Unknown for invalid quality', () => {
      expect(qualityToText(6)).toBe('Unknown')
      expect(qualityToText(-1)).toBe('Unknown')
    })
  })

  describe('getQualityButtons', () => {
    it('returns 4 buttons', () => {
      const buttons = getQualityButtons()
      expect(buttons).toHaveLength(4)
    })

    it('includes Again, Hard, Good, Easy labels', () => {
      const buttons = getQualityButtons()
      const labels = buttons.map((b) => b.label)
      expect(labels).toContain('Again')
      expect(labels).toContain('Hard')
      expect(labels).toContain('Good')
      expect(labels).toContain('Easy')
    })

    it('has correct quality values', () => {
      const buttons = getQualityButtons()
      expect(buttons.find((b) => b.label === 'Again')?.value).toBe(0)
      expect(buttons.find((b) => b.label === 'Hard')?.value).toBe(2)
      expect(buttons.find((b) => b.label === 'Good')?.value).toBe(3)
      expect(buttons.find((b) => b.label === 'Easy')?.value).toBe(5)
    })

    it('each button has a color', () => {
      const buttons = getQualityButtons()
      buttons.forEach((button) => {
        expect(button.color).toMatch(/^#[0-9a-f]{6}$/i)
      })
    })
  })

  describe('getDefaultSM2State', () => {
    it('returns default ease factor of 2.5', () => {
      const state = getDefaultSM2State()
      expect(state.easeFactor).toBe(2.5)
    })

    it('returns interval of 0', () => {
      const state = getDefaultSM2State()
      expect(state.interval).toBe(0)
    })

    it('returns repetitions of 0', () => {
      const state = getDefaultSM2State()
      expect(state.repetitions).toBe(0)
    })
  })

  describe('isMastered', () => {
    it('returns true when mastery >= 90 and interval >= 21', () => {
      expect(isMastered(90, 21)).toBe(true)
      expect(isMastered(95, 30)).toBe(true)
      expect(isMastered(100, 60)).toBe(true)
    })

    it('returns false when mastery < 90', () => {
      expect(isMastered(89, 21)).toBe(false)
      expect(isMastered(50, 30)).toBe(false)
    })

    it('returns false when interval < 21', () => {
      expect(isMastered(95, 20)).toBe(false)
      expect(isMastered(100, 10)).toBe(false)
    })

    it('returns false when both conditions not met', () => {
      expect(isMastered(50, 10)).toBe(false)
    })
  })
})
