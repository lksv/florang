import { useRef, useCallback, useState } from 'react'
import { type User } from 'firebase/auth'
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
import { updateConversationCredits } from '../services/creditService'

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
  user: User | null
  topic: string
  conversationIdRef: React.MutableRefObject<string | null>
  onVocabDetected?: () => void
}

export function useConversation({ userId, user, topic, conversationIdRef, onVocabDetected }: UseConversationOptions) {
  const savedMessageIdsRef = useRef<Set<string>>(new Set())
  const vocabReviewItemsRef = useRef<VocabularyItem[]>([])

  // Credit tracking state
  // Note: currentCredits is reserved for future real-time credit display
  const [currentCredits] = useState(0)
  const [currentTokens, setCurrentTokens] = useState(0)

  // Track audio duration per message for credit calculation
  const audioDurationPerMessageRef = useRef<Map<string, number>>(new Map())

  // Track pending usage data before we have both audio duration and token usage
  const pendingUsageRef = useRef<{
    totalTokens: number
    inputTokens: number
    outputTokens: number
    inputAudioTokens: number
    outputAudioTokens: number
    cachedTokens: number
    functionCallCount: number
    lastItemId?: string
  } | null>(null)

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

  // Handle audio duration from transcription event
  const handleAudioDuration = useCallback((seconds: number, itemId: string) => {
    audioDurationPerMessageRef.current.set(itemId, seconds)

    // If we have pending usage data, now we can update credits
    if (pendingUsageRef.current) {
      const usage = pendingUsageRef.current
      const audioDuration = seconds

      // Update Firestore via backend API
      if (conversationIdRef.current && user) {
        user.getIdToken().then(token => {
          updateConversationCredits(conversationIdRef.current!, token, {
            total_tokens: usage.totalTokens,
            input_tokens: usage.inputTokens,
            output_tokens: usage.outputTokens,
            input_audio_tokens: usage.inputAudioTokens,
            output_audio_tokens: usage.outputAudioTokens,
            cached_tokens: usage.cachedTokens,
            audio_duration_seconds: audioDuration,
            function_call_count: usage.functionCallCount,
            message_id: usage.lastItemId,
          }).then(result => {
            console.log('Credits updated:', result.formatted_credits)
          }).catch(err => {
            console.error('Failed to update credits:', err)
          })
        }).catch(err => {
          console.error('Failed to get auth token:', err)
        })
      }

      pendingUsageRef.current = null
    }
  }, [user, conversationIdRef])

  // Handle credits used from response.done event
  const handleCreditsUsed = useCallback((usage: {
    totalTokens: number
    inputTokens: number
    outputTokens: number
    inputAudioTokens: number
    outputAudioTokens: number
    cachedTokens: number
  }, itemId?: string) => {
    // Update local state
    setCurrentTokens(usage.totalTokens)

    // Store pending usage with the item ID for message-level credit tracking
    pendingUsageRef.current = {
      totalTokens: usage.totalTokens,
      inputTokens: usage.inputTokens,
      outputTokens: usage.outputTokens,
      inputAudioTokens: usage.inputAudioTokens,
      outputAudioTokens: usage.outputAudioTokens,
      cachedTokens: usage.cachedTokens,
      functionCallCount: 0, // Will be tracked separately in useServerEvents
      lastItemId: itemId,
    }

    // If this was a system-only response (no user audio), update immediately
    if (usage.inputAudioTokens === 0 && user && conversationIdRef.current) {
      user.getIdToken().then(token => {
        updateConversationCredits(conversationIdRef.current!, token, {
          total_tokens: usage.totalTokens,
          input_tokens: usage.inputTokens,
          output_tokens: usage.outputTokens,
          input_audio_tokens: usage.inputAudioTokens,
          output_audio_tokens: usage.outputAudioTokens,
          cached_tokens: usage.cachedTokens,
          audio_duration_seconds: 0,
          function_call_count: 0,
          message_id: itemId,
        }).then(result => {
          console.log('Credits updated:', result.formatted_credits)
        }).catch(err => {
          console.error('Failed to update credits:', err)
        })
      }).catch(err => {
        console.error('Failed to get auth token:', err)
      })

      pendingUsageRef.current = null
    }
  }, [user, conversationIdRef])

  return {
    vocabReviewItems: vocabReviewItemsRef,
    startConversation,
    endCurrentConversation,
    saveMessage,
    saveDetectedVocabulary,
    handleReviewedVocabulary,
    // Credit tracking
    currentCredits,
    currentTokens,
    handleCreditsUsed,
    handleAudioDuration,
  }
}
