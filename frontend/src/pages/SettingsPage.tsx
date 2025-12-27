import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import { getProfile, updateProfile } from '../services/profileService'
import { getCreditSummary, type CreditSummary } from '../services/creditService'
import { formatCredits, formatTokens, formatDuration } from '../utils/creditCalculator'
import type { StudentProfile } from '../services/profileService'
import './SettingsPage.css'

// OpenAI Realtime API uses approximately 100 audio tokens per second
const AUDIO_TOKENS_PER_SECOND = 100
// 1 credit = $0.001 (1/10 of a cent)
const CREDIT_TO_DOLLAR = 0.001

function audioTokensToSeconds(tokens: number): number {
  return Math.round(tokens / AUDIO_TOKENS_PER_SECOND)
}

function creditsToDollar(credits: number): string {
  const dollars = credits * CREDIT_TO_DOLLAR
  if (dollars === 0) return '$0.00'
  if (dollars < 0.01) return `<$0.01`
  return `$${dollars.toFixed(2)}`
}

export default function SettingsPage() {
  const { user } = useAuth()
  const navigate = useNavigate()

  const [profile, setProfile] = useState<StudentProfile>({
    level: 'beginner',
    age_group: 'child',
    interests: [],
    gamification_level: 0.8,
    custom_instructions: null,
    input_mode: 'ptt',
  })
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState(false)
  const [newInterest, setNewInterest] = useState('')
  const [inputModeAccordionOpen, setInputModeAccordionOpen] = useState(false)
  const [vadAccordionOpen, setVadAccordionOpen] = useState(false)
  const [creditsAccordionOpen, setCreditsAccordionOpen] = useState(false)
  const [creditSummary, setCreditSummary] = useState<CreditSummary | null>(null)
  const [loadingCredits, setLoadingCredits] = useState(false)

  // Load profile on mount
  useEffect(() => {
    if (user) {
      loadProfile()
      loadCreditSummary()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user])

  const loadProfile = async () => {
    try {
      setLoading(true)
      setError('')
      const token = await user?.getIdToken()
      if (!token) {
        setError('Not authenticated')
        return
      }

      const data = await getProfile(token)
      setProfile(data)
    } catch (err) {
      console.error('Failed to load profile:', err)
      setError('Failed to load profile')
    } finally {
      setLoading(false)
    }
  }

  const loadCreditSummary = async () => {
    if (!user) return

    try {
      setLoadingCredits(true)
      const token = await user.getIdToken()
      if (!token) return

      const data = await getCreditSummary(token)
      setCreditSummary(data)
    } catch (err) {
      console.error('Failed to load credit summary:', err)
    } finally {
      setLoadingCredits(false)
    }
  }

  const handleSave = async () => {
    try {
      setSaving(true)
      setError('')
      setSuccess(false)

      const token = await user?.getIdToken()
      if (!token) {
        setError('Not authenticated')
        return
      }

      await updateProfile(token, profile)
      setSuccess(true)
      setTimeout(() => setSuccess(false), 3000)
    } catch (err) {
      console.error('Failed to save profile:', err)
      setError('Failed to save profile')
    } finally {
      setSaving(false)
    }
  }

  const handleAddInterest = () => {
    if (newInterest.trim() && !profile.interests.includes(newInterest.trim())) {
      setProfile({
        ...profile,
        interests: [...profile.interests, newInterest.trim()],
      })
      setNewInterest('')
    }
  }

  const handleRemoveInterest = (interest: string) => {
    setProfile({
      ...profile,
      interests: profile.interests.filter((i) => i !== interest),
    })
  }

  if (loading) {
    return (
      <div className="settings-page">
        <div className="loading">Loading profile...</div>
      </div>
    )
  }

  return (
    <div className="settings-page">
      <div className="settings-header">
        <button className="back-button" onClick={() => navigate('/')}>
          ← Back
        </button>
        <h1>Settings</h1>
        <div className="user-info">
          <span>{user?.email}</span>
        </div>
      </div>

      <div className="settings-content">
        <div className="settings-section">
          <h2>Student Profile</h2>

          {error && <div className="error-message">{error}</div>}
          {success && <div className="success-message">Profile saved successfully!</div>}

          {/* Level */}
          <div className="form-group">
            <label htmlFor="level">English Level</label>
            <select
              id="level"
              value={profile.level}
              onChange={(e) =>
                setProfile({
                  ...profile,
                  level: e.target.value as StudentProfile['level'],
                })
              }
            >
              <option value="beginner">Beginner - Learning basic words and phrases</option>
              <option value="elementary">Elementary - Can form simple sentences</option>
              <option value="intermediate">Intermediate - Comfortable with conversations</option>
            </select>
          </div>

          {/* Age Group */}
          <div className="form-group">
            <label>Age Group</label>
            <div className="radio-group">
              <label className="radio-option">
                <input
                  type="radio"
                  name="age_group"
                  value="child"
                  checked={profile.age_group === 'child'}
                  onChange={(e) =>
                    setProfile({
                      ...profile,
                      age_group: e.target.value as StudentProfile['age_group'],
                    })
                  }
                />
                <span>Child (6-12 years)</span>
              </label>
              <label className="radio-option">
                <input
                  type="radio"
                  name="age_group"
                  value="teen"
                  checked={profile.age_group === 'teen'}
                  onChange={(e) =>
                    setProfile({
                      ...profile,
                      age_group: e.target.value as StudentProfile['age_group'],
                    })
                  }
                />
                <span>Teen (13-17 years)</span>
              </label>
              <label className="radio-option">
                <input
                  type="radio"
                  name="age_group"
                  value="adult"
                  checked={profile.age_group === 'adult'}
                  onChange={(e) =>
                    setProfile({
                      ...profile,
                      age_group: e.target.value as StudentProfile['age_group'],
                    })
                  }
                />
                <span>Adult (18+ years)</span>
              </label>
            </div>
          </div>

          {/* Interests */}
          <div className="form-group">
            <label htmlFor="interests">Interests</label>
            <div className="interests-input">
              <input
                type="text"
                id="interests"
                value={newInterest}
                onChange={(e) => setNewInterest(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleAddInterest()}
                placeholder="e.g., dragons, cars, music"
              />
              <button type="button" onClick={handleAddInterest}>
                Add
              </button>
            </div>
            <div className="interests-chips">
              {profile.interests.map((interest) => (
                <span key={interest} className="interest-chip">
                  {interest}
                  <button onClick={() => handleRemoveInterest(interest)}>×</button>
                </span>
              ))}
            </div>
          </div>

          {/* Gamification Level */}
          <div className="form-group">
            <label htmlFor="gamification">
              Gamification Level: {Math.round(profile.gamification_level * 100)}%
            </label>
            <input
              type="range"
              id="gamification"
              min="0"
              max="100"
              value={profile.gamification_level * 100}
              onChange={(e) =>
                setProfile({
                  ...profile,
                  gamification_level: parseInt(e.target.value) / 100,
                })
              }
            />
            <div className="range-labels">
              <span>Professional</span>
              <span>Playful</span>
              <span>Full Game Mode</span>
            </div>
            <p className="help-text">
              {profile.gamification_level > 0.7
                ? 'High gamification - Lessons will be very playful with fun games'
                : profile.gamification_level > 0.4
                  ? 'Medium gamification - Balanced with occasional mini-challenges'
                  : 'Low gamification - Professional and focused on practical learning'}
            </p>
          </div>

          {/* Custom Instructions */}
          <div className="form-group">
            <label htmlFor="custom-instructions">
              Custom Instructions (optional, advanced)
            </label>
            <textarea
              id="custom-instructions"
              value={profile.custom_instructions || ''}
              onChange={(e) =>
                setProfile({
                  ...profile,
                  custom_instructions: e.target.value || null,
                })
              }
              placeholder="e.g., Focus on pronunciation, Be more patient with mistakes"
              rows={4}
            />
            <p className="help-text">
              These instructions will apply to all topics. For topic-specific instructions,
              use the Topics page.
            </p>
          </div>

          {/* Input Mode Selection (Accordion) */}
          <div className="accordion-section">
            <button
              type="button"
              className={`accordion-header ${inputModeAccordionOpen ? 'open' : ''}`}
              onClick={() => setInputModeAccordionOpen(!inputModeAccordionOpen)}
            >
              <span className="accordion-title">🎙️ Input Mode</span>
              <span className="accordion-icon">{inputModeAccordionOpen ? '−' : '+'}</span>
            </button>

            {inputModeAccordionOpen && (
              <div className="accordion-content">
                <p className="accordion-description">
                  Choose how you want to talk to the tutor during conversations.
                </p>

                <div className="input-mode-options">
                  <label className={`mode-option ${profile.input_mode === 'ptt' ? 'selected' : ''}`}>
                    <input
                      type="radio"
                      name="inputMode"
                      value="ptt"
                      checked={profile.input_mode === 'ptt'}
                      onChange={(e) =>
                        setProfile({
                          ...profile,
                          input_mode: e.target.value as 'ptt' | 'vad',
                        })
                      }
                    />
                    <div className="mode-option-content">
                      <strong>🎤 Hold-to-talk (Push-to-Talk)</strong>
                      <p>Push-to-talk keeps audio clean. Hold Space to speak.</p>
                    </div>
                  </label>

                  <label className={`mode-option ${profile.input_mode === 'vad' ? 'selected' : ''}`}>
                    <input
                      type="radio"
                      name="inputMode"
                      value="vad"
                      checked={profile.input_mode === 'vad'}
                      onChange={(e) =>
                        setProfile({
                          ...profile,
                          input_mode: e.target.value as 'ptt' | 'vad',
                        })
                      }
                    />
                    <div className="mode-option-content">
                      <strong>🎙️ Voice Detection</strong>
                      <p>Hands-free mode works best in a quiet room.</p>
                    </div>
                  </label>
                </div>

                <p className="setting-note">
                  This setting applies to all conversations. You can change it anytime.
                </p>
              </div>
            )}
          </div>

          {/* Advanced Voice Detection Settings (Accordion) */}
          <div className="accordion-section">
            <button
              type="button"
              className={`accordion-header ${vadAccordionOpen ? 'open' : ''}`}
              onClick={() => setVadAccordionOpen(!vadAccordionOpen)}
            >
              <span className="accordion-title">⚙️ Advanced Voice Detection Settings</span>
              <span className="accordion-icon">{vadAccordionOpen ? '−' : '+'}</span>
            </button>

            {vadAccordionOpen && (
              <div className="accordion-content">
                <p className="accordion-description">
                  These settings control how the voice detection works when using Voice Detection mode.
                  They don't affect Push-to-Talk mode.
                </p>

                <div className="form-group">
                  <label htmlFor="vad-threshold">
                    Voice Detection Sensitivity: {Math.round((profile.vad_threshold ?? 0) * 100)}%
                  </label>
                  <input
                    type="range"
                    id="vad-threshold"
                    min="0"
                    max="100"
                    value={(profile.vad_threshold ?? 0) * 100}
                    onChange={(e) =>
                      setProfile({
                        ...profile,
                        vad_threshold: parseInt(e.target.value) / 100,
                      })
                    }
                  />
                  <div className="range-labels">
                    <span>Less Sensitive</span>
                    <span>Balanced</span>
                    <span>Very Sensitive</span>
                  </div>
                  <p className="help-text">
                    Higher sensitivity picks up quieter speech but may trigger on background noise.
                  </p>
                </div>

                <div className="form-group">
                  <label htmlFor="vad-silence">
                    Silence Duration: {profile.vad_silence_duration_ms ?? 0}ms
                  </label>
                  <input
                    type="range"
                    id="vad-silence"
                    min="200"
                    max="2000"
                    step="100"
                    value={profile.vad_silence_duration_ms ?? 0}
                    onChange={(e) =>
                      setProfile({
                        ...profile,
                        vad_silence_duration_ms: parseInt(e.target.value),
                      })
                    }
                  />
                  <div className="range-labels">
                    <span>Quick (200ms)</span>
                    <span>Normal</span>
                    <span>Patient (2s)</span>
                  </div>
                  <p className="help-text">
                    How long to wait after you stop speaking before ending your turn.
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* Credit Usage Accordion */}
          <div className="accordion-section">
            <button
              type="button"
              className={`accordion-header ${creditsAccordionOpen ? 'open' : ''}`}
              onClick={() => setCreditsAccordionOpen(!creditsAccordionOpen)}
            >
              <span className="accordion-title">💰 Credit Usage</span>
              <span className="accordion-icon">{creditsAccordionOpen ? '−' : '+'}</span>
            </button>

            {creditsAccordionOpen && (
              <div className="accordion-content">
                {loadingCredits ? (
                  <div className="loading-credits">Loading usage data...</div>
                ) : creditSummary ? (
                  <div className="credit-summary">
                    <div className="credit-stats-grid">
                      <div className="credit-stat">
                        <span className="stat-label">Total Credits</span>
                        <span className="stat-value">
                          {formatCredits(creditSummary.total_credits)}
                          <span className="stat-dollar"> ({creditsToDollar(creditSummary.total_credits)})</span>
                        </span>
                      </div>
                      <div className="credit-stat">
                        <span className="stat-label">Total Conversations</span>
                        <span className="stat-value">{creditSummary.total_conversations}</span>
                      </div>
                      <div className="credit-stat">
                        <span className="stat-label">Total Tokens</span>
                        <span className="stat-value">{formatTokens(creditSummary.total_tokens)}</span>
                      </div>
                      <div className="credit-stat">
                        <span className="stat-label">Avg per Conversation</span>
                        <span className="stat-value">
                          {formatCredits(creditSummary.average_credits_per_conversation)}
                          <span className="stat-dollar"> ({creditsToDollar(creditSummary.average_credits_per_conversation)})</span>
                        </span>
                      </div>
                    </div>
                    <div className="credit-details">
                      <div className="credit-detail">
                        <span>🎤 You Spoke:</span>
                        <span>{formatDuration(audioTokensToSeconds(creditSummary.total_input_audio_tokens))}</span>
                      </div>
                      <div className="credit-detail">
                        <span>🔊 AI Spoke:</span>
                        <span>{formatDuration(audioTokensToSeconds(creditSummary.total_output_audio_tokens))}</span>
                      </div>
                      <div className="credit-detail">
                        <span>⏱️ Total Audio:</span>
                        <span>{formatDuration(audioTokensToSeconds(creditSummary.total_input_audio_tokens + creditSummary.total_output_audio_tokens))}</span>
                      </div>
                      <div className="credit-detail">
                        <span>🔧 Function Calls:</span>
                        <span>{creditSummary.total_function_calls}</span>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="no-credits">No usage data available yet</div>
                )}
              </div>
            )}
          </div>

          <div className="form-actions">
            <button
              className="save-button"
              onClick={handleSave}
              disabled={saving}
            >
              {saving ? 'Saving...' : 'Save Profile'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
