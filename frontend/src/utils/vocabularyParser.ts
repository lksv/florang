/**
 * Parser for vocabulary detection and review markers in AI responses
 */

export type DetectedReason =
  | 'mispronounced'
  | 'unknown_word'
  | 'grammar_error'
  | 'vocabulary_gap'

export type Importance = 'high' | 'medium' | 'low'

export interface DetectedVocab {
  term: string
  definition: string
  example: string
  reason: DetectedReason
  context: string
  importance: Importance
  frequency: number
  topics: string[]
}

export interface ReviewedVocab {
  vocabId: string
  quality: number
}

export interface ParseResult {
  cleanText: string
  vocabItems: DetectedVocab[]
  reviewedItems: ReviewedVocab[]
}

const VOCAB_DETECTED_PATTERN =
  /\[VOCAB_DETECTED\]([\s\S]*?)\[\/VOCAB_DETECTED\]/g
const VOCAB_REVIEWED_PATTERN =
  /\[VOCAB_REVIEWED\]([\s\S]*?)\[\/VOCAB_REVIEWED\]/g

/**
 * Parse AI transcript for vocabulary detection and review markers
 */
export function parseVocabularyFromTranscript(transcript: string): ParseResult {
  const vocabItems: DetectedVocab[] = []
  const reviewedItems: ReviewedVocab[] = []

  // Extract vocabulary detection markers
  let match
  const detectedPattern = new RegExp(VOCAB_DETECTED_PATTERN.source, 'g')
  while ((match = detectedPattern.exec(transcript)) !== null) {
    try {
      const json = JSON.parse(match[1].trim())
      const vocab = validateDetectedVocab(json)
      if (vocab) {
        vocabItems.push(vocab)
      }
    } catch (e) {
      console.warn('Failed to parse VOCAB_DETECTED JSON:', e)
    }
  }

  // Extract vocabulary review markers
  const reviewedPattern = new RegExp(VOCAB_REVIEWED_PATTERN.source, 'g')
  while ((match = reviewedPattern.exec(transcript)) !== null) {
    try {
      const json = JSON.parse(match[1].trim())
      const reviewed = validateReviewedVocab(json)
      if (reviewed) {
        reviewedItems.push(reviewed)
      }
    } catch (e) {
      console.warn('Failed to parse VOCAB_REVIEWED JSON:', e)
    }
  }

  // Remove all markers from display text
  const cleanText = transcript
    .replace(VOCAB_DETECTED_PATTERN, '')
    .replace(VOCAB_REVIEWED_PATTERN, '')
    .replace(/\s+/g, ' ')
    .trim()

  return { cleanText, vocabItems, reviewedItems }
}

/**
 * Validate and normalize detected vocabulary data
 */
function validateDetectedVocab(json: unknown): DetectedVocab | null {
  if (typeof json !== 'object' || json === null) {
    return null
  }

  const data = json as Record<string, unknown>

  // Required fields
  if (
    typeof data.term !== 'string' ||
    typeof data.definition !== 'string' ||
    !data.term.trim()
  ) {
    return null
  }

  // Validate reason
  const validReasons: DetectedReason[] = [
    'mispronounced',
    'unknown_word',
    'grammar_error',
    'vocabulary_gap',
  ]
  const reason = validReasons.includes(data.reason as DetectedReason)
    ? (data.reason as DetectedReason)
    : 'vocabulary_gap'

  // Validate importance
  const validImportance: Importance[] = ['high', 'medium', 'low']
  const importance = validImportance.includes(data.importance as Importance)
    ? (data.importance as Importance)
    : 'medium'

  // Validate frequency (1-10)
  let frequency = typeof data.frequency === 'number' ? data.frequency : 5
  frequency = Math.max(1, Math.min(10, Math.round(frequency)))

  // Validate topics array
  let topics: string[] = []
  if (Array.isArray(data.topics)) {
    topics = data.topics.filter((t) => typeof t === 'string' && t.trim())
  }

  return {
    term: data.term.trim(),
    definition: data.definition.trim(),
    example: typeof data.example === 'string' ? data.example.trim() : '',
    reason,
    context: typeof data.context === 'string' ? data.context.trim() : '',
    importance,
    frequency,
    topics,
  }
}

/**
 * Validate reviewed vocabulary data
 */
function validateReviewedVocab(json: unknown): ReviewedVocab | null {
  if (typeof json !== 'object' || json === null) {
    return null
  }

  const data = json as Record<string, unknown>

  if (typeof data.vocabId !== 'string' || !data.vocabId.trim()) {
    return null
  }

  // Validate quality (0-5)
  let quality = typeof data.quality === 'number' ? data.quality : 3
  quality = Math.max(0, Math.min(5, Math.round(quality)))

  return {
    vocabId: data.vocabId.trim(),
    quality,
  }
}

/**
 * Build instruction text for AI to include review vocabulary
 */
export function buildReviewInstructions(
  items: Array<{ id: string; term: string; reason: string }>
): string {
  if (items.length === 0) {
    return ''
  }

  const itemsList = items
    .map((item) => `- "${item.term}" (id: ${item.id}) - ${item.reason}`)
    .join('\n')

  return `
# Vocabulary to Practice This Session
Try to naturally use these words and encourage the student to use them:
${itemsList}

When the student uses a review word, report the quality of their usage:
[VOCAB_REVIEWED]{"vocabId":"<id>","quality":0-5}[/VOCAB_REVIEWED]
Quality scale: 0=couldn't say, 3=said with help, 5=perfect
`
}

/**
 * Check if text contains any vocabulary markers
 */
export function hasVocabularyMarkers(text: string): boolean {
  return (
    VOCAB_DETECTED_PATTERN.test(text) || VOCAB_REVIEWED_PATTERN.test(text)
  )
}
