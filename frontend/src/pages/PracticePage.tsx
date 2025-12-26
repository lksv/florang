import { useState, useEffect, useCallback } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import {
  getDueVocabulary,
  submitReview,
  getVocabularyStats,
  type VocabularyItem,
  type VocabularyStats,
} from '../services/vocabularyService'
import { getQualityButtons, qualityToText } from '../utils/sm2Algorithm'
import './PracticePage.css'

type CardState = 'front' | 'back'

export default function PracticePage() {
  const { user, logout } = useAuth()

  // Stats
  const [stats, setStats] = useState<VocabularyStats>({
    totalItems: 0,
    dueNow: 0,
    mastered: 0,
    averageMastery: 0,
  })

  // Practice state
  const [dueItems, setDueItems] = useState<VocabularyItem[]>([])
  const [currentIndex, setCurrentIndex] = useState(0)
  const [cardState, setCardState] = useState<CardState>('front')
  const [reviewStartTime, setReviewStartTime] = useState<number>(0)
  const [isLoading, setIsLoading] = useState(true)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [sessionComplete, setSessionComplete] = useState(false)
  const [reviewedCount, setReviewedCount] = useState(0)

  const currentItem = dueItems[currentIndex]
  const qualityButtons = getQualityButtons()

  // Load due items and stats
  const loadData = useCallback(async () => {
    if (!user?.uid) return

    setIsLoading(true)
    setError(null)
    try {
      const [items, statsData] = await Promise.all([
        getDueVocabulary(user.uid, 15),
        getVocabularyStats(user.uid),
      ])
      setDueItems(items)
      setStats(statsData)
      setReviewStartTime(Date.now())
      setCurrentIndex(0)
      setCardState('front')
      setSessionComplete(false)
      setReviewedCount(0)
    } catch (err) {
      console.error('Failed to load practice data:', err)
      setError('Failed to load vocabulary. Please try again.')
    } finally {
      setIsLoading(false)
    }
  }, [user?.uid])

  useEffect(() => {
    loadData()
  }, [loadData])

  const flipCard = () => {
    if (cardState === 'front') {
      setCardState('back')
    }
  }

  const handleQualitySelect = async (quality: number) => {
    if (!user?.uid || !currentItem || isSubmitting) return

    setIsSubmitting(true)
    const responseTime = Date.now() - reviewStartTime

    try {
      await submitReview(
        user.uid,
        currentItem.id,
        quality,
        responseTime,
        'flashcard'
      )

      setReviewedCount((prev) => prev + 1)

      // Move to next card
      if (currentIndex < dueItems.length - 1) {
        setCurrentIndex((prev) => prev + 1)
        setCardState('front')
        setReviewStartTime(Date.now())
      } else {
        // Finished all due items
        setSessionComplete(true)
        const newStats = await getVocabularyStats(user.uid)
        setStats(newStats)
      }
    } catch (err) {
      console.error('Failed to submit review:', err)
      setError('Failed to save review. Please try again.')
    } finally {
      setIsSubmitting(false)
    }
  }

  const startNewSession = () => {
    loadData()
  }

  const getImportanceColor = (importance: string) => {
    switch (importance) {
      case 'high':
        return '#c62828'
      case 'medium':
        return '#ef6c00'
      case 'low':
        return '#2e7d32'
      default:
        return '#666'
    }
  }

  const getReasonText = (reason: string) => {
    switch (reason) {
      case 'mispronounced':
        return 'Pronunciation'
      case 'unknown_word':
        return 'New word'
      case 'grammar_error':
        return 'Grammar'
      case 'vocabulary_gap':
        return 'Vocabulary'
      default:
        return reason
    }
  }

  return (
    <div className="practice-page">
      <header className="header">
        <div className="header-left">
          <h1>Practice</h1>
          <p>Review your vocabulary with spaced repetition</p>
        </div>
        <div className="header-right">
          <Link to="/" className="back-link">
            Back to Tutor
          </Link>
          <Link to="/history" className="history-link">
            History
          </Link>
          <span className="user-email">{user?.email}</span>
          <button onClick={logout} className="logout-btn">
            Logout
          </button>
        </div>
      </header>

      <main className="main">
        {/* Stats Dashboard */}
        <div className="stats-dashboard">
          <div className="stat-card">
            <span className="stat-value">{stats.totalItems}</span>
            <span className="stat-label">Total Words</span>
          </div>
          <div className="stat-card due">
            <span className="stat-value">{stats.dueNow}</span>
            <span className="stat-label">Due Now</span>
          </div>
          <div className="stat-card mastered">
            <span className="stat-value">{stats.mastered}</span>
            <span className="stat-label">Mastered</span>
          </div>
          <div className="stat-card">
            <span className="stat-value">{stats.averageMastery}%</span>
            <span className="stat-label">Avg. Mastery</span>
          </div>
        </div>

        {isLoading ? (
          <div className="loading">Loading vocabulary...</div>
        ) : error ? (
          <div className="error">
            <p>{error}</p>
            <button onClick={loadData} className="retry-btn">
              Try Again
            </button>
          </div>
        ) : sessionComplete ? (
          <div className="session-complete">
            <h2>Session Complete!</h2>
            <p>
              You reviewed <strong>{reviewedCount}</strong> words.
            </p>
            {stats.dueNow > 0 ? (
              <>
                <p>
                  {stats.dueNow} more words are due for review.
                </p>
                <button onClick={startNewSession} className="start-btn">
                  Continue Practicing
                </button>
              </>
            ) : (
              <>
                <p>All caught up! No more words due right now.</p>
                <Link to="/" className="start-btn">
                  Start a Conversation
                </Link>
              </>
            )}
          </div>
        ) : dueItems.length === 0 ? (
          <div className="empty">
            <h2>No words to practice</h2>
            <p>Start a conversation to learn new vocabulary!</p>
            <Link to="/" className="start-btn">
              Start a Conversation
            </Link>
          </div>
        ) : (
          <div className="practice-area">
            {/* Progress indicator */}
            <div className="progress-bar">
              <div
                className="progress-fill"
                style={{
                  width: `${((currentIndex + 1) / dueItems.length) * 100}%`,
                }}
              />
            </div>
            <div className="progress-text">
              {currentIndex + 1} / {dueItems.length}
            </div>

            {/* Flashcard */}
            <div
              className={`flashcard ${cardState}`}
              onClick={cardState === 'front' ? flipCard : undefined}
            >
              {cardState === 'front' ? (
                <div className="card-front">
                  <div className="card-meta">
                    <span
                      className="importance-badge"
                      style={{
                        backgroundColor: getImportanceColor(
                          currentItem.importance
                        ),
                      }}
                    >
                      {currentItem.importance}
                    </span>
                    <span className="reason-badge">
                      {getReasonText(currentItem.detectedReason)}
                    </span>
                  </div>
                  <h2 className="term">{currentItem.term}</h2>
                  <p className="hint">Click to reveal definition</p>
                </div>
              ) : (
                <div className="card-back">
                  <h3 className="term-small">{currentItem.term}</h3>
                  <p className="definition">{currentItem.definition}</p>
                  {currentItem.exampleSentence && (
                    <p className="example">
                      <em>"{currentItem.exampleSentence}"</em>
                    </p>
                  )}
                  {currentItem.sourceContext && (
                    <p className="context">
                      Context: {currentItem.sourceContext}
                    </p>
                  )}
                  <div className="mastery-info">
                    <span>Mastery: {currentItem.masteryScore}%</span>
                    <span>Reviews: {currentItem.repetitions}</span>
                  </div>
                </div>
              )}
            </div>

            {/* Quality buttons - only show after flip */}
            {cardState === 'back' && (
              <div className="quality-buttons">
                <p className="quality-prompt">How well did you know this?</p>
                <div className="buttons-row">
                  {qualityButtons.map((btn) => (
                    <button
                      key={btn.value}
                      onClick={() => handleQualitySelect(btn.value)}
                      disabled={isSubmitting}
                      className="quality-btn"
                      style={{ backgroundColor: btn.color }}
                    >
                      {btn.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  )
}
