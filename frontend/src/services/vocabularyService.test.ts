import { describe, it, expect, vi, beforeEach } from 'vitest'
import * as firestore from 'firebase/firestore'

vi.mock('../lib/firebase', () => ({
  db: {},
}))

vi.mock('firebase/firestore', () => ({
  collection: vi.fn(),
  doc: vi.fn(),
  addDoc: vi.fn(),
  getDoc: vi.fn(),
  getDocs: vi.fn(),
  updateDoc: vi.fn(),
  query: vi.fn(),
  where: vi.fn(),
  orderBy: vi.fn(),
  limit: vi.fn(),
  serverTimestamp: vi.fn(() => ({ _serverTimestamp: true })),
}))

import {
  createVocabularyItem,
  getDueVocabulary,
  getVocabularyForTopic,
  getUserVocabulary,
  submitReview,
  getVocabularyStats,
  checkDuplicateTerm,
  getVocabularyItem,
  archiveVocabularyItem,
} from './vocabularyService'

describe('vocabularyService', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe('createVocabularyItem', () => {
    it('creates item with SM-2 defaults', async () => {
      vi.mocked(firestore.addDoc).mockResolvedValue({ id: 'vocab-1' } as never)

      const result = await createVocabularyItem('user-1', {
        term: 'hello',
        definition: 'a greeting',
        exampleSentence: 'Hello, how are you?',
        sourceConversationId: 'conv-1',
        sourceTopic: 'greeting',
        sourceContext: 'student said helo',
        detectedReason: 'mispronounced',
        importance: 'high',
        frequency: 9,
        topicRelevance: ['greeting', 'basic'],
      })

      expect(result).toBe('vocab-1')
      expect(firestore.addDoc).toHaveBeenCalledWith(
        undefined,
        expect.objectContaining({
          term: 'hello',
          definition: 'a greeting',
          easeFactor: 2.5,
          interval: 0,
          repetitions: 0,
          masteryScore: 0,
          status: 'active',
          importance: 'high',
          frequency: 9,
          topicRelevance: ['greeting', 'basic'],
        })
      )
    })

    it('sets null for optional nativeTranslation', async () => {
      vi.mocked(firestore.addDoc).mockResolvedValue({ id: 'vocab-2' } as never)

      await createVocabularyItem('user-1', {
        term: 'test',
        definition: 'a trial',
        exampleSentence: 'This is a test',
        sourceConversationId: 'conv-1',
        sourceTopic: 'general',
        sourceContext: '',
        detectedReason: 'vocabulary_gap',
        importance: 'medium',
        frequency: 5,
        topicRelevance: [],
      })

      expect(firestore.addDoc).toHaveBeenCalledWith(
        undefined,
        expect.objectContaining({
          nativeTranslation: null,
        })
      )
    })
  })

  describe('getDueVocabulary', () => {
    it('returns due items sorted by importance', async () => {
      const mockDocs = [
        {
          id: 'vocab-1',
          data: () => ({
            term: 'low-importance',
            importance: 'low',
            frequency: 5,
            nextReviewDate: { toDate: () => new Date() },
          }),
        },
        {
          id: 'vocab-2',
          data: () => ({
            term: 'high-importance',
            importance: 'high',
            frequency: 9,
            nextReviewDate: { toDate: () => new Date() },
          }),
        },
        {
          id: 'vocab-3',
          data: () => ({
            term: 'medium-importance',
            importance: 'medium',
            frequency: 7,
            nextReviewDate: { toDate: () => new Date() },
          }),
        },
      ]
      vi.mocked(firestore.getDocs).mockResolvedValue({ docs: mockDocs } as never)

      const result = await getDueVocabulary('user-1', 10)

      expect(result).toHaveLength(3)
      expect(result[0].importance).toBe('high')
      expect(result[1].importance).toBe('medium')
      expect(result[2].importance).toBe('low')
    })

    it('respects maxItems limit', async () => {
      const mockDocs = Array(10)
        .fill(null)
        .map((_, i) => ({
          id: `vocab-${i}`,
          data: () => ({
            term: `word-${i}`,
            importance: 'medium',
            frequency: 5,
          }),
        }))
      vi.mocked(firestore.getDocs).mockResolvedValue({ docs: mockDocs } as never)

      const result = await getDueVocabulary('user-1', 5)

      expect(result).toHaveLength(5)
    })
  })

  describe('getVocabularyForTopic', () => {
    it('queries by topic relevance', async () => {
      vi.mocked(firestore.getDocs).mockResolvedValue({ docs: [] } as never)

      await getVocabularyForTopic('user-1', 'greeting', 5)

      expect(firestore.where).toHaveBeenCalledWith(
        'topicRelevance',
        'array-contains',
        'greeting'
      )
    })

    it('sorts by importance then by mastery score', async () => {
      const mockDocs = [
        {
          id: 'vocab-1',
          data: () => ({
            term: 'medium-high-mastery',
            importance: 'medium',
            masteryScore: 80,
          }),
        },
        {
          id: 'vocab-2',
          data: () => ({
            term: 'high-low-mastery',
            importance: 'high',
            masteryScore: 20,
          }),
        },
        {
          id: 'vocab-3',
          data: () => ({
            term: 'high-high-mastery',
            importance: 'high',
            masteryScore: 70,
          }),
        },
      ]
      vi.mocked(firestore.getDocs).mockResolvedValue({ docs: mockDocs } as never)

      const result = await getVocabularyForTopic('user-1', 'greeting', 10)

      expect(result[0].importance).toBe('high')
      expect(result[0].masteryScore).toBe(20) // Lower mastery first
      expect(result[1].masteryScore).toBe(70)
      expect(result[2].importance).toBe('medium')
    })
  })

  describe('getUserVocabulary', () => {
    it('returns all items without filter', async () => {
      const mockDocs = [
        { id: 'vocab-1', data: () => ({ term: 'word1', status: 'active' }) },
        { id: 'vocab-2', data: () => ({ term: 'word2', status: 'mastered' }) },
      ]
      vi.mocked(firestore.getDocs).mockResolvedValue({ docs: mockDocs } as never)

      const result = await getUserVocabulary('user-1')

      expect(result).toHaveLength(2)
    })

    it('filters by status when provided', async () => {
      vi.mocked(firestore.getDocs).mockResolvedValue({ docs: [] } as never)

      await getUserVocabulary('user-1', 'mastered')

      expect(firestore.where).toHaveBeenCalledWith('status', '==', 'mastered')
    })
  })

  describe('submitReview', () => {
    it('applies SM-2 algorithm and updates item', async () => {
      vi.mocked(firestore.getDoc).mockResolvedValue({
        exists: () => true,
        id: 'vocab-1',
        data: () => ({
          easeFactor: 2.5,
          interval: 1,
          repetitions: 1,
          masteryScore: 30,
        }),
      } as never)
      vi.mocked(firestore.updateDoc).mockResolvedValue(undefined)
      vi.mocked(firestore.addDoc).mockResolvedValue({ id: 'review-1' } as never)

      await submitReview('user-1', 'vocab-1', 4, 2000, 'flashcard')

      expect(firestore.updateDoc).toHaveBeenCalledWith(
        undefined,
        expect.objectContaining({
          repetitions: 2, // Incremented
          interval: 6, // Second success = 6 days
        })
      )
      expect(firestore.addDoc).toHaveBeenCalled() // Review record
    })

    it('resets on failed recall (quality < 3)', async () => {
      vi.mocked(firestore.getDoc).mockResolvedValue({
        exists: () => true,
        id: 'vocab-1',
        data: () => ({
          easeFactor: 2.5,
          interval: 10,
          repetitions: 5,
          masteryScore: 60,
        }),
      } as never)
      vi.mocked(firestore.updateDoc).mockResolvedValue(undefined)
      vi.mocked(firestore.addDoc).mockResolvedValue({ id: 'review-1' } as never)

      await submitReview('user-1', 'vocab-1', 2, 3000, 'flashcard')

      expect(firestore.updateDoc).toHaveBeenCalledWith(
        undefined,
        expect.objectContaining({
          repetitions: 0, // Reset
          interval: 1, // Back to 1 day
        })
      )
    })

    it('throws if vocabulary item not found', async () => {
      vi.mocked(firestore.getDoc).mockResolvedValue({
        exists: () => false,
      } as never)

      await expect(
        submitReview('user-1', 'nonexistent', 4, 1000, 'flashcard')
      ).rejects.toThrow('Vocabulary item not found')
    })

    it('includes conversationId in review when provided', async () => {
      vi.mocked(firestore.getDoc).mockResolvedValue({
        exists: () => true,
        id: 'vocab-1',
        data: () => ({
          easeFactor: 2.5,
          interval: 0,
          repetitions: 0,
          masteryScore: 0,
        }),
      } as never)
      vi.mocked(firestore.updateDoc).mockResolvedValue(undefined)
      vi.mocked(firestore.addDoc).mockResolvedValue({ id: 'review-1' } as never)

      await submitReview('user-1', 'vocab-1', 4, 1000, 'conversation', 'conv-123')

      expect(firestore.addDoc).toHaveBeenCalledWith(
        undefined,
        expect.objectContaining({
          reviewType: 'conversation',
          conversationId: 'conv-123',
        })
      )
    })
  })

  describe('getVocabularyStats', () => {
    it('calculates statistics correctly', async () => {
      const now = new Date()
      const past = new Date(now.getTime() - 86400000) // Yesterday
      const future = new Date(now.getTime() + 86400000) // Tomorrow

      const mockDocs = [
        {
          id: 'vocab-1',
          data: () => ({
            status: 'active',
            masteryScore: 50,
            nextReviewDate: { toDate: () => past },
          }),
        },
        {
          id: 'vocab-2',
          data: () => ({
            status: 'active',
            masteryScore: 70,
            nextReviewDate: { toDate: () => future },
          }),
        },
        {
          id: 'vocab-3',
          data: () => ({
            status: 'mastered',
            masteryScore: 95,
            nextReviewDate: { toDate: () => future },
          }),
        },
      ]
      vi.mocked(firestore.getDocs).mockResolvedValue({ docs: mockDocs } as never)

      const stats = await getVocabularyStats('user-1')

      expect(stats.totalItems).toBe(3)
      expect(stats.dueNow).toBe(1) // Only past due active item
      expect(stats.mastered).toBe(1)
      expect(stats.averageMastery).toBe(72) // (50+70+95)/3 = 71.67 -> 72
    })

    it('handles empty vocabulary', async () => {
      vi.mocked(firestore.getDocs).mockResolvedValue({ docs: [] } as never)

      const stats = await getVocabularyStats('user-1')

      expect(stats.totalItems).toBe(0)
      expect(stats.dueNow).toBe(0)
      expect(stats.mastered).toBe(0)
      expect(stats.averageMastery).toBe(0)
    })
  })

  describe('checkDuplicateTerm', () => {
    it('returns true if term exists', async () => {
      vi.mocked(firestore.getDocs).mockResolvedValue({
        empty: false,
        docs: [{ id: 'existing' }],
      } as never)

      const result = await checkDuplicateTerm('user-1', 'hello')

      expect(result).toBe(true)
      expect(firestore.where).toHaveBeenCalledWith('term', '==', 'hello')
    })

    it('returns false if term does not exist', async () => {
      vi.mocked(firestore.getDocs).mockResolvedValue({
        empty: true,
        docs: [],
      } as never)

      const result = await checkDuplicateTerm('user-1', 'newword')

      expect(result).toBe(false)
    })

    it('trims whitespace from term', async () => {
      vi.mocked(firestore.getDocs).mockResolvedValue({
        empty: true,
        docs: [],
      } as never)

      await checkDuplicateTerm('user-1', '  hello  ')

      expect(firestore.where).toHaveBeenCalledWith('term', '==', 'hello')
    })
  })

  describe('getVocabularyItem', () => {
    it('returns item if exists', async () => {
      vi.mocked(firestore.getDoc).mockResolvedValue({
        exists: () => true,
        id: 'vocab-1',
        data: () => ({ term: 'hello', definition: 'greeting' }),
      } as never)

      const result = await getVocabularyItem('user-1', 'vocab-1')

      expect(result).toEqual({
        id: 'vocab-1',
        term: 'hello',
        definition: 'greeting',
      })
    })

    it('returns null if not exists', async () => {
      vi.mocked(firestore.getDoc).mockResolvedValue({
        exists: () => false,
      } as never)

      const result = await getVocabularyItem('user-1', 'nonexistent')

      expect(result).toBeNull()
    })
  })

  describe('archiveVocabularyItem', () => {
    it('updates status to archived', async () => {
      vi.mocked(firestore.updateDoc).mockResolvedValue(undefined)

      await archiveVocabularyItem('user-1', 'vocab-1')

      expect(firestore.updateDoc).toHaveBeenCalledWith(undefined, {
        status: 'archived',
      })
    })
  })
})
