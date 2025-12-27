import { useState, useRef, useEffect, useCallback } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import { getVocabularyStats, type VocabularyStats, type VocabularyItem } from '../services/vocabularyService'
import { getProfile, type StudentProfile } from '../services/profileService'
import { useConversation, type Message } from '../hooks/useConversation'
import { usePTT } from '../hooks/usePTT'
import { useServerEvents } from '../hooks/useServerEvents'
import { useWebRTC } from '../hooks/useWebRTC'
import { useAudioCapture } from '../hooks/useAudioCapture'
import { useClarification } from '../hooks/useClarification'
import { AppHeader } from '../components/AppHeader'
import { MessageList } from '../components/tutor/MessageList'
import { SetupPanel, type Topic } from '../components/tutor/SetupPanel'
import { TalkDock } from '../components/tutor/TalkDock'
import './TutorPage.css'

const API_URL = import.meta.env.VITE_API_URL || ''
const DEFAULT_TOPIC = 'greeting'

export default function ConversationPage() {
  const { user, logout } = useAuth()
  const { topicId } = useParams<{ topicId: string }>()
  const navigate = useNavigate()

  const [messages, setMessages] = useState<Message[]>([])
  const [currentUserText, setCurrentUserText] = useState('')
  const [currentAssistantText, setCurrentAssistantText] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [topics, setTopics] = useState<Topic[]>([])
  const [vocabStats, setVocabStats] = useState<VocabularyStats | null>(null)
  const [detectedVocabCount, setDetectedVocabCount] = useState(0)
  const [profile, setProfile] = useState<StudentProfile | null>(null)
  const [profileLoaded, setProfileLoaded] = useState(false)

  // Find current topic
  const currentTopic = topics.find(t => t.id === topicId)

  // Refs shared across hooks
  const itemOrderRef = useRef<Map<string, number>>(new Map())
  const orderCounterRef = useRef(0)
  const dataChannelRef = useRef<RTCDataChannel | null>(null)
  const conversationIdRef = useRef<string | null>(null)
  const vocabReviewItemsRef = useRef<VocabularyItem[]>([])
  const isConnectedRef = useRef<boolean>(false)
  const textInputFocusedRef = useRef<boolean>(false)
  const remoteStreamRef = useRef<MediaStream | null>(null)

  // Audio capture hook for play button
  const audioCapture = useAudioCapture({ maxStoredMessages: 5 })

  // Clarification hook for help button
  const clarification = useClarification({
    dataChannelRef,
  })

  // Custom hooks
  const conversation = useConversation({
    userId: user?.uid,
    user,
    topic: topicId || DEFAULT_TOPIC,
    conversationIdRef,
    onVocabDetected: () => setDetectedVocabCount(prev => prev + 1),
  })


  // Message handlers
  const handleMessage = useCallback((msg: Message) => {
    setMessages(prev => {
      const existingIndex = prev.findIndex(m => m.id === msg.id)
      if (existingIndex >= 0) {
        const updated = [...prev]
        updated[existingIndex] = msg
        return updated.sort((a, b) => a.order - b.order)
      }
      return [...prev, msg].sort((a, b) => a.order - b.order)
    })
  }, [])

  const handlePartialUser = useCallback((delta: string) => {
    setCurrentUserText(prev => prev + delta)
  }, [])

  const handlePartialAssistant = useCallback((delta: string) => {
    setCurrentAssistantText(prev => prev + delta)
  }, [])

  const handleSendTextMessage = useCallback((text: string) => {
    const dc = dataChannelRef.current
    if (!dc || dc.readyState !== 'open') {
      console.error('DataChannel not ready')
      return
    }

    const messageId = (() => {
      if (globalThis.crypto?.getRandomValues) {
        const bytes = new Uint8Array(16)
        globalThis.crypto.getRandomValues(bytes)
        return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
      }
      return `${Date.now().toString(16)}${Math.random().toString(16).slice(2, 10)}`.slice(0, 32)
    })()

    orderCounterRef.current += 1
    const order = orderCounterRef.current
    itemOrderRef.current.set(messageId, order)

    const userMessage: Message = {
      id: messageId,
      role: 'user',
      text: text,
      timestamp: new Date(),
      order,
    }

    handleMessage(userMessage)
    conversation.saveMessage(userMessage)

    // Send the text message
    dc.send(JSON.stringify({
      type: 'conversation.item.create',
      item: {
        id: messageId,
        type: 'message',
        role: 'user',
        content: [{
          type: 'input_text',
          text: text
        }]
      }
    }))

    // Trigger response
    dc.send(JSON.stringify({ type: 'response.create' }))
  }, [conversation, handleMessage])

  // Create PTT hook
  const ptt = usePTT({
    isConnectedRef,
    dataChannelRef,
    textInputFocusedRef,
    inputMode: profile?.input_mode || 'ptt',
  })

  // Server events hook
  const serverEvents = useServerEvents({
    userId: user?.uid,
    topic: topicId || DEFAULT_TOPIC,
    conversationIdRef,
    itemOrderRef,
    orderCounterRef,
    dataChannelRef,
    onMessage: handleMessage,
    onPartialUser: handlePartialUser,
    onPartialAssistant: handlePartialAssistant,
    onError: setError,
    saveMessage: conversation.saveMessage,
    saveDetectedVocabulary: conversation.saveDetectedVocabulary,
    handleReviewedVocabulary: conversation.handleReviewedVocabulary,
    setResponseActive: ptt.setResponseActive,
    onVocabDetected: () => setDetectedVocabCount(prev => prev + 1),
    // Credit tracking callbacks
    onCreditsUsed: conversation.handleCreditsUsed,
    onAudioDuration: conversation.handleAudioDuration,
    // Trigger initial AI greeting after session is ready
    onSessionReady: useCallback(() => {
      const dc = dataChannelRef.current
      if (dc && dc.readyState === 'open') {
        console.log('🚀 Session ready, triggering initial response')
        dc.send(JSON.stringify({ type: 'response.create' }))
      }
    }, []),
    // Audio capture callbacks for play button - record from WebRTC stream
    onAssistantAudioStart: useCallback((messageId: string) => {
      if (remoteStreamRef.current) {
        audioCapture.startCapture(remoteStreamRef.current, messageId)
      }
    }, [audioCapture]),
    onAssistantAudioEnd: useCallback(() => {
      audioCapture.stopCapture()
    }, [audioCapture]),
    // Clarification instruction restoration
    onResponseDone: useCallback(() => {
      clarification.onResponseComplete()
    }, [clarification]),
  })

  // WebRTC hook
  const webrtc = useWebRTC({
    userId: user?.uid,
    userToken: useCallback(async () => await user?.getIdToken(), [user]),
    topic: topicId || DEFAULT_TOPIC,
    inputMode: ptt.inputMode,
    vocabReviewItemsRef,
    itemOrderRef,
    orderCounterRef,
    onServerEvent: serverEvents.handleServerEvent,
    onConnected: () => {
      isConnectedRef.current = true
      setMessages([])
      setCurrentUserText('')
      setCurrentAssistantText('')
      setDetectedVocabCount(0)
    },
    onDisconnected: () => {
      isConnectedRef.current = false
      remoteStreamRef.current = null
      audioCapture.cleanupAll()
      conversation.endCurrentConversation('completed')
        .then(() => {
          serverEvents.clearPendingQueues()
          ptt.setResponseActive(false)
          setCurrentUserText('')
          setCurrentAssistantText('')
          // Refresh vocabulary stats
          if (user?.uid) {
            getVocabularyStats(user.uid)
              .then(setVocabStats)
              .catch(err => console.error('Failed to refresh vocab stats:', err))
          }
          vocabReviewItemsRef.current = []
        })
        .catch(err => console.error('Failed to end conversation:', err))
    },
    onError: setError,
    startConversation: conversation.startConversation,
    // Store remote stream for audio capture
    onRemoteStream: useCallback((stream: MediaStream) => {
      remoteStreamRef.current = stream
    }, []),
    onSessionConfig: useCallback((config: { instructions: string }) => {
      clarification.updateOriginalInstructions(config.instructions)
    }, [clarification]),
  })

  // Update refs when webrtc changes
  useEffect(() => {
    dataChannelRef.current = webrtc.dataChannel
  }, [webrtc.dataChannel])

  // Load topics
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

  // Load profile for input mode
  useEffect(() => {
    const loadProfile = async () => {
      try {
        setProfileLoaded(false)
        const token = await user?.getIdToken()
        if (!token) return

        const data = await getProfile(token)
        setProfile(data)
      } catch (err) {
        console.error('Failed to load profile:', err)
      }
    }

    if (user) {
      loadProfile().finally(() => setProfileLoaded(true))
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

  // Auto-connect when page loads
  const hasAttemptedConnectRef = useRef(false)

  // Reset connect attempt when topicId changes
  useEffect(() => {
    hasAttemptedConnectRef.current = false
  }, [topicId])

  useEffect(() => {
    if (!profileLoaded) return
    if (topicId && !webrtc.isConnected && !webrtc.isConnecting && !hasAttemptedConnectRef.current) {
      hasAttemptedConnectRef.current = true
      webrtc.connect()
    }
  }, [profileLoaded, topicId, webrtc.isConnected, webrtc.isConnecting, webrtc.connect])

  // Keep disconnect function in ref so cleanup always has the latest
  const disconnectRef = useRef(webrtc.disconnect)
  useEffect(() => {
    disconnectRef.current = webrtc.disconnect
  }, [webrtc.disconnect])

  // Cleanup on unmount (navigation away)
  useEffect(() => {
    return () => {
      // Only disconnect if we're actually connected
      if (isConnectedRef.current) {
        disconnectRef.current()
      }
    }
  }, [])

  // Redirect if no topicId
  useEffect(() => {
    if (!topicId) {
      navigate('/')
    }
  }, [topicId, navigate])

  const handleBackToTopics = () => {
    navigate('/')
  }

  return (
    <div className="tutor-page">
      <AppHeader
        onLogout={logout}
        showBackToTopics={true}
        onBackToTopics={handleBackToTopics}
        vocabStats={vocabStats}
      />

      <main className="main">
        {error && (
          <div className="error-banner">
            {error}
            <button onClick={() => setError(null)}>×</button>
          </div>
        )}

        <div className="studio-grid">
          <SetupPanel
            currentTopic={currentTopic}
          />

          <section className="chat-panel">
            <MessageList
              messages={messages}
              currentUserText={currentUserText}
              currentAssistantText={currentAssistantText}
              pendingToolCallCount={serverEvents.pendingToolCallCount}
              onPlayAudio={audioCapture.playAudio}
              hasAudio={audioCapture.hasAudio}
              onRequestClarification={clarification.requestClarification}
              clarificationPending={clarification.isPending}
            />
            <TalkDock
              isConnected={webrtc.isConnected}
              inputMode={ptt.inputMode}
              isPttPressed={ptt.isPttPressed}
              onPttMouseDown={ptt.handlePttMouseDown}
              onPttMouseUp={ptt.handlePttMouseUp}
              onDisconnect={webrtc.disconnect}
              onSendTextMessage={handleSendTextMessage}
              onTextInputFocusChange={(focused) => { textInputFocusedRef.current = focused }}
            />
          </section>
        </div>

        {webrtc.isConnected && (
          <div className="instructions">
            <p><strong>Tip:</strong> Speak clearly and wait for the tutor to respond.</p>
            {ptt.inputMode === 'ptt' && (
              <p>Hold the button or <strong>Space bar</strong> to talk.</p>
            )}
            {detectedVocabCount > 0 && (
              <p className="vocab-notice">
                ✨ {detectedVocabCount} new vocabulary {detectedVocabCount === 1 ? 'word' : 'words'} detected and saved!
              </p>
            )}
          </div>
        )}
      </main>
    </div>
  )
}
