import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import PracticePage from './PracticePage'
import * as vocabularyService from '../services/vocabularyService'

vi.mock('../lib/firebase', () => ({
  auth: {},
  db: {},
}))

vi.mock('firebase/auth', () => ({
  onAuthStateChanged: vi.fn((_auth, callback) => {
    callback({ uid: 'test-user', email: 'test@example.com' })
    return vi.fn()
  }),
  signOut: vi.fn(),
}))

vi.mock('firebase/firestore', () => ({
  doc: vi.fn(),
  getDoc: vi.fn(() => Promise.resolve({ exists: () => true, data: () => ({}) })),
  setDoc: vi.fn(),
  updateDoc: vi.fn(),
  serverTimestamp: vi.fn(),
}))

vi.mock('../services/vocabularyService', () => ({
  getDueVocabulary: vi.fn(),
  getVocabularyStats: vi.fn(),
  submitReview: vi.fn(),
}))

vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({
    user: { uid: 'test-user', email: 'test@example.com' },
    logout: vi.fn(),
  }),
}))

const mockStats = {
  totalItems: 10,
  dueNow: 3,
  mastered: 2,
  averageMastery: 45,
}

const mockVocabItems = [
  {
    id: 'vocab-1',
    userId: 'test-user',
    term: 'hello',
    definition: 'a greeting',
    exampleSentence: 'Hello, how are you?',
    sourceConversationId: 'conv-1',
    sourceTopic: 'greeting',
    sourceContext: 'student said helo',
    detectedReason: 'mispronounced' as const,
    importance: 'high' as const,
    frequency: 9,
    topicRelevance: ['greeting'],
    easeFactor: 2.5,
    interval: 1,
    repetitions: 2,
    masteryScore: 50,
    status: 'active' as const,
    nextReviewDate: { toDate: () => new Date() },
    createdAt: { toDate: () => new Date() },
    lastReviewedAt: null,
  },
  {
    id: 'vocab-2',
    userId: 'test-user',
    term: 'goodbye',
    definition: 'a farewell',
    exampleSentence: 'Goodbye, see you later!',
    sourceConversationId: 'conv-1',
    sourceTopic: 'greeting',
    sourceContext: '',
    detectedReason: 'unknown_word' as const,
    importance: 'medium' as const,
    frequency: 8,
    topicRelevance: ['greeting'],
    easeFactor: 2.5,
    interval: 0,
    repetitions: 0,
    masteryScore: 0,
    status: 'active' as const,
    nextReviewDate: { toDate: () => new Date() },
    createdAt: { toDate: () => new Date() },
    lastReviewedAt: null,
  },
]

function renderPracticePage() {
  return render(
    <MemoryRouter>
      <PracticePage />
    </MemoryRouter>
  )
}

