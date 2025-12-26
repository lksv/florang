import { useState, useRef, useCallback, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import {
  createConversation,
  addMessage,
  updateMessage,
  endConversation,
  addToolCall,
} from '../services/conversationService'
import {
  createVocabularyItem,
  getVocabularyForTopic,
  checkDuplicateTerm,
  submitReview,
  getVocabularyStats,
  type VocabularyItem,
  type VocabularyStats,
} from '../services/vocabularyService'
import {
  parseVocabularyFromTranscript,
  type DetectedVocab,
} from '../utils/vocabularyParser'
import './TutorPage.css'

interface Message {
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

interface Topic {
  id: string
  name: string
  description: string
}

const API_URL = import.meta.env.VITE_API_URL || ''

export default function TutorPage() {
  const { user, logout } = useAuth()
  const [isConnected, setIsConnected] = useState(false)
  const [isConnecting, setIsConnecting] = useState(false)
  const [messages, setMessages] = useState<Message[]>([])
  const [currentUserText, setCurrentUserText] = useState('')
  const [currentAssistantText, setCurrentAssistantText] = useState('')
  const [selectedTopic, setSelectedTopic] = useState('greeting')
  const [error, setError] = useState<string | null>(null)
  const [topics, setTopics] = useState<Topic[]>([])
  const [vocabStats, setVocabStats] = useState<VocabularyStats | null>(null)
  const [, setDetectedVocabCount] = useState(0)
  const [pendingToolCallCount, setPendingToolCallCount] = useState(0)
  const [inputMode, setInputMode] = useState<'vad' | 'ptt'>('ptt') // Default to push-to-talk
  const [isPttPressed, setIsPttPressed] = useState(false)

  const peerConnectionRef = useRef<RTCPeerConnection | null>(null)
  const dataChannelRef = useRef<RTCDataChannel | null>(null)
  const audioElementRef = useRef<HTMLAudioElement | null>(null)
  const messagesEndRef = useRef<HTMLDivElement>(null)
  const itemOrderRef = useRef<Map<string, number>>(new Map())
  const orderCounterRef = useRef(0)
  const conversationIdRef = useRef<string | null>(null)
  const savedMessageIdsRef = useRef<Set<string>>(new Set())
  const vocabReviewItemsRef = useRef<VocabularyItem[]>([])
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
  const isResponseActiveRef = useRef(false) // Track if AI is currently responding

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, currentUserText, currentAssistantText])

  useEffect(() => {
    const loadTopics = async () => {
      try {
        const token = await user?.getIdToken()
        if (!token) return

        const response = await fetch(`${API_URL}/api/topics`, {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        })
        const data = await response.json()
        setTopics(data.topics)
      } catch (err) {
        console.error('Failed to fetch topics:', err)
      }
    }

    if (user) {
      loadTopics()
    }
  }, [user])

  // Load vocabulary stats
  useEffect(() => {
    if (user?.uid) {
      getVocabularyStats(user.uid)
        .then(setVocabStats)
        .catch(err => console.error('Failed to load vocab stats:', err))
    }
  }, [user?.uid])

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
  }, [])

  // Save detected vocabulary item
  const saveDetectedVocabulary = useCallback(async (vocab: DetectedVocab) => {
    if (!user?.uid || !conversationIdRef.current) return

    try {
      // Check for duplicates
      const isDuplicate = await checkDuplicateTerm(user.uid, vocab.term)
      if (isDuplicate) {
        console.log('Vocabulary already exists:', vocab.term)
        return
      }

      await createVocabularyItem(user.uid, {
        term: vocab.term,
        definition: vocab.definition,
        exampleSentence: vocab.example,
        sourceConversationId: conversationIdRef.current,
        sourceTopic: selectedTopic,
        sourceContext: vocab.context,
        detectedReason: vocab.reason,
        importance: vocab.importance,
        frequency: vocab.frequency,
        topicRelevance: vocab.topics.length > 0 ? vocab.topics : [selectedTopic],
      })

      setDetectedVocabCount(prev => prev + 1)
      console.log('Saved vocabulary:', vocab.term)
    } catch (err) {
      console.error('Failed to save vocabulary:', err)
    }
  }, [user?.uid, selectedTopic])

  // Handle reviewed vocabulary from AI
  const handleReviewedVocabulary = useCallback(async (vocabId: string, quality: number) => {
    if (!user?.uid) return

    try {
      await submitReview(
        user.uid,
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
  }, [user?.uid])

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
        if (!user?.uid || !conversationIdRef.current) {
          output = { success: false, error: 'Not authenticated' } as typeof output
        } else {
          const term = args.term as string
          const isDuplicate = await checkDuplicateTerm(user.uid, term)

          if (isDuplicate) {
            console.log('Vocabulary already exists:', term)
            output = { success: true, message: 'Already saved' } as typeof output
          } else {
            await createVocabularyItem(user.uid, {
              term,
              definition: args.definition as string,
              exampleSentence: args.example as string,
              sourceConversationId: conversationIdRef.current,
              sourceTopic: selectedTopic,
              sourceContext: args.context as string,
              detectedReason: args.reason as 'mispronounced' | 'unknown_word' | 'grammar_error' | 'vocabulary_gap',
              importance: args.importance as 'high' | 'medium' | 'low',
              frequency: args.frequency as number,
              topicRelevance: [selectedTopic],
            })
            setDetectedVocabCount(prev => prev + 1)
            console.log('Saved vocabulary via function call:', term)
            output = { success: true, message: 'Vocabulary saved' } as typeof output
          }
        }
      } else if (functionName === 'report_vocabulary_review') {
        if (!user?.uid) {
          output = { success: false, error: 'Not authenticated' } as typeof output
        } else {
          const vocabId = args.vocabId as string
          const quality = args.quality as number

          try {
            await submitReview(
              user.uid,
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

          // Update message in state
          setMessages(prev => prev.map(msg =>
            msg.id === messageId
              ? {
                  ...msg,
                  modelTranscript: args.understood_text as string,
                  confidence: args.confidence as 'high' | 'medium' | 'low',
                  pronunciationNotes
                }
              : msg
          ))

          // Update in Firestore (with retry logic for race conditions)
          if (conversationIdRef.current) {
            try {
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
  }, [user?.uid, selectedTopic])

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
          break

        case 'conversation.item.created':
          if (data.item?.id) {
            orderCounterRef.current += 1
            itemOrderRef.current.set(data.item.id, orderCounterRef.current)
          }
          break

        case 'conversation.item.input_audio_transcription.delta':
          setCurrentUserText(prev => prev + (data.delta || ''))
          break

        case 'conversation.item.input_audio_transcription.completed':
          if (data.transcript) {
            const itemId = data.item_id || Date.now().toString()
            // Use the order from conversation.item.created, or generate new one
            const order = itemOrderRef.current.get(itemId) || (orderCounterRef.current += 1)

            const userMessage: Message = {
              id: itemId,
              role: 'user',
              text: data.transcript,
              timestamp: new Date(),
              order
            }

            setMessages(prev => {
              const existingIndex = prev.findIndex(m => m.id === itemId)
              if (existingIndex >= 0) {
                const updated = [...prev]
                updated[existingIndex] = userMessage
                return updated.sort((a, b) => a.order - b.order)
              }
              return [...prev, userMessage].sort((a, b) => a.order - b.order)
            })
            setCurrentUserText('')
            saveMessage(userMessage)

            // Check if there's a pending tool call that arrived before this transcription
            const pendingToolCall = pendingToolCallsRef.current.shift()
            if (pendingToolCall) {
              setPendingToolCallCount(pendingToolCallsRef.current.length)
              console.log('Applying pending tool call to message:', itemId, pendingToolCall.args)

              // Update message in state with model transcript
              setMessages(prev => prev.map(msg =>
                msg.id === itemId
                  ? {
                      ...msg,
                      modelTranscript: pendingToolCall.args.understood_text,
                      confidence: pendingToolCall.args.confidence,
                      pronunciationNotes: pendingToolCall.args.pronunciation_notes
                    }
                  : msg
              ))

              // Update in Firestore
              if (conversationIdRef.current) {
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
                updateMessage(conversationIdRef.current, itemId, updates)
                  .then(() => console.log('Updated message with pending tool call:', itemId))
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
          isResponseActiveRef.current = true // Mark response as active
          setCurrentAssistantText(prev => prev + (data.delta || ''))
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
            setMessages(prev => {
              const existingIndex = prev.findIndex(m => m.id === itemId)
              if (existingIndex >= 0) {
                const updated = [...prev]
                updated[existingIndex] = assistantMessage
                return updated.sort((a, b) => a.order - b.order)
              }
              return [...prev, assistantMessage].sort((a, b) => a.order - b.order)
            })
            setCurrentAssistantText('')
            saveMessage(assistantMessage)
          }
          break

        case 'response.done':
          isResponseActiveRef.current = false // Mark response as complete
          if (data.response?.status === 'failed') {
            console.error('Response failed:', data.response?.status_details)
            setError(`Response failed: ${JSON.stringify(data.response?.status_details)}`)
          }
          if (currentAssistantText) {
            orderCounterRef.current += 1
            const assistantMessage: Message = {
              id: Date.now().toString(),
              role: 'assistant',
              text: currentAssistantText,
              timestamp: new Date(),
              order: orderCounterRef.current
            }
            setMessages(prev => [...prev, assistantMessage].sort((a, b) => a.order - b.order))
            setCurrentAssistantText('')
          }
          break

        case 'conversation.item.input_audio_transcription.failed':
          console.error('Transcription failed:', data.error)
          setError(`Transcription failed: ${data.error?.message || 'Unknown error'}`)
          break

        case 'error':
          console.error('Server error:', data.error)
          setError(data.error?.message || 'Unknown error occurred')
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
  }, [currentAssistantText, saveMessage, saveDetectedVocabulary, handleReviewedVocabulary, handleFunctionCall])

  const connect = async () => {
    setIsConnecting(true)
    setError(null)
    setDetectedVocabCount(0)

    try {
      const idToken = await user?.getIdToken()
      if (!idToken) {
        throw new Error('Not authenticated')
      }

      // Fetch vocabulary to review for this topic
      let vocabularyReview: Array<{ id: string; term: string; reason: string }> = []
      if (user?.uid) {
        try {
          const reviewItems = await getVocabularyForTopic(user.uid, selectedTopic, 5)
          vocabularyReview = reviewItems.map(item => ({
            id: item.id,
            term: item.term,
            reason: item.detectedReason === 'mispronounced'
              ? 'pronunciation issue'
              : item.detectedReason === 'unknown_word'
              ? "didn't know this word"
              : item.detectedReason === 'grammar_error'
              ? 'grammar mistake'
              : 'vocabulary gap'
          }))
          vocabReviewItemsRef.current = reviewItems
          console.log('Vocabulary to review:', vocabularyReview)
        } catch (err) {
          console.error('Failed to fetch vocabulary for review:', err)
        }
      }

      const sessionResponse = await fetch(`${API_URL}/api/session/create`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${idToken}`
        },
        body: JSON.stringify({
          topic: selectedTopic,
          difficulty: 'beginner',
          vocabularyReview: vocabularyReview.length > 0 ? vocabularyReview : undefined
        })
      })

      if (!sessionResponse.ok) {
        const errorData = await sessionResponse.json()
        throw new Error(errorData.detail || 'Failed to create session')
      }

      const { ephemeral_key, session_config } = await sessionResponse.json()

      const pc = new RTCPeerConnection()
      peerConnectionRef.current = pc

      const audioEl = document.createElement('audio')
      audioEl.autoplay = true
      audioElementRef.current = audioEl

      pc.ontrack = (event) => {
        audioEl.srcObject = event.streams[0]
      }

      const mediaStream = await navigator.mediaDevices.getUserMedia({ audio: true })
      mediaStream.getTracks().forEach(track => {
        pc.addTrack(track, mediaStream)
      })

      const dc = pc.createDataChannel('oai-events')
      dataChannelRef.current = dc

      dc.onopen = () => {
        const sessionUpdate = {
          type: 'session.update',
          session: {
            modalities: ['text', 'audio'],
            instructions: session_config.instructions,
            voice: session_config.voice || 'shimmer',
            input_audio_transcription: session_config.input_audio_transcription || {
              model: 'whisper-1'
            },
            turn_detection: inputMode === 'vad'
              ? session_config.turn_detection
              : null,  // PTT mode: disable server VAD
            tools: session_config.tools || [],
            tool_choice: session_config.tool_choice || 'auto'
          }
        }
        console.log('🔧 Sending session.update with tools:', sessionUpdate.session.tools?.length || 0, 'tools')
        console.log('🔧 Tool names:', sessionUpdate.session.tools?.map((t: { name: string }) => t.name))
        dc.send(JSON.stringify(sessionUpdate))

        setTimeout(() => {
          dc.send(JSON.stringify({
            type: 'conversation.item.create',
            item: {
              type: 'message',
              role: 'user',
              content: [{
                type: 'input_text',
                text: 'Hello! Please greet me and introduce yourself as my English tutor.'
              }]
            }
          }))
          setTimeout(() => {
            dc.send(JSON.stringify({ type: 'response.create' }))
          }, 100)
        }, 500)
      }

      dc.onmessage = handleServerEvent
      dc.onerror = () => setError('Connection error occurred')
      dc.onclose = () => setIsConnected(false)

      const offer = await pc.createOffer()
      await pc.setLocalDescription(offer)

      if (!session_config.model) {
        throw new Error('Model not configured in session')
      }

      const sdpResponse = await fetch(`https://api.openai.com/v1/realtime?model=${session_config.model}`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${ephemeral_key}`,
          'Content-Type': 'application/sdp'
        },
        body: offer.sdp
      })

      if (!sdpResponse.ok) {
        throw new Error('Failed to connect to OpenAI Realtime API')
      }

      const answerSdp = await sdpResponse.text()
      await pc.setRemoteDescription({ type: 'answer', sdp: answerSdp })

      // Create conversation in Firestore
      if (user?.uid) {
        try {
          const convId = await createConversation(
            user.uid,
            selectedTopic,
            'beginner',
            session_config.voice || 'shimmer'
          )
          conversationIdRef.current = convId
          savedMessageIdsRef.current.clear()
        } catch (err) {
          console.error('Failed to create conversation:', err)
        }
      }

      setIsConnected(true)
    } catch (err) {
      console.error('Connection error:', err)
      setError(err instanceof Error ? err.message : 'Failed to connect')
    } finally {
      setIsConnecting(false)
    }
  }

  const disconnect = async () => {
    // End conversation in Firestore
    if (conversationIdRef.current) {
      try {
        await endConversation(conversationIdRef.current, 'completed')
      } catch (err) {
        console.error('Failed to end conversation:', err)
      }
      conversationIdRef.current = null
      savedMessageIdsRef.current.clear()
    }

    // Clear pending transcript timeouts, queues, and pending tool calls
    pendingTranscriptsRef.current.forEach(({ timeout }) => {
      clearTimeout(timeout)
    })
    pendingTranscriptsRef.current.clear()
    pendingMessagesQueueRef.current = []
    pendingToolCallsRef.current = []
    setPendingToolCallCount(0)
    isResponseActiveRef.current = false // Reset response state

    // Refresh vocabulary stats
    if (user?.uid) {
      getVocabularyStats(user.uid)
        .then(setVocabStats)
        .catch(err => console.error('Failed to refresh vocab stats:', err))
    }

    vocabReviewItemsRef.current = []

    if (dataChannelRef.current) {
      dataChannelRef.current.close()
      dataChannelRef.current = null
    }
    if (peerConnectionRef.current) {
      peerConnectionRef.current.close()
      peerConnectionRef.current = null
    }
    if (audioElementRef.current) {
      audioElementRef.current.srcObject = null
      audioElementRef.current = null
    }
    itemOrderRef.current.clear()
    orderCounterRef.current = 0
    setIsConnected(false)
    setCurrentUserText('')
    setCurrentAssistantText('')
  }

  // PTT Handlers
  const handlePttMouseDown = useCallback(() => {
    if (!isConnected || !dataChannelRef.current) return

    const dc = dataChannelRef.current

    // Cancel any in-progress AI response (only if one is active)
    if (isResponseActiveRef.current) {
      dc.send(JSON.stringify({ type: 'response.cancel' }))
      dc.send(JSON.stringify({ type: 'output_audio_buffer.clear' }))
      isResponseActiveRef.current = false
    }

    // Clear input buffer before recording
    dc.send(JSON.stringify({ type: 'input_audio_buffer.clear' }))

    setIsPttPressed(true)
    console.log('PTT: Recording started')
  }, [isConnected])

  const handlePttMouseUp = useCallback(() => {
    if (!isConnected || !dataChannelRef.current) return

    const dc = dataChannelRef.current

    // Commit the audio buffer and trigger response
    dc.send(JSON.stringify({ type: 'input_audio_buffer.commit' }))
    dc.send(JSON.stringify({ type: 'response.create' }))

    setIsPttPressed(false)
    console.log('PTT: Recording stopped, sent to AI')
  }, [isConnected])

  // Keyboard support for PTT (Space bar)
  useEffect(() => {
    if (inputMode !== 'ptt' || !isConnected) return

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !e.repeat && !isPttPressed) {
        e.preventDefault()
        handlePttMouseDown()
      }
    }

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space' && isPttPressed) {
        e.preventDefault()
        handlePttMouseUp()
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    window.addEventListener('keyup', handleKeyUp)

    return () => {
      window.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('keyup', handleKeyUp)
    }
  }, [inputMode, isConnected, isPttPressed, handlePttMouseDown, handlePttMouseUp])

  return (
    <div className="tutor-page">
      <header className="header">
        <div className="header-left">
          <h1>Florang</h1>
          <p>Practice speaking English with AI</p>
        </div>
        <div className="header-right">
          <Link to="/practice" className="practice-link">
            Practice
            {vocabStats && vocabStats.dueNow > 0 && (
              <span className="due-badge">{vocabStats.dueNow}</span>
            )}
          </Link>
          <Link to="/history" className="history-link">History</Link>
          <Link to="/topics" className="topics-link">Topics</Link>
          <Link to="/settings" className="settings-link">Settings</Link>
          <span className="user-email">{user?.email}</span>
          <button onClick={logout} className="logout-btn">Logout</button>
        </div>
      </header>

      <main className="main">
        {error && <div className="error">{error}</div>}

        <div className="studio-grid">
          <section className="setup-panel">
            <div className="panel-card topic-card">
              <div className="panel-title">Topic</div>
              <div className="topic-selector">
                <label htmlFor="topic">Choose a topic</label>
                <select
                  id="topic"
                  value={selectedTopic}
                  onChange={(e) => setSelectedTopic(e.target.value)}
                  disabled={isConnected}
                >
                  {topics.map(topic => (
                    <option key={topic.id} value={topic.id}>
                      {topic.name} - {topic.description}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {!isConnected && (
              <div className="panel-card mode-card">
                <div className="panel-title">Input Mode</div>
                <div className="mode-primary">
                  <button
                    className={`mode-chip ${inputMode === 'ptt' ? 'active' : ''}`}
                    onClick={() => setInputMode('ptt')}
                    disabled={isConnecting}
                  >
                    🎤 Hold-to-talk
                  </button>
                  <span className="mode-tag">Default</span>
                </div>
                <button
                  className={`mode-link ${inputMode === 'vad' ? 'active' : ''}`}
                  onClick={() => setInputMode(inputMode === 'vad' ? 'ptt' : 'vad')}
                  disabled={isConnecting}
                >
                  {inputMode === 'vad' ? 'Disable voice detection' : 'Enable voice detection'}
                </button>
                <p className="mode-hint">
                  {inputMode === 'vad'
                    ? 'Hands-free mode works best in a quiet room.'
                    : 'Push-to-talk keeps audio clean. Hold Space to speak.'}
                </p>
              </div>
            )}

            <div className="panel-card session-card">
              <div className={`status-pill ${isConnected ? 'connected' : 'disconnected'}`}>
                {isConnected ? 'Live session' : 'Not connected'}
              </div>
              <p className="status-text">
                {isConnected
                  ? 'You are connected. Speak when you are ready.'
                  : 'Pick a topic and start a new session.'}
              </p>
              <div className="session-actions">
                {!isConnected ? (
                  <button onClick={connect} disabled={isConnecting} className="connect-btn">
                    {isConnecting ? 'Connecting...' : 'Start Conversation'}
                  </button>
                ) : (
                  <div className="session-live-note">Session running.</div>
                )}
              </div>
            </div>
          </section>

          <section className="chat-panel">
            <div className="conversation">
              {messages.map((msg) => (
                <div key={msg.id} className={`message ${msg.role}`}>
                  <div className="message-header">
                    {msg.role === 'user' ? 'You' : 'Tutor'}
                  </div>
                  {msg.role === 'user' && msg.modelTranscript ? (
                    <div className="transcripts-inline">
                      <div className="transcript-item">
                        <div className="transcript-label-inline">📝 Whisper:</div>
                        <div className="message-text">{msg.text}</div>
                      </div>
                      <div className="transcript-item">
                        <div className="transcript-label-inline">
                          🤖 AI ({msg.confidence || 'high'}):
                        </div>
                        <div className="message-text">{msg.modelTranscript}</div>
                        {msg.pronunciationNotes && (
                          <div className="pronunciation-note-inline">
                            💡 {typeof msg.pronunciationNotes === 'string'
                              ? msg.pronunciationNotes
                              : JSON.stringify(msg.pronunciationNotes)}
                          </div>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="message-text">{msg.text}</div>
                  )}
                </div>
              ))}

              {currentUserText && (
                <div className="message user partial">
                  <div className="message-header">You (speaking...)</div>
                  <div className="message-text">{currentUserText}</div>
                </div>
              )}

              {pendingToolCallCount > 0 && (
                <div className="message user pending-transcript">
                  <div className="message-header">AI heard you...</div>
                  <div className="message-text pending-text">
                    Waiting for speech recognition to complete...
                  </div>
                </div>
              )}

              {currentAssistantText && (
                <div className="message assistant partial">
                  <div className="message-header">Tutor (speaking...)</div>
                  <div className="message-text">{currentAssistantText}</div>
                </div>
              )}

              <div ref={messagesEndRef} />
            </div>

            <div className={`talk-dock ${isConnected ? 'connected' : 'disconnected'}`}>
              {isConnected ? (
                <>
                  {inputMode === 'ptt' ? (
                    <button
                      className={`ptt-button ${isPttPressed ? 'recording' : ''}`}
                      onMouseDown={handlePttMouseDown}
                      onMouseUp={handlePttMouseUp}
                      onMouseLeave={() => isPttPressed && handlePttMouseUp()}
                      onTouchStart={(e) => { e.preventDefault(); handlePttMouseDown(); }}
                      onTouchEnd={(e) => { e.preventDefault(); handlePttMouseUp(); }}
                    >
                      <div className="ptt-icon">
                        {isPttPressed ? '🔴' : '🎙️'}
                      </div>
                      <div className="ptt-text">
                        {isPttPressed ? 'Recording...' : 'Hold to Speak'}
                      </div>
                      <div className="ptt-hint">Hold Space</div>
                    </button>
                  ) : (
                    <div className="vad-orb">
                      <span className="vad-pulse" />
                      <div>
                        <div className="vad-title">Auto-detect on</div>
                        <div className="vad-subtitle">Speak naturally. We are listening.</div>
                      </div>
                    </div>
                  )}
                  <button onClick={disconnect} className="dock-end">
                    End
                  </button>
                </>
              ) : (
                <div className="dock-idle">
                  Select a topic and start a conversation to see the live transcript.
                </div>
              )}
            </div>
          </section>
        </div>

        {isConnected && (
          <div className="instructions">
            <p><strong>Tip:</strong> Speak clearly and wait for the tutor to respond.</p>
          </div>
        )}
      </main>
    </div>
  )
}
