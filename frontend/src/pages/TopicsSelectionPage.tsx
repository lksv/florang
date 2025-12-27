import { useState, useEffect, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import { getTopics } from '../services/topicService'
import type { Topic } from '../services/topicService'
import { AppHeader } from '../components/AppHeader'
import './TopicsSelectionPage.css'

export default function TopicsSelectionPage() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()

  const [topics, setTopics] = useState<Topic[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const loadTopics = useCallback(async () => {
    try {
      setLoading(true)
      setError('')
      const token = await user?.getIdToken()
      if (!token) return

      const data = await getTopics(token)
      setTopics(data)
    } catch (err) {
      console.error('Failed to load topics:', err)
      setError('Failed to load topics')
    } finally {
      setLoading(false)
    }
  }, [user])

  useEffect(() => {
    if (user) {
      loadTopics()
    }
  }, [user, loadTopics])

  const handleTopicClick = (topicId: string) => {
    navigate(`/conversation/${topicId}`)
  }

  if (loading) {
    return (
      <div className="topics-selection-page">
        <div className="loading">Loading topics...</div>
      </div>
    )
  }

  return (
    <div className="topics-selection-page">
      <AppHeader
        onLogout={logout}
        userEmail={user?.email}
      />

      <main className="main">
        <div className="page-header">
          <h2>Choose a Lesson</h2>
          <p className="subtitle">Select a topic to start your conversation</p>
        </div>

        {error && <div className="error-banner">{error}</div>}

        <div className="topics-grid">
          {topics.map((topic) => (
            <div
              key={topic.id}
              className={`topic-tile ${topic.isCustom ? 'custom' : 'global'}`}
              onClick={() => handleTopicClick(topic.id)}
            >
              <div className="topic-header">
                <h3>{topic.name}</h3>
                {topic.isCustom && <span className="custom-badge">Custom</span>}
              </div>
              <p className="topic-description">{topic.description}</p>
              <div className="topic-footer">
                <span className="start-label">Start →</span>
              </div>
            </div>
          ))}
        </div>

        {topics.length === 0 && (
          <div className="empty-state">
            <h3>No lessons available</h3>
            <p>Create your first custom topic to get started!</p>
            <button className="create-topic-button" onClick={() => navigate('/topics')}>
              Go to Topics Management
            </button>
          </div>
        )}
      </main>
    </div>
  )
}
