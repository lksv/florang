import { useState, useRef, useCallback, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import {
  createConversation,
  addMessage,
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
  const [_detectedVocabCount, setDetectedVocabCount] = useState(0)

  const peerConnectionRef = useRef<RTCPeerConnection | null>(null)
  const dataChannelRef = useRef<RTCDataChannel | null>(null)
  const audioElementRef = useRef<HTMLAudioElement | null>(null)
  const messagesEndRef = useRef<HTMLDivElement>(null)
  const itemOrderRef = useRef<Map<string, number>>(new Map())
  const orderCounterRef = useRef(0)
  const conversationIdRef = useRef<string | null>(null)
  const savedMessageIdsRef = useRef<Set<string>>(new Set())
  const vocabReviewItemsRef = useRef<VocabularyItem[]>([])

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
        'response.function_call_arguments.done', 'response.function_call_arguments.delta',
        'response.done', 'conversation.item.input_audio_transcription.completed',
        'response.audio_transcript.done'
      ]
      if (importantEvents.includes(data.type) || data.type?.includes('function')) {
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
            const order = itemOrderRef.current.get(itemId) || orderCounterRef.current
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
          }
          break

        case 'response.audio_transcript.delta':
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
            turn_detection: session_config.turn_detection || {
              type: 'server_vad',
              threshold: 0.5,
              prefix_padding_ms: 300,
              silence_duration_ms: 500
            },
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
        <div className="topic-selector">
          <label htmlFor="topic">Choose a topic:</label>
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

        <div className="controls">
          {!isConnected ? (
            <button onClick={connect} disabled={isConnecting} className="connect-btn">
              {isConnecting ? 'Connecting...' : 'Start Conversation'}
            </button>
          ) : (
            <button onClick={disconnect} className="disconnect-btn">
              End Conversation
            </button>
          )}
        </div>

        {error && <div className="error">{error}</div>}

        <div className={`status ${isConnected ? 'connected' : 'disconnected'}`}>
          {isConnected ? 'Connected - Start speaking!' : 'Not connected'}
        </div>

        <div className="conversation">
          {messages.map((msg) => (
            <div key={msg.id} className={`message ${msg.role}`}>
              <div className="message-header">
                {msg.role === 'user' ? 'You' : 'Tutor'}
              </div>
              <div className="message-text">{msg.text}</div>
            </div>
          ))}

          {currentUserText && (
            <div className="message user partial">
              <div className="message-header">You (speaking...)</div>
              <div className="message-text">{currentUserText}</div>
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

        {isConnected && (
          <div className="instructions">
            <p><strong>Tip:</strong> Speak clearly and wait for the tutor to respond.</p>
          </div>
        )}
      </main>
    </div>
  )
}
