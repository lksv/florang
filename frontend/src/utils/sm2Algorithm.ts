/**
 * SM-2 Spaced Repetition Algorithm
 *
 * Quality ratings:
 * 0 - Complete blackout, no recall
 * 1 - Incorrect, but upon seeing correct answer remembered
 * 2 - Incorrect, but answer seemed easy to recall
 * 3 - Correct with serious difficulty
 * 4 - Correct with some hesitation
 * 5 - Perfect response
 */

export interface SM2State {
  easeFactor: number
  interval: number
  repetitions: number
}

export interface SM2Result extends SM2State {
  nextReviewDate: Date
}

const MIN_EASE_FACTOR = 1.3
const DEFAULT_EASE_FACTOR = 2.5

export function calculateSM2(
  easeFactor: number,
  interval: number,
  repetitions: number,
  quality: number
): SM2State {
  // Validate quality (0-5)
  quality = Math.max(0, Math.min(5, Math.round(quality)))

  let newEaseFactor = easeFactor
  let newInterval = interval
  let newRepetitions = repetitions

  // Quality < 3 means failure - reset repetitions
  if (quality < 3) {
    newRepetitions = 0
    newInterval = 1 // Review tomorrow
  } else {
    // Successful recall
    if (repetitions === 0) {
      newInterval = 1
    } else if (repetitions === 1) {
      newInterval = 6
    } else {
      newInterval = Math.round(interval * easeFactor)
    }
    newRepetitions = repetitions + 1
  }

  // Update ease factor based on quality
  // EF' = EF + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02))
  newEaseFactor =
    easeFactor + (0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02))

  // Ensure ease factor doesn't go below minimum
  if (newEaseFactor < MIN_EASE_FACTOR) {
    newEaseFactor = MIN_EASE_FACTOR
  }

  return {
    easeFactor: Math.round(newEaseFactor * 100) / 100, // Round to 2 decimals
    interval: newInterval,
    repetitions: newRepetitions,
  }
}

export function calculateNextReviewDate(intervalDays: number): Date {
  const next = new Date()
  next.setDate(next.getDate() + intervalDays)
  next.setHours(0, 0, 0, 0) // Start of day
  return next
}

/**
 * Calculate mastery score (0-100) based on review history
 * Factors:
 * - Current quality rating (50%)
 * - Number of successful repetitions (30%)
 * - Blend with previous mastery (20%)
 */
export function calculateMasteryScore(
  repetitions: number,
  lastQuality: number,
  previousMastery: number
): number {
  // Quality component (0-50 points)
  const qualityScore = (lastQuality / 5) * 50

  // Repetitions component (0-30 points, max at 10 reps)
  const repScore = Math.min(repetitions / 10, 1) * 30

  // Previous mastery component (0-20 points)
  const previousScore = (previousMastery / 100) * 20

  const totalScore = qualityScore + repScore + previousScore

  return Math.round(Math.max(0, Math.min(100, totalScore)))
}

/**
 * Convert quality to descriptive text for UI
 */
export function qualityToText(quality: number): string {
  switch (quality) {
    case 0:
      return 'No recall'
    case 1:
      return 'Barely remembered'
    case 2:
      return 'Recalled with difficulty'
    case 3:
      return 'Correct with effort'
    case 4:
      return 'Good recall'
    case 5:
      return 'Perfect!'
    default:
      return 'Unknown'
  }
}

/**
 * Get recommended quality buttons for flashcard UI
 */
export function getQualityButtons(): Array<{
  value: number
  label: string
  color: string
}> {
  return [
    { value: 0, label: 'Again', color: '#c62828' }, // Red
    { value: 2, label: 'Hard', color: '#ef6c00' }, // Orange
    { value: 3, label: 'Good', color: '#2e7d32' }, // Green
    { value: 5, label: 'Easy', color: '#1565c0' }, // Blue
  ]
}

/**
 * Get default SM-2 state for a new vocabulary item
 */
export function getDefaultSM2State(): SM2State {
  return {
    easeFactor: DEFAULT_EASE_FACTOR,
    interval: 0,
    repetitions: 0,
  }
}

/**
 * Check if an item should be considered mastered
 */
export function isMastered(masteryScore: number, interval: number): boolean {
  return masteryScore >= 90 && interval >= 21
}
