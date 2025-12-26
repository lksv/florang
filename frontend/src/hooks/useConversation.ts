import { useRef, useCallback } from 'react'
import {
  createConversation,
  addMessage,
  endConversation,
} from '../services/conversationService'
import {
  createVocabularyItem,
  checkDuplicateTerm,
  submitReview,
  type VocabularyItem,
} from '../services/vocabularyService'
import type { DetectedVocab } from '../utils/vocabularyParser'

export interface Message {
  id: string
  role: 'user' | 'assistant'
  text: string
  modelTranscript?: string
  confidence?: 'high' | 'medium' | 'low'
  pronunciationNotes?: string
  rawText?: string
  timestamp: Date
  isPartial?: boolean
  order: number
}

export interface UseConversationOptions {
  userId: string | undefined
  topic: string
  conversationIdRef: React.MutableRefObject<string | null>
  onVocabDetected?: () => void
}

export function useConversation({ userId, topic, conversationIdRef, onVocabDetected }: UseConversationOptions) {
  const savedMessageIdsRef = useRef<Set<string>>(new Set())
  const vocabReviewItemsRef = useRef<VocabularyItem[]>([])

  const startConversation = useCallback(async (
    topic: string,
    difficulty: string,
    voice: string
  ): Promise<string> => {
    if (!userId) {
      throw new Error('User ID is required to start conversation')
    }

    const convId = await createConversation(
      userId,
      topic,
      difficulty,
      voice
    )
    conversationIdRef.current = convId
    savedMessageIdsRef.current.clear()
    return convId
  }, [userId, conversationIdRef])

  const endCurrentConversation = useCallback(async (status: 'completed' | 'error' = 'completed') => {
    if (conversationIdRef.current) {
      try {
        await endConversation(conversationIdRef.current, status)
      } catch (err) {
        console.error('Failed to end conversation:', err)
      }
      conversationIdRef.current = null
      savedMessageIdsRef.current.clear()
    }
  }, [conversationIdRef])

  const saveMessage = useCallback(async (message: Message) => {
    const conversationId = conversationIdRef.current
    if (!conversationId) return
    if (savedMessageIdsRef.current.has(message.id)) return

    try {
      await addMessage(conversationId, {
        id: message.id,
        role: message.role,
        text: message.text,
        rawText: message.rawText,
        modelTranscript: message.modelTranscript,
        confidence: message.confidence,
        pronunciationNotes: message.pronunciationNotes,
        order: message.order,
      })
      savedMessageIdsRef.current.add(message.id)
    } catch (err) {
      console.error('Failed to save message:', err)
    }
  }, [conversationIdRef])

  const saveDetectedVocabulary = useCallback(async (vocab: DetectedVocab) => {
    if (!userId || !conversationIdRef.current) return

    try {
      // Check for duplicates
      const isDuplicate = await checkDuplicateTerm(userId, vocab.term)
      if (isDuplicate) {
        console.log('Vocabulary already exists:', vocab.term)
        return
      }

      await createVocabularyItem(userId, {
        term: vocab.term,
        definition: vocab.definition,
        exampleSentence: vocab.example,
        sourceConversationId: conversationIdRef.current,
        sourceTopic: topic,
        sourceContext: vocab.context,
        detectedReason: vocab.reason,
        importance: vocab.importance,
        frequency: vocab.frequency,
        topicRelevance: vocab.topics.length > 0 ? vocab.topics : [topic],
      })

      if (onVocabDetected) {
        onVocabDetected()
      }
      console.log('Saved vocabulary:', vocab.term)
    } catch (err) {
      console.error('Failed to save vocabulary:', err)
    }
  }, [userId, topic, conversationIdRef, onVocabDetected])

  const handleReviewedVocabulary = useCallback(async (vocabId: string, quality: number) => {
    if (!userId) return

    try {
      await submitReview(
        userId,
        vocabId,
        quality,
        0, // No response time for conversation reviews
        'conversation',
        conversationIdRef.current || undefined
      )
      console.log('Recorded vocabulary review:', vocabId, quality)
    } catch (err) {
      console.error('Failed to record vocabulary review:', err)
    }
  }, [userId, conversationIdRef])

  return {
    vocabReviewItems: vocabReviewItemsRef,
    startConversation,
    endCurrentConversation,
    saveMessage,
    saveDetectedVocabulary,
    handleReviewedVocabulary,
  }
}
