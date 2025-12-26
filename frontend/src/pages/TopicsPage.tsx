import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import {
  getTopics,
  createCustomTopic,
  updateCustomTopic,
  deleteCustomTopic,
} from '../services/topicService'
import type { Topic, CustomTopicCreate } from '../services/topicService'
import './TopicsPage.css'

export default function TopicsPage() {
  const { user } = useAuth()
  const navigate = useNavigate()

  const [topics, setTopics] = useState<Topic[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [showCreateForm, setShowCreateForm] = useState(false)
  const [editingTopic, setEditingTopic] = useState<Topic | null>(null)

  // Form state
  const [formName, setFormName] = useState('')
  const [formDescription, setFormDescription] = useState('')
  const [formPhrases, setFormPhrases] = useState<string[]>([])
  const [formInstructions, setFormInstructions] = useState('')
  const [newPhrase, setNewPhrase] = useState('')

  useEffect(() => {
    if (user) {
      loadTopics()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user])

  const loadTopics = async () => {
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
  }

  const handleCreateClick = () => {
    setFormName('')
    setFormDescription('')
    setFormPhrases([])
    setFormInstructions('')
    setEditingTopic(null)
    setShowCreateForm(true)
  }

  const handleEditClick = (topic: Topic) => {
    setFormName(topic.name)
    setFormDescription(topic.description)
    setFormPhrases(topic.practicePhrases || [])
    setFormInstructions(topic.additionalInstructions || '')
    setEditingTopic(topic)
    setShowCreateForm(true)
  }

  const handleCancelForm = () => {
    setShowCreateForm(false)
    setEditingTopic(null)
  }

  const handleSaveTopic = async () => {
    try {
      const token = await user?.getIdToken()
      if (!token) return

      const topicData: CustomTopicCreate = {
        name: formName,
        description: formDescription,
        practice_phrases: formPhrases.length > 0 ? formPhrases : undefined,
        additional_instructions: formInstructions || undefined,
      }

      if (editingTopic) {
        // Update existing topic
        await updateCustomTopic(token, editingTopic.id, topicData)
      } else {
        // Create new topic
        await createCustomTopic(token, topicData)
      }

      setShowCreateForm(false)
      setEditingTopic(null)
      loadTopics()
    } catch (err) {
      console.error('Failed to save topic:', err)
      setError('Failed to save topic')
    }
  }

  const handleDeleteTopic = async (topicId: string) => {
    if (!confirm('Are you sure you want to delete this topic?')) return

    try {
      const token = await user?.getIdToken()
      if (!token) return

      await deleteCustomTopic(token, topicId)
      loadTopics()
    } catch (err) {
      console.error('Failed to delete topic:', err)
      setError('Failed to delete topic')
    }
  }

  const handleAddPhrase = () => {
    if (newPhrase.trim() && !formPhrases.includes(newPhrase.trim())) {
      setFormPhrases([...formPhrases, newPhrase.trim()])
      setNewPhrase('')
    }
  }

  const handleRemovePhrase = (phrase: string) => {
    setFormPhrases(formPhrases.filter((p) => p !== phrase))
  }

  if (loading) {
    return (
      <div className="topics-page">
        <div className="loading">Loading topics...</div>
      </div>
    )
  }

  return (
    <div className="topics-page">
      <div className="topics-header">
        <button className="back-button" onClick={() => navigate('/')}>
          ← Back
        </button>
        <h1>Conversation Topics</h1>
        <button className="create-button" onClick={handleCreateClick}>
          + Create Custom Topic
        </button>
      </div>

      {error && <div className="error-message">{error}</div>}

      <div className="topics-content">
        {/* Create/Edit Form */}
        {showCreateForm && (
          <div className="topic-form-overlay">
            <div className="topic-form">
              <h2>{editingTopic ? 'Edit Topic' : 'Create Custom Topic'}</h2>

              <div className="form-group">
                <label htmlFor="topic-name">Name *</label>
                <input
                  id="topic-name"
                  type="text"
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder="e.g., Dinosaurs"
                />
              </div>

              <div className="form-group">
                <label htmlFor="topic-description">Description *</label>
                <textarea
                  id="topic-description"
                  value={formDescription}
                  onChange={(e) => setFormDescription(e.target.value)}
                  placeholder="e.g., Learn about different dinosaurs and their characteristics"
                  rows={3}
                />
              </div>

              <div className="form-group">
                <label htmlFor="practice-phrases">Practice Phrases (optional)</label>
                <div className="phrases-input">
                  <input
                    id="practice-phrases"
                    type="text"
                    value={newPhrase}
                    onChange={(e) => setNewPhrase(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && handleAddPhrase()}
                    placeholder="e.g., What is your favorite dinosaur?"
                  />
                  <button type="button" onClick={handleAddPhrase}>
                    Add
                  </button>
                </div>
                <div className="phrases-list">
                  {formPhrases.map((phrase) => (
                    <div key={phrase} className="phrase-chip">
                      {phrase}
                      <button onClick={() => handleRemovePhrase(phrase)}>×</button>
                    </div>
                  ))}
                </div>
              </div>

              <div className="form-group">
                <label htmlFor="instructions">
                  Additional Instructions (optional, advanced)
                </label>
                <textarea
                  id="instructions"
                  value={formInstructions}
                  onChange={(e) => setFormInstructions(e.target.value)}
                  placeholder="e.g., Focus on pronunciation of dinosaur names"
                  rows={3}
                />
                <p className="help-text">
                  Custom instructions for the AI tutor when using this topic
                </p>
              </div>

              <div className="form-actions">
                <button className="cancel-button" onClick={handleCancelForm}>
                  Cancel
                </button>
                <button
                  className="save-button"
                  onClick={handleSaveTopic}
                  disabled={!formName || !formDescription}
                >
                  {editingTopic ? 'Update Topic' : 'Create Topic'}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Topics List */}
        <div className="topics-grid">
          {topics.map((topic) => (
            <div
              key={topic.id}
              className={`topic-card ${topic.isCustom ? 'custom' : 'global'}`}
            >
              <div className="topic-header">
                <h3>{topic.name}</h3>
                {topic.isCustom && <span className="custom-badge">Custom</span>}
              </div>
              <p className="topic-description">{topic.description}</p>
              {topic.isCustom && (
                <div className="topic-actions">
                  <button
                    className="edit-button"
                    onClick={() => handleEditClick(topic)}
                  >
                    Edit
                  </button>
                  <button
                    className="delete-button"
                    onClick={() => handleDeleteTopic(topic.id)}
                  >
                    Delete
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>

        {topics.length === 0 && (
          <div className="empty-state">
            <p>No topics found. Create your first custom topic!</p>
          </div>
        )}
      </div>
    </div>
  )
}
