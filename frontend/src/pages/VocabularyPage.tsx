import { useState, useEffect } from 'react'
import { useAuth } from '../contexts/AuthContext'
import { Link } from 'react-router-dom'
import {
  getUserVocabulary,
  getVocabularyStats,
  submitReview,
  type VocabularyItem,
  type VocabularyStats,
} from '../services/vocabularyService'
import './VocabularyPage.css'

export default function VocabularyPage() {
  const { user } = useAuth()
  const [items, setItems] = useState<VocabularyItem[]>([])
  const [stats, setStats] = useState<VocabularyStats | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!user?.uid) return

    let isMounted = true

    Promise.all([
      getUserVocabulary(user.uid),
      getVocabularyStats(user.uid),
    ])
      .then(([vocabItems, vocabStats]) => {
        if (isMounted) {
          setItems(vocabItems)
          setStats(vocabStats)
        }
      })
      .catch((err: unknown) => {
        if (isMounted) {
          console.error('Failed to load vocabulary:', err)
          setError('Failed to load vocabulary')
        }
      })
      .finally(() => {
        if (isMounted) {
          setLoading(false)
        }
      })

    return () => {
      isMounted = false
    }
  }, [user?.uid])

  const handleReview = async (itemId: string, quality: number) => {
    if (!user?.uid) return

    try {
      await submitReview(user.uid, itemId, quality, 0, 'flashcard')
      // Refresh the list and stats
      const [updatedItems, updatedStats] = await Promise.all([
        getUserVocabulary(user.uid),
        getVocabularyStats(user.uid),
      ])
      setItems(updatedItems)
      setStats(updatedStats)
    } catch (err: unknown) {
      console.error('Failed to submit review:', err)
    }
  }

  if (loading) {
    return (
      <div className="vocabulary-page">
        <div className="loading-screen">
          <div className="loading-spinner"></div>
          <p>Loading vocabulary...</p>
        </div>
      </div>
    )
  }

  if (error) {
    return (
      <div className="vocabulary-page">
        <div className="error-message">{error}</div>
      </div>
    )
  }

  return (
    <div className="vocabulary-page">
      <header className="page-header">
        <Link to="/" className="back-link">← Back to Tutor</Link>
        <h1>Vocabulary</h1>
        <p className="subtitle">Your saved vocabulary items</p>
      </header>

      <div className="vocabulary-stats">
        <div className="stat-card">
          <span className="stat-value">{stats?.totalItems || 0}</span>
          <span className="stat-label">Total Words</span>
        </div>
        <div className="stat-card">
          <span className="stat-value">{stats?.dueNow || 0}</span>
          <span className="stat-label">Due for Review</span>
        </div>
        <div className="stat-card">
          <span className="stat-value">{stats?.mastered || 0}</span>
          <span className="stat-label">Mastered</span>
        </div>
      </div>

      <div className="vocabulary-list">
        {items.length > 0 ? (
          items.map((item) => {
            const nextReview = item.nextReviewDate?.toDate?.()
            return (
              <div key={item.id} className="vocab-card">
                <div className="vocab-header">
                  <h3 className="vocab-term">{item.term}</h3>
                  <span className={`vocab-status ${item.status}`}>
                    {item.status}
                  </span>
                </div>
                <p className="vocab-definition">{item.definition}</p>
                {item.exampleSentence && (
                  <p className="vocab-example">"{item.exampleSentence}"</p>
                )}
                <div className="vocab-meta">
                  <span className="vocab-strength">
                    Mastery: {item.masteryScore.toFixed(0)}%
                  </span>
                  {nextReview && (
                    <span className="vocab-next-review">
                      Next: {nextReview.toLocaleDateString()}
                    </span>
                  )}
                </div>
                {item.status === 'active' && (
                  <div className="vocab-actions">
                    <button
                      onClick={() => handleReview(item.id, 5)}
                      className="review-btn review-easy"
                    >
                      Easy (5)
                    </button>
                    <button
                      onClick={() => handleReview(item.id, 3)}
                      className="review-btn review-medium"
                    >
                      Good (3)
                    </button>
                    <button
                      onClick={() => handleReview(item.id, 1)}
                      className="review-btn review-hard"
                    >
                      Hard (1)
                    </button>
                  </div>
                )}
              </div>
            )
          })
        ) : (
          <div className="empty-state">
            <p>No vocabulary items yet. Start a conversation to collect new words!</p>
          </div>
        )}
      </div>
    </div>
  )
}
