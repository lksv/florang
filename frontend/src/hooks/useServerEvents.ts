import { useRef, useCallback, useState, useEffect } from 'react'
import {
  addToolCall,
  updateMessage,
} from '../services/conversationService'
import {
  createVocabularyItem,
  checkDuplicateTerm,
  submitReview,
} from '../services/vocabularyService'
import {
  parseVocabularyFromTranscript,
  type DetectedVocab,
} from '../utils/vocabularyParser'
import type { Message } from './useConversation'

export interface UseServerEventsOptions {
  userId: string | undefined
  topic: string
  conversationIdRef: React.MutableRefObject<string | null>
  itemOrderRef: React.MutableRefObject<Map<string, number>>
  orderCounterRef: React.MutableRefObject<number>
  dataChannelRef: React.MutableRefObject<RTCDataChannel | null>
  onMessage: (msg: Message) => void
  onPartialUser: (text: string) => void
  onPartialAssistant: (text: string) => void
  onError: (error: string) => void
  saveMessage: (msg: Message) => Promise<void>
  saveDetectedVocabulary: (vocab: DetectedVocab) => Promise<void>
  handleReviewedVocabulary: (vocabId: string, quality: number) => Promise<void>
  setResponseActive: (active: boolean) => void
  onVocabDetected?: () => void
  // Credit tracking callbacks
  onCreditsUsed?: (usage: {
    totalTokens: number
    inputTokens: number
    outputTokens: number
    inputAudioTokens: number
    outputAudioTokens: number
    cachedTokens: number
  }, itemId?: string) => void
  onAudioDuration?: (seconds: number, itemId: string) => void
  onSessionReady?: () => void
  // Audio capture callbacks
  onAssistantAudioStart?: (messageId: string) => void
  onAssistantAudioEnd?: () => void
  onResponseDone?: () => void
}

