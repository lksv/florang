import { useState, useRef, useCallback, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import {
  createConversation,
  addMessage,
  endConversation,
} from '../services/conversationService'
import './TutorPage.css'

interface Message {
  id: string
  role: 'user' | 'assistant'
  text: string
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

  const peerConnectionRef = useRef<RTCPeerConnection | null>(null)
  const dataChannelRef = useRef<RTCDataChannel | null>(null)
  const audioElementRef = useRef<HTMLAudioElement | null>(null)
  const messagesEndRef = useRef<HTMLDivElement>(null)
  const itemOrderRef = useRef<Map<string, number>>(new Map())
  const orderCounterRef = useRef(0)
  const conversationIdRef = useRef<string | null>(null)
  const savedMessageIdsRef = useRef<Set<string>>(new Set())

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, currentUserText, currentAssistantText])

  useEffect(() => {
    fetch(`${API_URL}/api/topics`)
      .then(res => res.json())
      .then(data => setTopics(data.topics))
      .catch(err => console.error('Failed to fetch topics:', err))
  }, [])

  const saveMessage = useCallback(async (message: Message) => {
    const conversationId = conversationIdRef.current
    if (!conversationId) return
    if (savedMessageIdsRef.current.has(message.id)) return

    try {
      await addMessage(conversationId, {
        id: message.id,
        role: message.role,
        text: message.text,
        order: message.order,
      })
      savedMessageIdsRef.current.add(message.id)
    } catch (err) {
      console.error('Failed to save message:', err)
    }
  }, [])

  const handleServerEvent = useCallback((event: MessageEvent) => {
    try {
      const data = JSON.parse(event.data)
      console.log('Server event:', data.type, data)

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
            const itemId = data.item_id || Date.now().toString()
            const order = itemOrderRef.current.get(itemId) || orderCounterRef.current
            const assistantMessage: Message = {
              id: itemId,
              role: 'assistant',
              text: data.transcript,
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

        default:
          if (data.type?.includes('error') || data.type?.includes('failed')) {
            console.error('Error event:', data)
          }
      }
    } catch (e) {
      console.error('Failed to parse server event:', e)
    }
  }, [currentAssistantText, saveMessage])

  const connect = async () => {
    setIsConnecting(true)
    setError(null)

    try {
      const idToken = await user?.getIdToken()
      if (!idToken) {
        throw new Error('Not authenticated')
      }

      const sessionResponse = await fetch(`${API_URL}/api/session/create`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${idToken}`
        },
        body: JSON.stringify({ topic: selectedTopic, difficulty: 'beginner' })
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
        dc.send(JSON.stringify({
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
            }
          }
        }))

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

      const sdpResponse = await fetch('https://api.openai.com/v1/realtime?model=gpt-4o-realtime-preview-2024-12-17', {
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
          <Link to="/history" className="history-link">History</Link>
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

      <footer className="footer">
        <p>Florang - Powered by OpenAI Realtime API</p>
      </footer>
    </div>
  )
}
