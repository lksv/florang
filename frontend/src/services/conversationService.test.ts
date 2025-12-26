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

// Import after mocks
import {
  createConversation,
  addMessage,
  endConversation,
  getUserConversations,
  getConversationMessages,
  addToolCall,
  getConversationToolCalls,
} from './conversationService'

describe('conversationService', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe('createConversation', () => {
    it('creates a new conversation document', async () => {
      const mockDocRef = { id: 'conv-123' }
      vi.mocked(firestore.addDoc).mockResolvedValue(mockDocRef as never)

      const result = await createConversation('user-1', 'greeting', 'beginner', 'shimmer')

      expect(result).toBe('conv-123')
      expect(firestore.addDoc).toHaveBeenCalledWith(
        undefined,
        expect.objectContaining({
          userId: 'user-1',
          topic: 'greeting',
          difficulty: 'beginner',
          voice: 'shimmer',
          status: 'active',
          messageCount: 0,
        })
      )
    })
  })

  describe('addMessage', () => {
    it('adds a message and updates conversation counts', async () => {
      vi.mocked(firestore.addDoc).mockResolvedValue({ id: 'msg-1' } as never)
      vi.mocked(firestore.getDoc).mockResolvedValue({
        exists: () => true,
        data: () => ({
          messageCount: 5,
          userMessageCount: 2,
          assistantMessageCount: 3,
        }),
      } as never)
      vi.mocked(firestore.updateDoc).mockResolvedValue(undefined)

      await addMessage('conv-123', {
        id: 'msg-1',
        role: 'user',
        text: 'Hello',
        order: 1,
      })

      expect(firestore.addDoc).toHaveBeenCalled()
      expect(firestore.updateDoc).toHaveBeenCalledWith(
        undefined,
        expect.objectContaining({
          messageCount: 6,
          userMessageCount: 3,
          assistantMessageCount: 3,
        })
      )
    })

    it('increments assistant count for assistant messages', async () => {
      vi.mocked(firestore.addDoc).mockResolvedValue({ id: 'msg-2' } as never)
      vi.mocked(firestore.getDoc).mockResolvedValue({
        exists: () => true,
        data: () => ({
          messageCount: 5,
          userMessageCount: 2,
          assistantMessageCount: 3,
        }),
      } as never)
      vi.mocked(firestore.updateDoc).mockResolvedValue(undefined)

      await addMessage('conv-123', {
        id: 'msg-2',
        role: 'assistant',
        text: 'Hi there!',
        order: 2,
      })

      expect(firestore.updateDoc).toHaveBeenCalledWith(
        undefined,
        expect.objectContaining({
          messageCount: 6,
          userMessageCount: 2,
          assistantMessageCount: 4,
        })
      )
    })
  })

  describe('endConversation', () => {
    it('updates conversation with end time and status', async () => {
      const mockStartTime = new Date('2024-01-01T10:00:00Z')
      vi.mocked(firestore.getDoc).mockResolvedValue({
        exists: () => true,
        data: () => ({
          startedAt: { toDate: () => mockStartTime },
        }),
      } as never)
      vi.mocked(firestore.updateDoc).mockResolvedValue(undefined)

      await endConversation('conv-123', 'completed')

      expect(firestore.updateDoc).toHaveBeenCalledWith(
        undefined,
        expect.objectContaining({
          status: 'completed',
          errorMessage: null,
        })
      )
    })

    it('sets error message when status is error', async () => {
      vi.mocked(firestore.getDoc).mockResolvedValue({
        exists: () => true,
        data: () => ({
          startedAt: { toDate: () => new Date() },
        }),
      } as never)
      vi.mocked(firestore.updateDoc).mockResolvedValue(undefined)

      await endConversation('conv-123', 'error', 'Connection failed')

      expect(firestore.updateDoc).toHaveBeenCalledWith(
        undefined,
        expect.objectContaining({
          status: 'error',
          errorMessage: 'Connection failed',
        })
      )
    })
  })

  describe('getUserConversations', () => {
    it('returns conversations for user', async () => {
      const mockDocs = [
        { id: 'conv-1', data: () => ({ topic: 'greeting', userId: 'user-1' }) },
        { id: 'conv-2', data: () => ({ topic: 'colors', userId: 'user-1' }) },
      ]
      vi.mocked(firestore.getDocs).mockResolvedValue({
        docs: mockDocs,
      } as never)

      const result = await getUserConversations('user-1')

      expect(result).toHaveLength(2)
      expect(result[0].id).toBe('conv-1')
      expect(result[1].id).toBe('conv-2')
      expect(firestore.where).toHaveBeenCalledWith('userId', '==', 'user-1')
      expect(firestore.orderBy).toHaveBeenCalledWith('startedAt', 'desc')
    })

    it('respects maxResults parameter', async () => {
      vi.mocked(firestore.getDocs).mockResolvedValue({ docs: [] } as never)

      await getUserConversations('user-1', 10)

      expect(firestore.limit).toHaveBeenCalledWith(10)
    })
  })

  describe('getConversationMessages', () => {
    it('returns messages ordered by order field', async () => {
      const mockDocs = [
        { data: () => ({ id: 'msg-1', text: 'Hello', order: 1 }) },
        { data: () => ({ id: 'msg-2', text: 'Hi', order: 2 }) },
      ]
      vi.mocked(firestore.getDocs).mockResolvedValue({
        docs: mockDocs,
      } as never)

      const result = await getConversationMessages('conv-123')

      expect(result).toHaveLength(2)
      expect(result[0].text).toBe('Hello')
      expect(firestore.orderBy).toHaveBeenCalledWith('order', 'asc')
    })
  })

  describe('addToolCall', () => {
    it('creates document in toolCalls subcollection', async () => {
      vi.mocked(firestore.addDoc).mockResolvedValue({ id: 'tc-1' } as never)

      await addToolCall('conv-123', {
        callId: 'call-456',
        functionName: 'report_vocabulary',
        arguments: { term: 'hello' },
        output: { success: true },
        order: 1,
      })

      expect(firestore.collection).toHaveBeenCalledWith(
        expect.anything(),
        'conversations',
        'conv-123',
        'toolCalls'
      )
      expect(firestore.addDoc).toHaveBeenCalled()
    })

    it('saves all fields correctly', async () => {
      vi.mocked(firestore.addDoc).mockResolvedValue({ id: 'tc-2' } as never)

      await addToolCall('conv-abc', {
        callId: 'call-789',
        functionName: 'report_vocabulary_review',
        arguments: { vocabId: 'vocab-123', quality: 4 },
        output: { success: true, message: 'Review recorded' },
        order: 5,
      })

      expect(firestore.addDoc).toHaveBeenCalledWith(
        undefined, // collection reference (mocked)
        expect.objectContaining({
          callId: 'call-789',
          functionName: 'report_vocabulary_review',
          arguments: { vocabId: 'vocab-123', quality: 4 },
          output: { success: true, message: 'Review recorded' },
          order: 5,
        })
      )
    })
  })

  describe('getConversationToolCalls', () => {
    it('returns empty array when no tool calls', async () => {
      vi.mocked(firestore.getDocs).mockResolvedValue({
        docs: [],
      } as never)

      const result = await getConversationToolCalls('conv-empty')

      expect(result).toEqual([])
      expect(firestore.collection).toHaveBeenCalledWith(
        expect.anything(),
        'conversations',
        'conv-empty',
        'toolCalls'
      )
    })

    it('returns tool calls sorted by order', async () => {
      const mockDocs = [
        {
          id: 'tc-1',
          data: () => ({
            callId: 'call-1',
            functionName: 'report_vocabulary',
            arguments: { term: 'hello' },
            output: { success: true },
            order: 1,
          }),
        },
        {
          id: 'tc-2',
          data: () => ({
            callId: 'call-2',
            functionName: 'report_vocabulary_review',
            arguments: { vocabId: 'v1', quality: 5 },
            output: { success: true },
            order: 3,
          }),
        },
      ]

      vi.mocked(firestore.getDocs).mockResolvedValue({
        docs: mockDocs,
      } as never)

      const result = await getConversationToolCalls('conv-with-calls')

      expect(result).toHaveLength(2)
      expect(result[0].id).toBe('tc-1')
      expect(result[0].functionName).toBe('report_vocabulary')
      expect(result[1].id).toBe('tc-2')
      expect(result[1].functionName).toBe('report_vocabulary_review')
      expect(firestore.orderBy).toHaveBeenCalledWith('order', 'asc')
    })
  })
})