describe('PracticePage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(vocabularyService.getVocabularyStats).mockResolvedValue(mockStats)
  })

  it('shows loading state initially', () => {
    vi.mocked(vocabularyService.getDueVocabulary).mockImplementation(
      () => new Promise(() => {}) // Never resolves
    )

    renderPracticePage()

    expect(screen.getByText('Loading vocabulary...')).toBeInTheDocument()
  })

  it('displays stats dashboard', async () => {
    vi.mocked(vocabularyService.getDueVocabulary).mockResolvedValue(mockVocabItems)

    renderPracticePage()

    await waitFor(() => {
      expect(screen.getByText('10')).toBeInTheDocument() // Total
      expect(screen.getByText('3')).toBeInTheDocument() // Due
      expect(screen.getByText('2')).toBeInTheDocument() // Mastered
      expect(screen.getByText('45%')).toBeInTheDocument() // Avg mastery
    })
  })

  it('shows empty state when no vocabulary due', async () => {
    vi.mocked(vocabularyService.getDueVocabulary).mockResolvedValue([])

    renderPracticePage()

    await waitFor(() => {
      expect(screen.getByText('No words to practice')).toBeInTheDocument()
      expect(screen.getByText('Start a Conversation')).toBeInTheDocument()
    })
  })

  it('displays flashcard with term on front', async () => {
    vi.mocked(vocabularyService.getDueVocabulary).mockResolvedValue(mockVocabItems)

    renderPracticePage()

    await waitFor(() => {
      expect(screen.getByText('hello')).toBeInTheDocument()
      expect(screen.getByText('high')).toBeInTheDocument() // importance badge
      expect(screen.getByText('Pronunciation')).toBeInTheDocument() // reason badge
    })
  })

  it('flips card to show definition on click', async () => {
    vi.mocked(vocabularyService.getDueVocabulary).mockResolvedValue(mockVocabItems)

    renderPracticePage()

    await waitFor(() => {
      expect(screen.getByText('hello')).toBeInTheDocument()
    })

    fireEvent.click(screen.getByText('hello'))

    expect(screen.getByText('a greeting')).toBeInTheDocument()
    expect(screen.getByText('"Hello, how are you?"')).toBeInTheDocument()
  })

  it('shows quality buttons after flip', async () => {
    vi.mocked(vocabularyService.getDueVocabulary).mockResolvedValue(mockVocabItems)

    renderPracticePage()

    await waitFor(() => screen.getByText('hello'))
    fireEvent.click(screen.getByText('hello'))

    expect(screen.getByText('Again')).toBeInTheDocument()
    expect(screen.getByText('Hard')).toBeInTheDocument()
    expect(screen.getByText('Good')).toBeInTheDocument()
    expect(screen.getByText('Easy')).toBeInTheDocument()
  })

  it('submits review and moves to next card', async () => {
    vi.mocked(vocabularyService.getDueVocabulary).mockResolvedValue(mockVocabItems)
    vi.mocked(vocabularyService.submitReview).mockResolvedValue(mockVocabItems[0])

    renderPracticePage()

    await waitFor(() => screen.getByText('hello'))
    fireEvent.click(screen.getByText('hello'))

    fireEvent.click(screen.getByText('Good'))

    await waitFor(() => {
      expect(vocabularyService.submitReview).toHaveBeenCalledWith(
        'test-user',
        'vocab-1',
        3, // Good = quality 3
        expect.any(Number),
        'flashcard'
      )
    })

    // Should show next card
    await waitFor(() => {
      expect(screen.getByText('goodbye')).toBeInTheDocument()
    })
  })

  it('shows session complete after last card', async () => {
    vi.mocked(vocabularyService.getDueVocabulary).mockResolvedValue([mockVocabItems[0]])
    vi.mocked(vocabularyService.submitReview).mockResolvedValue(mockVocabItems[0])

    renderPracticePage()

    await waitFor(() => screen.getByText('hello'))
    fireEvent.click(screen.getByText('hello'))
    fireEvent.click(screen.getByText('Good'))

    await waitFor(() => {
      expect(screen.getByText('Session Complete!')).toBeInTheDocument()
      expect(screen.getByText(/You reviewed/)).toBeInTheDocument()
    })
  })

  it('shows progress indicator', async () => {
    vi.mocked(vocabularyService.getDueVocabulary).mockResolvedValue(mockVocabItems)

    renderPracticePage()

    await waitFor(() => {
      expect(screen.getByText('1 / 2')).toBeInTheDocument()
    })
  })

  it('has navigation links', async () => {
    vi.mocked(vocabularyService.getDueVocabulary).mockResolvedValue([])

    renderPracticePage()

    await waitFor(() => {
      expect(screen.getByRole('link', { name: /back to tutor/i })).toBeInTheDocument()
      expect(screen.getByRole('link', { name: /history/i })).toBeInTheDocument()
    })
  })

  it('shows mastery info on card back', async () => {
    vi.mocked(vocabularyService.getDueVocabulary).mockResolvedValue(mockVocabItems)

    renderPracticePage()

    await waitFor(() => screen.getByText('hello'))
    fireEvent.click(screen.getByText('hello'))

    expect(screen.getByText('Mastery: 50%')).toBeInTheDocument()
    expect(screen.getByText('Reviews: 2')).toBeInTheDocument()
  })

  it('shows context when available', async () => {
    vi.mocked(vocabularyService.getDueVocabulary).mockResolvedValue(mockVocabItems)

    renderPracticePage()

    await waitFor(() => screen.getByText('hello'))
    fireEvent.click(screen.getByText('hello'))

    expect(screen.getByText('Context: student said helo')).toBeInTheDocument()
  })

  it('shows error state when loading fails', async () => {
    vi.mocked(vocabularyService.getDueVocabulary).mockRejectedValue(
      new Error('Network error')
    )

    renderPracticePage()

    await waitFor(() => {
      expect(screen.getByText(/Failed to load vocabulary/)).toBeInTheDocument()
      expect(screen.getByText('Try Again')).toBeInTheDocument()
    })
  })
})
