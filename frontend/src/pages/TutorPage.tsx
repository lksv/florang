import { useState, useRef, useEffect, useCallback } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import { getVocabularyStats, type VocabularyStats, type VocabularyItem } from '../services/vocabularyService'
import { useConversation, type Message } from '../hooks/useConversation'
import { usePTT } from '../hooks/usePTT'
import { useServerEvents } from '../hooks/useServerEvents'
import { useWebRTC } from '../hooks/useWebRTC'
import { MessageList } from '../components/tutor/MessageList'
import { SetupPanel, type Topic } from '../components/tutor/SetupPanel'
import { TalkDock } from '../components/tutor/TalkDock'
import './TutorPage.css'

const API_URL = import.meta.env.VITE_API_URL || ''

export default function TutorPage() {
  const { user, logout } = useAuth()
  const [messages, setMessages] = useState<Message[]>([])
  const [currentUserText, setCurrentUserText] = useState('')
  const [currentAssistantText, setCurrentAssistantText] = useState('')
  const [selectedTopic, setSelectedTopic] = useState('greeting')
  const [error, setError] = useState<string | null>(null)
  const [topics, setTopics] = useState<Topic[]>([])
  const [vocabStats, setVocabStats] = useState<VocabularyStats | null>(null)
  const [detectedVocabCount, setDetectedVocabCount] = useState(0)

  // Refs shared across hooks
  const itemOrderRef = useRef<Map<string, number>>(new Map())
  const orderCounterRef = useRef(0)
  const dataChannelRef = useRef<RTCDataChannel | null>(null)
  const conversationIdRef = useRef<string | null>(null)
  const vocabReviewItemsRef = useRef<VocabularyItem[]>([])
  const isConnectedRef = useRef<boolean>(false)
  const textInputFocusedRef = useRef<boolean>(false)

  // Custom hooks
  const conversation = useConversation({
    userId: user?.uid,
    user,
    topic: selectedTopic,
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

    // Send the text message
    dc.send(JSON.stringify({
      type: 'conversation.item.create',
      item: {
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
  }, [])

  // Create PTT hook
  const ptt = usePTT({
    isConnectedRef,
    dataChannelRef,
    textInputFocusedRef,
  })

  // Server events hook
  const serverEvents = useServerEvents({
    userId: user?.uid,
    topic: selectedTopic,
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
  })

  // WebRTC hook
  const webrtc = useWebRTC({
    userId: user?.uid,
    userToken: useCallback(async () => await user?.getIdToken(), [user]),
    topic: selectedTopic,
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
      conversation.endCurrentConversation('completed').then(() => {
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
    },
    onError: setError,
    startConversation: conversation.startConversation,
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

  // Load vocabulary stats
  useEffect(() => {
    if (user?.uid) {
      getVocabularyStats(user.uid)
        .then(setVocabStats)
        .catch(err => console.error('Failed to load vocab stats:', err))
    }
  }, [user?.uid])

  return (
    <div className="tutor-page">
      <header className="header">
        <div className="header-left">
          <h1>Florang</h1>
        </div>
        <div className="header-right">
          <Link to="/practice" className="practice-link">
            Practice
            {vocabStats && vocabStats.dueNow > 0 && (
              <span className="due-badge">{vocabStats.dueNow}</span>
            )}
          </Link>
          <Link to="/topics">Topics</Link>
          <Link to="/vocabulary">Vocabulary</Link>
          <Link to="/history">History</Link>
          <Link to="/settings">Settings</Link>
          <button onClick={logout} className="logout-btn">
            Sign Out
          </button>
        </div>
      </header>

      <main className="main">
        {error && (
          <div className="error-banner">
            {error}
            <button onClick={() => setError(null)}>×</button>
          </div>
        )}

        <div className="studio-grid">
          <SetupPanel
            topics={topics}
            selectedTopic={selectedTopic}
            onTopicChange={setSelectedTopic}
            inputMode={ptt.inputMode}
            onModeChange={ptt.setInputMode}
            isConnected={webrtc.isConnected}
            isConnecting={webrtc.isConnecting}
            onConnect={webrtc.connect}
            vocabStats={vocabStats}
          />

          <section className="chat-panel">
            <MessageList
              messages={messages}
              currentUserText={currentUserText}
              currentAssistantText={currentAssistantText}
              pendingToolCallCount={serverEvents.pendingToolCallCount}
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
