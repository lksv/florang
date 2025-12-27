import { Link } from 'react-router-dom'
import type { VocabularyStats } from '../services/vocabularyService'

export interface AppHeaderProps {
  onLogout: () => void
  showBackToTopics?: boolean
  onBackToTopics?: () => void
  vocabStats?: VocabularyStats | null
  userEmail?: string | null
}

export function AppHeader({
  onLogout,
  showBackToTopics = false,
  onBackToTopics,
  vocabStats,
  userEmail,
}: AppHeaderProps) {
  return (
    <header className="header">
      <div className="header-left">
        <Link to="/" className="logo-link">
          <h1>Florang</h1>
        </Link>
      </div>
      <div className="header-right">
        {showBackToTopics && onBackToTopics && (
          <button onClick={onBackToTopics} className="back-to-topics-btn">
            ← Back to Topics
          </button>
        )}
        <Link to="/topics" className="nav-link">Manage Topics</Link>
        <Link to="/practice" className="practice-link">
          Practice
          {vocabStats && vocabStats.dueNow > 0 && (
            <span className="due-badge">{vocabStats.dueNow}</span>
          )}
        </Link>
        <Link to="/vocabulary" className="nav-link">Vocabulary</Link>
        <Link to="/history" className="nav-link">History</Link>
        <Link to="/settings" className="nav-link">Settings</Link>
        {userEmail && <span className="user-email">{userEmail}</span>}
        <button onClick={onLogout} className="logout-btn">
          Sign Out
        </button>
      </div>
    </header>
  )
}
