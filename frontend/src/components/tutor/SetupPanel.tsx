import type { VocabularyStats } from '../../services/vocabularyService'

export interface Topic {
  id: string
  name: string
  description: string
}

export interface SetupPanelProps {
  topics: Topic[]
  selectedTopic: string
  onTopicChange: (topic: string) => void
  inputMode: 'vad' | 'ptt'
  onModeChange: (mode: 'vad' | 'ptt') => void
  isConnected: boolean
  isConnecting: boolean
  onConnect: () => void
  vocabStats: VocabularyStats | null
}

export function SetupPanel({
  topics,
  selectedTopic,
  onTopicChange,
  inputMode,
  onModeChange,
  isConnected,
  isConnecting,
  onConnect,
}: SetupPanelProps) {
  return (
    <section className="setup-panel">
      <div className="panel-card topic-card">
        <div className="panel-title">Topic</div>
        <div className="topic-selector">
          <label htmlFor="topic">Choose a topic</label>
          <select
            id="topic"
            value={selectedTopic}
            onChange={(e) => onTopicChange(e.target.value)}
            disabled={isConnected}
          >
            {topics.map(topic => (
              <option key={topic.id} value={topic.id}>
                {topic.name} - {topic.description}
              </option>
            ))}
          </select>
        </div>
      </div>

      {!isConnected && (
        <div className="panel-card mode-card">
          <div className="panel-title">Input Mode</div>
          <div className="mode-primary">
            <button
              className={`mode-chip ${inputMode === 'ptt' ? 'active' : ''}`}
              onClick={() => onModeChange('ptt')}
              disabled={isConnecting}
            >
              🎤 Hold-to-talk
            </button>
            <span className="mode-tag">Default</span>
          </div>
          <button
            className={`mode-link ${inputMode === 'vad' ? 'active' : ''}`}
            onClick={() => onModeChange(inputMode === 'vad' ? 'ptt' : 'vad')}
            disabled={isConnecting}
          >
            {inputMode === 'vad' ? 'Disable voice detection' : 'Enable voice detection'}
          </button>
          <p className="mode-hint">
            {inputMode === 'vad'
              ? 'Hands-free mode works best in a quiet room.'
              : 'Push-to-talk keeps audio clean. Hold Space to speak.'}
          </p>
        </div>
      )}

      <div className="panel-card session-card">
        <div className={`status-pill ${isConnected ? 'connected' : 'disconnected'}`}>
          {isConnected ? 'Live session' : 'Not connected'}
        </div>
        <p className="status-text">
          {isConnected
            ? 'You are connected. Speak when you are ready.'
            : 'Pick a topic and start a new session.'}
        </p>
        <div className="session-actions">
          {!isConnected ? (
            <button onClick={onConnect} disabled={isConnecting} className="connect-btn">
              {isConnecting ? 'Connecting...' : 'Start Conversation'}
            </button>
          ) : (
            <div className="session-live-note">Session running.</div>
          )}
        </div>
      </div>
    </section>
  )
}