export function useServerEvents(options: UseServerEventsOptions) {
  const {
    userId,
    topic,
    conversationIdRef,
    itemOrderRef,
    orderCounterRef,
    dataChannelRef,
    onMessage,
    onPartialUser,
    onPartialAssistant,
    onError,
    saveMessage,
    saveDetectedVocabulary,
    handleReviewedVocabulary,
    setResponseActive,
    onVocabDetected,
    onCreditsUsed,
    onAudioDuration,
    onSessionReady,
    onAssistantAudioStart,
    onAssistantAudioEnd,
    onResponseDone,
  } = options

  const [pendingToolCallCount, setPendingToolCallCount] = useState(0)

  const pendingMessagesQueueRef = useRef<string[]>([]) // Queue of message IDs waiting for tool calls
  const pendingTranscriptsRef = useRef<Map<string, {
    timeout: number,
    itemId: string
  }>>(new Map())
  // Queue of tool calls that arrived before transcription (reverse order handling)
  const pendingToolCallsRef = useRef<Array<{
    args: {
      understood_text: string
      confidence: 'high' | 'medium' | 'low'
      pronunciation_notes?: string
    }
  }>>([])
  const lastAssistantItemIdRef = useRef<string | null>(null)  // Track last assistant message for credits
  const responseAudioCaptureIdRef = useRef<string | null>(null)  // Track first message ID of response for audio capture
  const isCapturingAudioRef = useRef<boolean>(false)  // Track if we're currently capturing audio
  // Track pending message saves to avoid race conditions with updateMessage
  const pendingSavesRef = useRef<Map<string, Promise<void>>>(new Map())

  // Helper to wait for pending save to complete before updating
  const waitForPendingSave = async (messageId: string): Promise<void> => {
    const pendingSave = pendingSavesRef.current.get(messageId)
    if (pendingSave) {
      await pendingSave
      pendingSavesRef.current.delete(messageId)
    }
  }

  // Handle function calls from the AI
  const handleFunctionCall = useCallback(async (
    callId: string,
    functionName: string,
    args: Record<string, unknown>
  ) => {
    console.log('Function call:', functionName, args)
    let output = { success: true }

    try {
      if (functionName === 'report_vocabulary') {
        if (!userId || !conversationIdRef.current) {
          output = { success: false, error: 'Not authenticated' } as typeof output
        } else {
          const term = args.term as string
          const isDuplicate = await checkDuplicateTerm(userId, term)

          if (isDuplicate) {
            console.log('Vocabulary already exists:', term)
            output = { success: true, message: 'Already saved' } as typeof output
          } else {
            await createVocabularyItem(userId, {
              term,
              definition: args.definition as string,
              exampleSentence: args.example as string,
              sourceConversationId: conversationIdRef.current,
              sourceTopic: topic,
              sourceContext: args.context as string,
              detectedReason: args.reason as 'mispronounced' | 'unknown_word' | 'grammar_error' | 'vocabulary_gap',
              importance: args.importance as 'high' | 'medium' | 'low',
              frequency: args.frequency as number,
              topicRelevance: [topic],
            })
            if (onVocabDetected) {
              onVocabDetected()
            }
            console.log('Saved vocabulary via function call:', term)
            output = { success: true, message: 'Vocabulary saved' } as typeof output
          }
        }
      } else if (functionName === 'report_vocabulary_review') {
        if (!userId) {
          output = { success: false, error: 'Not authenticated' } as typeof output
        } else {
          const vocabId = args.vocabId as string
          const quality = args.quality as number

          try {
            await submitReview(
              userId,
              vocabId,
              quality,
              0,
              'conversation',
              conversationIdRef.current || undefined
            )
            console.log('Recorded vocabulary review via function call:', vocabId, quality)
            output = { success: true, message: 'Review recorded' } as typeof output
          } catch (err) {
            console.warn('Vocabulary review failed (ID not found):', vocabId, err)
            output = { success: false, error: 'Vocabulary item not found - please only review items from the vocabulary list above' } as typeof output
          }
        }
      } else if (functionName === 'transcribe_user_speech') {
        // Get the first pending message (FIFO)
        const messageId = pendingMessagesQueueRef.current.shift()

        console.log('Tool call received. Queue:', pendingMessagesQueueRef.current, 'Selected:', messageId)

        if (!messageId) {
          // Tool call arrived BEFORE transcription - store for later
          console.log('transcribe_user_speech: No pending message yet, storing tool call for later')

          // Convert pronunciation_notes to string if it's an object
          let pronunciationNotes: string | undefined
          if (args.pronunciation_notes) {
            if (typeof args.pronunciation_notes === 'string') {
              pronunciationNotes = args.pronunciation_notes
            } else {
              // AI sent an object instead of string - convert it
              pronunciationNotes = JSON.stringify(args.pronunciation_notes)
            }
          }

          pendingToolCallsRef.current.push({
            args: {
              understood_text: args.understood_text as string,
              confidence: args.confidence as 'high' | 'medium' | 'low',
              pronunciation_notes: pronunciationNotes
            }
          })
          setPendingToolCallCount(pendingToolCallsRef.current.length)
          output = { success: true, message: 'Stored for later application' } as typeof output
        } else {
          // Clear timeout
          const pending = pendingTranscriptsRef.current.get(messageId)
          if (pending) {
            clearTimeout(pending.timeout)
            pendingTranscriptsRef.current.delete(messageId)
          }

          // Convert pronunciation_notes to string if it's an object
          let pronunciationNotes: string | undefined
          if (args.pronunciation_notes) {
            if (typeof args.pronunciation_notes === 'string') {
              pronunciationNotes = args.pronunciation_notes
            } else {
              // AI sent an object instead of string - convert it
              pronunciationNotes = JSON.stringify(args.pronunciation_notes)
            }
          }

          // Update message with transcript
          const updatedMessage: Message = {
            id: messageId,
            role: 'user',
            text: args.understood_text as string,
            modelTranscript: args.understood_text as string,
            confidence: args.confidence as 'high' | 'medium' | 'low',
            pronunciationNotes,
            timestamp: new Date(),
            order: itemOrderRef.current.get(messageId) || 0,
          }
          onMessage(updatedMessage)

          // Update in Firestore - wait for pending save to complete first
          if (conversationIdRef.current) {
            try {
              // Wait for initial save to complete before updating
              await waitForPendingSave(messageId)

              const updates: {
                modelTranscript: string
                confidence: string
                pronunciationNotes?: string
              } = {
                modelTranscript: args.understood_text as string,
                confidence: args.confidence as string,
              }
              if (pronunciationNotes) {
                updates.pronunciationNotes = pronunciationNotes
              }
              await updateMessage(conversationIdRef.current, messageId, updates)
              console.log('Updated message with model transcript:', messageId)
            } catch (err) {
              console.error('Failed to update message with model transcript:', err)
            }
          }

          output = { success: true, message: 'Transcript recorded' } as typeof output
        }
      } else {
        console.warn('Unknown function:', functionName)
        output = { success: false, error: 'Unknown function' } as typeof output
      }
    } catch (err) {
      console.error('Function call error:', err)
      output = { success: false, error: String(err) } as typeof output
    }

    // Save tool call to Firestore
    if (conversationIdRef.current) {
      orderCounterRef.current += 1
      try {
        await addToolCall(conversationIdRef.current, {
          callId,
          functionName,
          arguments: args,
          output,
          order: orderCounterRef.current,
        })
        console.log('Saved tool call:', functionName)
      } catch (err) {
        console.error('Failed to save tool call:', err)
      }
    }

    // Send function call output back to the model
    const dc = dataChannelRef.current
    if (dc && dc.readyState === 'open') {
      dc.send(JSON.stringify({
        type: 'conversation.item.create',
        item: {
          type: 'function_call_output',
          call_id: callId,
          output: JSON.stringify(output)
        }
      }))
      // Trigger a response after function output
      dc.send(JSON.stringify({ type: 'response.create' }))
    }
  }, [userId, topic, conversationIdRef, itemOrderRef, orderCounterRef, dataChannelRef, onMessage, onVocabDetected])

  const handleServerEvent = useCallback((event: MessageEvent) => {
    try {
      const data = JSON.parse(event.data)
      // Only log important events to reduce noise
      const importantEvents = [
        'session.created', 'session.updated', 'error',
        'response.function_call_arguments.done',
        'response.done', 'conversation.item.input_audio_transcription.completed',
        'response.audio_transcript.done'
      ]
      // Log important events, but exclude delta events
      if (importantEvents.includes(data.type) ||
          (data.type?.includes('function') && !data.type?.includes('delta'))) {
        console.log('📡 Server event:', data.type, data)
      }

      switch (data.type) {
        case 'session.created':
          console.log('Session created successfully')
          break

        case 'session.updated':
          console.log('Session updated')
          onSessionReady?.()
          break

        case 'conversation.item.created':
          if (data.item?.id) {
            if (!itemOrderRef.current.has(data.item.id)) {
              orderCounterRef.current += 1
              itemOrderRef.current.set(data.item.id, orderCounterRef.current)
            }
          }
          break

        case 'conversation.item.input_audio_transcription.delta':
          onPartialUser(data.delta || '')
          break

        case 'conversation.item.input_audio_transcription.completed':
          if (data.transcript) {
            const itemId = data.item_id || Date.now().toString()
            // Capture audio duration for credit tracking
            if (data.usage?.type === 'duration' && onAudioDuration) {
              onAudioDuration(data.usage.seconds, itemId)
            }
            // Use the order from conversation.item.created, or generate new one
            const order = itemOrderRef.current.get(itemId) || (orderCounterRef.current += 1)

            const userMessage: Message = {
              id: itemId,
              role: 'user',
              text: data.transcript,
              timestamp: new Date(),
              order
            }

            onMessage(userMessage)
            onPartialUser('')

            // Save message and track the promise to avoid race conditions
            const savePromise = saveMessage(userMessage)
            pendingSavesRef.current.set(itemId, savePromise)

            // Check if there's a pending tool call that arrived before this transcription
            const pendingToolCall = pendingToolCallsRef.current.shift()
            if (pendingToolCall) {
              setPendingToolCallCount(pendingToolCallsRef.current.length)
              console.log('Applying pending tool call to message:', itemId, pendingToolCall.args)

              // Update message in state with model transcript
              const updatedMessage: Message = {
                ...userMessage,
                modelTranscript: pendingToolCall.args.understood_text,
                confidence: pendingToolCall.args.confidence,
                pronunciationNotes: pendingToolCall.args.pronunciation_notes
              }
              onMessage(updatedMessage)

              // Update in Firestore - wait for save to complete first
              if (conversationIdRef.current) {
                const convId = conversationIdRef.current
                const updates: {
                  modelTranscript: string
                  confidence: string
                  pronunciationNotes?: string
                } = {
                  modelTranscript: pendingToolCall.args.understood_text,
                  confidence: pendingToolCall.args.confidence,
                }
                if (pendingToolCall.args.pronunciation_notes) {
                  updates.pronunciationNotes = pendingToolCall.args.pronunciation_notes
                }
                // Chain update after save completes
                savePromise
                  .then(() => updateMessage(convId, itemId, updates))
                  .then(() => {
                    console.log('Updated message with pending tool call:', itemId)
                    pendingSavesRef.current.delete(itemId)
                  })
                  .catch(err => console.error('Failed to update message with pending tool call:', err))
              }
            } else {
              // No pending tool call - add to queue and wait for it
              pendingMessagesQueueRef.current.push(itemId)
              console.log('Added message to queue:', itemId, 'Queue:', pendingMessagesQueueRef.current)

              // Set timeout to log warning if tool not called within 30s
              const timeout = setTimeout(() => {
                console.warn('transcribe_user_speech not called for message:', itemId)
                pendingTranscriptsRef.current.delete(itemId)
                // Remove from queue
                const idx = pendingMessagesQueueRef.current.indexOf(itemId)
                if (idx >= 0) pendingMessagesQueueRef.current.splice(idx, 1)
              }, 30000)

              pendingTranscriptsRef.current.set(itemId, { timeout, itemId })
            }
          }
          break

        case 'response.audio_transcript.delta':
          setResponseActive(true) // Mark response as active
          onPartialAssistant(data.delta || '')

          // Start audio capture on first transcript delta of the response
          // Use transcript delta (not audio delta) because item_id matches message IDs
          if (data.item_id && !isCapturingAudioRef.current) {
            isCapturingAudioRef.current = true
            responseAudioCaptureIdRef.current = data.item_id
            onAssistantAudioStart?.(data.item_id)
          }
          break

        case 'response.audio_transcript.done':
          if (data.transcript) {
            // Parse vocabulary markers from transcript
            const { cleanText, vocabItems, reviewedItems } = parseVocabularyFromTranscript(data.transcript)

            // Save detected vocabulary items
            for (const vocab of vocabItems) {
              saveDetectedVocabulary(vocab)
            }

            // Handle reviewed vocabulary
            for (const reviewed of reviewedItems) {
              handleReviewedVocabulary(reviewed.vocabId, reviewed.quality)
            }

            const itemId = data.item_id || Date.now().toString()
            const order = itemOrderRef.current.get(itemId) || orderCounterRef.current
            // Store raw transcript if it contains vocabulary markers for debugging
            const hasVocabMarkers = data.transcript.includes('[VOCAB_DETECTED]') ||
                                    data.transcript.includes('[VOCAB_REVIEWED]')
            const assistantMessage: Message = {
              id: itemId,
              role: 'assistant',
              text: cleanText, // Use clean text without markers
              rawText: hasVocabMarkers ? data.transcript : undefined,
              timestamp: new Date(),
              order
            }
            onMessage(assistantMessage)
            onPartialAssistant('')
            saveMessage(assistantMessage)

            // Track this message ID for credit association when response.done fires
            lastAssistantItemIdRef.current = itemId
            // Note: Audio capture continues until response.done to capture full multi-sentence responses
          }
          break

        case 'response.done':
          setResponseActive(false) // Mark response complete

          // Calculate delay based on audio tokens - audio plays asynchronously
          // after data is received. ~20 audio tokens ≈ 1 second of audio.
          if (isCapturingAudioRef.current) {
            const audioTokens = data.response?.usage?.output_token_details?.audio_tokens || 0
            // Calculate audio duration in ms: (tokens / 20) * 1000 + 1500ms buffer
            const audioDurationMs = Math.max(2000, (audioTokens / 20) * 1000 + 1500)
            console.log(`Audio tokens: ${audioTokens}, waiting ${audioDurationMs}ms for audio to finish`)

            isCapturingAudioRef.current = false
            responseAudioCaptureIdRef.current = null
            setTimeout(() => {
              onAssistantAudioEnd?.()
            }, audioDurationMs)
          }

          if (data.response?.status === 'failed') {
            console.error('Response failed:', data.response?.status_details)
            onError(`Response failed: ${JSON.stringify(data.response?.status_details)}`)
          } else if (data.response?.usage && onCreditsUsed) {
            // Get the last item ID from the response output, or use the tracked one
            const output = data.response.output || []
            const lastItem = output[output.length - 1]
            const itemId = lastItem?.item_id || lastAssistantItemIdRef.current || undefined

            // Notify parent of credits consumed this turn
            onCreditsUsed({
              totalTokens: data.response.usage.total_tokens || 0,
              inputTokens: data.response.usage.input_tokens || 0,
              outputTokens: data.response.usage.output_tokens || 0,
              inputAudioTokens: data.response.usage.input_token_details?.audio_tokens || 0,
              outputAudioTokens: data.response.usage.output_token_details?.audio_tokens || 0,
              cachedTokens: data.response.usage.input_token_details?.cached_tokens || 0,
            }, itemId)
          }
          // Notify for clarification instruction restoration
          onResponseDone?.()
          break

        case 'conversation.item.input_audio_transcription.failed':
          console.error('Transcription failed:', data.error)
          onError(`Transcription failed: ${data.error?.message || 'Unknown error'}`)
          break

        case 'error':
          console.error('Server error:', data.error)
          onError(data.error?.message || 'Unknown error occurred')
          break

        case 'response.function_call_arguments.done':
          // Handle function call from the AI
          if (data.name && data.call_id) {
            try {
              const args = JSON.parse(data.arguments || '{}')
              handleFunctionCall(data.call_id, data.name, args)
            } catch (parseErr) {
              console.error('Failed to parse function arguments:', parseErr)
            }
          }
          break

        default:
          if (data.type?.includes('error') || data.type?.includes('failed')) {
            console.error('Error event:', data)
          }
      }
    } catch (e) {
      console.error('Failed to parse server event:', e)
    }
  }, [saveMessage, saveDetectedVocabulary, handleReviewedVocabulary, handleFunctionCall, setResponseActive, onMessage, onPartialUser, onPartialAssistant, onError, orderCounterRef, itemOrderRef, conversationIdRef, onCreditsUsed, onAudioDuration, onSessionReady, onAssistantAudioStart, onAssistantAudioEnd, onResponseDone])

  const clearPendingQueues = useCallback(() => {
    // Clear pending transcript timeouts, queues, pending tool calls, and pending saves
    pendingTranscriptsRef.current.forEach(({ timeout }) => {
      clearTimeout(timeout)
    })
    pendingTranscriptsRef.current.clear()
    pendingMessagesQueueRef.current = []
    pendingToolCallsRef.current = []
    pendingSavesRef.current.clear()
    setPendingToolCallCount(0)
    // Reset audio capture state
    isCapturingAudioRef.current = false
    responseAudioCaptureIdRef.current = null
  }, [])

  // Cleanup on unmount to prevent memory leaks
  useEffect(() => {
    const pendingTranscripts = pendingTranscriptsRef.current
    return () => {
      // Clear all pending timeouts when component unmounts
      pendingTranscripts.forEach(({ timeout }) => {
        clearTimeout(timeout)
      })
    }
  }, [])

  return {
    handleServerEvent,
    clearPendingQueues,
    pendingToolCallCount,
  }
}
