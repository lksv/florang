import { describe, it, expect, vi, beforeEach } from 'vitest'
import {
  parseVocabularyFromTranscript,
  buildReviewInstructions,
  hasVocabularyMarkers,
  type DetectedVocab,
} from './vocabularyParser'

describe('vocabularyParser', () => {
  beforeEach(() => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
  })

  describe('parseVocabularyFromTranscript', () => {
    it('extracts single vocabulary item from transcript', () => {
      const transcript = `Great job! [VOCAB_DETECTED]{"term":"pronunciation","definition":"how to say a word","example":"Your pronunciation is improving","reason":"mispronounced","context":"student said pronunsiation","importance":"high","frequency":8,"topics":["speaking"]}[/VOCAB_DETECTED] Keep practicing!`

      const result = parseVocabularyFromTranscript(transcript)

      expect(result.cleanText).toBe('Great job! Keep practicing!')
      expect(result.vocabItems).toHaveLength(1)
      expect(result.vocabItems[0].term).toBe('pronunciation')
      expect(result.vocabItems[0].definition).toBe('how to say a word')
      expect(result.vocabItems[0].importance).toBe('high')
      expect(result.vocabItems[0].frequency).toBe(8)
      expect(result.vocabItems[0].topics).toEqual(['speaking'])
    })

    it('handles multiple vocabulary items', () => {
      const transcript = `[VOCAB_DETECTED]{"term":"hello","definition":"greeting","example":"Hello!","reason":"unknown_word","context":"","importance":"high","frequency":10,"topics":["greeting"]}[/VOCAB_DETECTED] Some text [VOCAB_DETECTED]{"term":"goodbye","definition":"farewell","example":"Goodbye!","reason":"vocabulary_gap","context":"","importance":"medium","frequency":9,"topics":["greeting"]}[/VOCAB_DETECTED]`

      const result = parseVocabularyFromTranscript(transcript)

      expect(result.vocabItems).toHaveLength(2)
      expect(result.vocabItems[0].term).toBe('hello')
      expect(result.vocabItems[1].term).toBe('goodbye')
      expect(result.cleanText).toBe('Some text')
    })

    it('handles no vocabulary markers', () => {
      const transcript = 'Just normal text here without any markers.'
      const result = parseVocabularyFromTranscript(transcript)

      expect(result.cleanText).toBe('Just normal text here without any markers.')
      expect(result.vocabItems).toHaveLength(0)
      expect(result.reviewedItems).toHaveLength(0)
    })

    it('parses review markers', () => {
      const transcript = `Good job using that word! [VOCAB_REVIEWED]{"vocabId":"abc123","quality":4}[/VOCAB_REVIEWED] Continue.`

      const result = parseVocabularyFromTranscript(transcript)

      expect(result.cleanText).toBe('Good job using that word! Continue.')
      expect(result.reviewedItems).toHaveLength(1)
      expect(result.reviewedItems[0].vocabId).toBe('abc123')
      expect(result.reviewedItems[0].quality).toBe(4)
    })

    it('handles both detection and review markers', () => {
      const transcript = `[VOCAB_DETECTED]{"term":"test","definition":"a trial","example":"This is a test","reason":"grammar_error","context":"said teste","importance":"low","frequency":7,"topics":[]}[/VOCAB_DETECTED] Nice! [VOCAB_REVIEWED]{"vocabId":"xyz789","quality":5}[/VOCAB_REVIEWED]`

      const result = parseVocabularyFromTranscript(transcript)

      expect(result.vocabItems).toHaveLength(1)
      expect(result.reviewedItems).toHaveLength(1)
      expect(result.cleanText).toBe('Nice!')
    })

    it('handles malformed JSON gracefully', () => {
      const transcript = `[VOCAB_DETECTED]{invalid json}[/VOCAB_DETECTED] Still works.`

      const result = parseVocabularyFromTranscript(transcript)

      expect(result.cleanText).toBe('Still works.')
      expect(result.vocabItems).toHaveLength(0)
      expect(console.warn).toHaveBeenCalled()
    })

    it('handles multiline JSON', () => {
      const transcript = `[VOCAB_DETECTED]{
        "term": "hello",
        "definition": "a greeting",
        "example": "Hello there!",
        "reason": "mispronounced",
        "context": "said helo",
        "importance": "high",
        "frequency": 10,
        "topics": ["greeting", "basic"]
      }[/VOCAB_DETECTED] Good!`

      const result = parseVocabularyFromTranscript(transcript)

      expect(result.vocabItems).toHaveLength(1)
      expect(result.vocabItems[0].term).toBe('hello')
      expect(result.vocabItems[0].topics).toEqual(['greeting', 'basic'])
    })

    it('provides defaults for missing optional fields', () => {
      const transcript = `[VOCAB_DETECTED]{"term":"minimal","definition":"bare minimum"}[/VOCAB_DETECTED]`

      const result = parseVocabularyFromTranscript(transcript)

      expect(result.vocabItems).toHaveLength(1)
      expect(result.vocabItems[0].reason).toBe('vocabulary_gap') // default
      expect(result.vocabItems[0].importance).toBe('medium') // default
      expect(result.vocabItems[0].frequency).toBe(5) // default
      expect(result.vocabItems[0].topics).toEqual([]) // default
      expect(result.vocabItems[0].example).toBe('') // default
      expect(result.vocabItems[0].context).toBe('') // default
    })

    it('clamps frequency to 1-10 range', () => {
      const transcript1 = `[VOCAB_DETECTED]{"term":"a","definition":"b","frequency":15}[/VOCAB_DETECTED]`
      const transcript2 = `[VOCAB_DETECTED]{"term":"c","definition":"d","frequency":-5}[/VOCAB_DETECTED]`

      const result1 = parseVocabularyFromTranscript(transcript1)
      const result2 = parseVocabularyFromTranscript(transcript2)

      expect(result1.vocabItems[0].frequency).toBe(10)
      expect(result2.vocabItems[0].frequency).toBe(1)
    })

    it('clamps quality to 0-5 range', () => {
      const transcript1 = `[VOCAB_REVIEWED]{"vocabId":"a","quality":10}[/VOCAB_REVIEWED]`
      const transcript2 = `[VOCAB_REVIEWED]{"vocabId":"b","quality":-2}[/VOCAB_REVIEWED]`

      const result1 = parseVocabularyFromTranscript(transcript1)
      const result2 = parseVocabularyFromTranscript(transcript2)

      expect(result1.reviewedItems[0].quality).toBe(5)
      expect(result2.reviewedItems[0].quality).toBe(0)
    })

    it('rejects vocab items without term', () => {
      const transcript = `[VOCAB_DETECTED]{"definition":"missing term"}[/VOCAB_DETECTED]`

      const result = parseVocabularyFromTranscript(transcript)

      expect(result.vocabItems).toHaveLength(0)
    })

    it('rejects vocab items without definition', () => {
      const transcript = `[VOCAB_DETECTED]{"term":"missing definition"}[/VOCAB_DETECTED]`

      const result = parseVocabularyFromTranscript(transcript)

      expect(result.vocabItems).toHaveLength(0)
    })

    it('rejects review items without vocabId', () => {
      const transcript = `[VOCAB_REVIEWED]{"quality":4}[/VOCAB_REVIEWED]`

      const result = parseVocabularyFromTranscript(transcript)

      expect(result.reviewedItems).toHaveLength(0)
    })

    it('trims whitespace from extracted values', () => {
      const transcript = `[VOCAB_DETECTED]{"term":"  hello  ","definition":"  greeting  "}[/VOCAB_DETECTED]`

      const result = parseVocabularyFromTranscript(transcript)

      expect(result.vocabItems[0].term).toBe('hello')
      expect(result.vocabItems[0].definition).toBe('greeting')
    })

    it('normalizes whitespace in clean text', () => {
      const transcript = `Hello   [VOCAB_DETECTED]{"term":"a","definition":"b"}[/VOCAB_DETECTED]   World`

      const result = parseVocabularyFromTranscript(transcript)

      expect(result.cleanText).toBe('Hello World')
    })

    it('filters non-string topics from array', () => {
      const transcript = `[VOCAB_DETECTED]{"term":"test","definition":"test","topics":["valid",123,null,"also valid"]}[/VOCAB_DETECTED]`

      const result = parseVocabularyFromTranscript(transcript)

      expect(result.vocabItems[0].topics).toEqual(['valid', 'also valid'])
    })
  })

  describe('buildReviewInstructions', () => {
    it('returns empty string for empty array', () => {
      const result = buildReviewInstructions([])
      expect(result).toBe('')
    })

    it('builds instruction text with vocabulary items', () => {
      const items = [
        { id: 'abc123', term: 'hello', reason: 'pronunciation issue' },
        { id: 'def456', term: 'goodbye', reason: 'unknown word' },
      ]

      const result = buildReviewInstructions(items)

      expect(result).toContain('Vocabulary to Practice')
      expect(result).toContain('"hello" (id: abc123)')
      expect(result).toContain('"goodbye" (id: def456)')
      expect(result).toContain('[VOCAB_REVIEWED]')
    })

    it('includes quality scale explanation', () => {
      const items = [{ id: 'a', term: 'test', reason: 'test' }]

      const result = buildReviewInstructions(items)

      expect(result).toContain('0=couldn\'t say')
      expect(result).toContain('5=perfect')
    })
  })

  describe('hasVocabularyMarkers', () => {
    it('returns true for VOCAB_DETECTED marker', () => {
      expect(hasVocabularyMarkers('[VOCAB_DETECTED]...[/VOCAB_DETECTED]')).toBe(
        true
      )
    })

    it('returns true for VOCAB_REVIEWED marker', () => {
      expect(hasVocabularyMarkers('[VOCAB_REVIEWED]...[/VOCAB_REVIEWED]')).toBe(
        true
      )
    })

    it('returns false for plain text', () => {
      expect(hasVocabularyMarkers('Just normal text')).toBe(false)
    })

    it('returns false for partial markers', () => {
      expect(hasVocabularyMarkers('[VOCAB_DETECTED] without end')).toBe(false)
    })
  })
})
