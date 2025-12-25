import { useState, useRef, useCallback, useEffect } from 'react'
import './App.css'

interface Message {
  id: string
  role: 'user' | 'assistant'
  text: string
  timestamp: Date
  isPartial?: boolean
}

interface Topic {
  id: string
  name: string
  description: string
}

// In development: uses Vite proxy (empty string = relative paths)
// In production: uses VITE_API_URL environment variable
const API_URL = import.meta.env.VITE_API_URL || ''

function App() {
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

  // Scroll to bottom when messages change
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, currentUserText, currentAssistantText])

  // Fetch topics on mount
  useEffect(() => {
    fetch(`${API_URL}/api/topics`)
      .then(res => res.json())
      .then(data => setTopics(data.topics))
      .catch(err => console.error('Failed to fetch topics:', err))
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

        case 'conversation.item.input_audio_transcription.delta':
          // Partial transcription of user speech
          setCurrentUserText(prev => prev + (data.delta || ''))
          break

        case 'conversation.item.input_audio_transcription.completed':
          // Final transcription of user speech
          if (data.transcript) {
            const userMessage: Message = {
              id: data.item_id || Date.now().toString(),
              role: 'user',
              text: data.transcript,
              timestamp: new Date()
            }
            setMessages(prev => [...prev, userMessage])
            setCurrentUserText('')
          }
          break

        case 'response.audio_transcript.delta':
          // Partial transcript of assistant response
          setCurrentAssistantText(prev => prev + (data.delta || ''))
          break

        case 'response.audio_transcript.done':
          // Final transcript of assistant response
          if (data.transcript) {
            const assistantMessage: Message = {
              id: data.item_id || Date.now().toString(),
              role: 'assistant',
              text: data.transcript,
              timestamp: new Date()
            }
            setMessages(prev => [...prev, assistantMessage])
            setCurrentAssistantText('')
          }
          break

        case 'response.done':
          // Response completed
          if (currentAssistantText) {
            const assistantMessage: Message = {
              id: Date.now().toString(),
              role: 'assistant',
              text: currentAssistantText,
              timestamp: new Date()
            }
            setMessages(prev => [...prev, assistantMessage])
            setCurrentAssistantText('')
          }
          break

        case 'error':
          console.error('Server error:', data.error)
          setError(data.error?.message || 'Unknown error occurred')
          break

        default:
          // Log other events for debugging
          if (data.type?.includes('error')) {
            console.error('Error event:', data)
          }
      }
    } catch (e) {
      console.error('Failed to parse server event:', e)
    }
  }, [currentAssistantText])

  const connect = async () => {
    setIsConnecting(true)
    setError(null)

    try {
      // 1. Get ephemeral key from backend
      const sessionResponse = await fetch(`${API_URL}/api/session/create`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ topic: selectedTopic, difficulty: 'beginner' })
      })

      if (!sessionResponse.ok) {
        const errorData = await sessionResponse.json()
        throw new Error(errorData.detail || 'Failed to create session')
      }

      const { ephemeral_key, session_config } = await sessionResponse.json()
      console.log('Got ephemeral key, session config:', session_config)

      // 2. Create RTCPeerConnection
      const pc = new RTCPeerConnection()
      peerConnectionRef.current = pc

      // 3. Set up audio element for playback
      const audioEl = document.createElement('audio')
      audioEl.autoplay = true
      audioElementRef.current = audioEl

      // Handle incoming audio track
      pc.ontrack = (event) => {
        console.log('Received audio track')
        audioEl.srcObject = event.streams[0]
      }

      // 4. Add local audio track (microphone)
      const mediaStream = await navigator.mediaDevices.getUserMedia({ audio: true })
      mediaStream.getTracks().forEach(track => {
        pc.addTrack(track, mediaStream)
      })

      // 5. Create data channel for events
      const dc = pc.createDataChannel('oai-events')
      dataChannelRef.current = dc

      dc.onopen = () => {
        console.log('Data channel opened')
        // Update session with our configuration
        dc.send(JSON.stringify({
          type: 'session.update',
          session: {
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
      }

      dc.onmessage = handleServerEvent

      dc.onerror = (error) => {
        console.error('Data channel error:', error)
        setError('Connection error occurred')
      }

      dc.onclose = () => {
        console.log('Data channel closed')
        setIsConnected(false)
      }

      // 6. Create and set local description (offer)
      const offer = await pc.createOffer()
      await pc.setLocalDescription(offer)

      // 7. Send offer to OpenAI and get answer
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

      setIsConnected(true)
      console.log('Connected to OpenAI Realtime API')

    } catch (err) {
      console.error('Connection error:', err)
      setError(err instanceof Error ? err.message : 'Failed to connect')
    } finally {
      setIsConnecting(false)
    }
  }

  const disconnect = () => {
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
    setIsConnected(false)
    setCurrentUserText('')
    setCurrentAssistantText('')
  }

  return (
    <div className="app">
      <header className="header">
        <h1>🎓 English Tutor</h1>
        <p>Practice speaking English with AI</p>
      </header>

      <main className="main">
        {/* Topic Selection */}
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

        {/* Connection Controls */}
        <div className="controls">
          {!isConnected ? (
            <button 
              onClick={connect} 
              disabled={isConnecting}
              className="connect-btn"
            >
              {isConnecting ? '🔄 Connecting...' : '🎤 Start Conversation'}
            </button>
          ) : (
            <button onClick={disconnect} className="disconnect-btn">
              ⏹️ End Conversation
            </button>
          )}
        </div>

        {/* Error Display */}
        {error && (
          <div className="error">
            ⚠️ {error}
          </div>
        )}

        {/* Connection Status */}
        <div className={`status ${isConnected ? 'connected' : 'disconnected'}`}>
          {isConnected ? '🟢 Connected - Start speaking!' : '🔴 Not connected'}
        </div>

        {/* Conversation Display */}
        <div className="conversation">
          {messages.map((msg) => (
            <div key={msg.id} className={`message ${msg.role}`}>
              <div className="message-header">
                {msg.role === 'user' ? '👤 You' : '🤖 Tutor'}
              </div>
              <div className="message-text">{msg.text}</div>
            </div>
          ))}

          {/* Current partial transcriptions */}
          {currentUserText && (
            <div className="message user partial">
              <div className="message-header">👤 You (speaking...)</div>
              <div className="message-text">{currentUserText}</div>
            </div>
          )}

          {currentAssistantText && (
            <div className="message assistant partial">
              <div className="message-header">🤖 Tutor (speaking...)</div>
              <div className="message-text">{currentAssistantText}</div>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>

        {/* Instructions */}
        {isConnected && (
          <div className="instructions">
            <p>💡 <strong>Tip:</strong> Speak clearly and wait for the tutor to respond. 
            The tutor will help you practice English!</p>
          </div>
        )}
      </main>

      <footer className="footer">
        <p>English Tutor PoC - Powered by OpenAI Realtime API</p>
      </footer>
    </div>
  )
}

export default App
