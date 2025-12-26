import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import {
  getUserConversations,
  getConversationMessages,
  type Conversation,
  type ConversationMessage,
} from '../services/conversationService'
import './HistoryPage.css'

function formatDuration(ms: number | null): string {
  if (!ms) return '-'
  const seconds = Math.floor(ms / 1000)
  const minutes = Math.floor(seconds / 60)
  const remainingSeconds = seconds % 60
  if (minutes === 0) return `${remainingSeconds}s`
  return `${minutes}m ${remainingSeconds}s`
}

function formatDate(timestamp: { toDate?: () => Date } | null): string {
  if (!timestamp?.toDate) return '-'
  const date = timestamp.toDate()
  return date.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function getTopicName(topicId: string): string {
  const topics: Record<string, string> = {
    greeting: 'Greetings',
    colors: 'Colors',
    animals: 'Animals',
    family: 'Family',
    food: 'Food',
  }
  return topics[topicId] || topicId
}

export default function HistoryPage() {
  const { user, logout } = useAuth()
  const [conversations, setConversations] = useState<Conversation[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [messages, setMessages] = useState<Record<string, ConversationMessage[]>>({})
  const [loadingMessages, setLoadingMessages] = useState<string | null>(null)

  useEffect(() => {
    async function loadConversations() {
      if (!user?.uid) return

      try {
        const data = await getUserConversations(user.uid)
        setConversations(data)
      } catch (err: unknown) {
        console.error('Failed to load conversations:', err)
        const errorMessage = err instanceof Error ? err.message : 'Unknown error'
        if (errorMessage.includes('index')) {
          setError('Firestore index required. Check console for link to create it.')
        } else if (errorMessage.includes('permission')) {
          setError('Permission denied. Check Firestore security rules.')
        } else {
          setError(`Failed to load: ${errorMessage}`)
        }
      } finally {
        setLoading(false)
      }
    }

    loadConversations()
  }, [user?.uid])

  const toggleExpand = async (conversationId: string) => {
    if (expandedId === conversationId) {
      setExpandedId(null)
      return
    }

    setExpandedId(conversationId)

    if (!messages[conversationId]) {
      setLoadingMessages(conversationId)
      try {
        const msgs = await getConversationMessages(conversationId)
        setMessages(prev => ({ ...prev, [conversationId]: msgs }))
      } catch (err) {
        console.error('Failed to load messages:', err)
      } finally {
        setLoadingMessages(null)
      }
    }
  }

  return (
    <div className="history-page">
      <header className="header">
        <div className="header-left">
          <h1>Conversation History</h1>
          <p>View your past learning sessions</p>
        </div>
        <div className="header-right">
          <Link to="/" className="back-link">Back to Tutor</Link>
          <span className="user-email">{user?.email}</span>
          <button onClick={logout} className="logout-btn">Logout</button>
        </div>
      </header>

      <main className="main">
        {loading ? (
          <div className="loading">Loading conversations...</div>
        ) : error ? (
          <div className="error">{error}</div>
        ) : conversations.length === 0 ? (
          <div className="empty">
            <p>No conversations yet.</p>
            <Link to="/" className="start-link">Start your first conversation</Link>
          </div>
        ) : (
          <div className="conversations-list">
            {conversations.map(conv => (
              <div key={conv.id} className="conversation-card">
                <div
                  className="conversation-header"
                  onClick={() => toggleExpand(conv.id)}
                >
                  <div className="conversation-info">
                    <span className="topic">{getTopicName(conv.topic)}</span>
                    <span className="date">{formatDate(conv.startedAt as { toDate?: () => Date })}</span>
                  </div>
                  <div className="conversation-stats">
                    <span className="duration">{formatDuration(conv.durationMs)}</span>
                    <span className="message-count">{conv.messageCount} messages</span>
                    <span className={`status ${conv.status}`}>{conv.status}</span>
                    <span className="expand-icon">{expandedId === conv.id ? '−' : '+'}</span>
                  </div>
                </div>

                {expandedId === conv.id && (
                  <div className="conversation-messages">
                    {loadingMessages === conv.id ? (
                      <div className="loading-messages">Loading messages...</div>
                    ) : messages[conv.id]?.length === 0 ? (
                      <div className="no-messages">No messages recorded</div>
                    ) : (
                      messages[conv.id]?.map((msg, idx) => (
                        <div key={idx} className={`message ${msg.role}`}>
                          <div className="message-role">
                            {msg.role === 'user' ? 'You' : 'Tutor'}
                          </div>
                          <div className="message-text">{msg.text}</div>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </main>

      <footer className="footer">
        <p>Florang - Powered by OpenAI Realtime API</p>
      </footer>
    </div>
  )
}
