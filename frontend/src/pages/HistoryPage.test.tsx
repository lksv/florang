import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import HistoryPage from './HistoryPage'
import * as conversationService from '../services/conversationService'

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

vi.mock('../services/conversationService', () => ({
  getUserConversations: vi.fn(),
  getConversationMessages: vi.fn(),
}))

vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({
    user: { uid: 'test-user', email: 'test@example.com' },
    logout: vi.fn(),
  }),
}))

function renderHistoryPage() {
  return render(
    <MemoryRouter>
      <HistoryPage />
    </MemoryRouter>
  )
}

describe('HistoryPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('shows loading state initially', () => {
    vi.mocked(conversationService.getUserConversations).mockImplementation(
      () => new Promise(() => {}) // Never resolves
    )

    renderHistoryPage()

    expect(screen.getByText('Loading conversations...')).toBeInTheDocument()
  })

  it('shows empty state when no conversations', async () => {
    vi.mocked(conversationService.getUserConversations).mockResolvedValue([])

    renderHistoryPage()

    await waitFor(() => {
      expect(screen.getByText('No conversations yet.')).toBeInTheDocument()
    })
  })

  it('displays conversations list', async () => {
    const mockConversations = [
      {
        id: 'conv-1',
        userId: 'test-user',
        topic: 'greeting',
        difficulty: 'beginner',
        voice: 'shimmer',
        startedAt: { toDate: () => new Date('2024-01-15T10:00:00Z') },
        endedAt: null,
        durationMs: 300000,
        messageCount: 10,
        userMessageCount: 5,
        assistantMessageCount: 5,
        status: 'completed' as const,
        errorMessage: null,
      },
    ]

    vi.mocked(conversationService.getUserConversations).mockResolvedValue(mockConversations)

    renderHistoryPage()

    await waitFor(() => {
      expect(screen.getByText('Greetings')).toBeInTheDocument()
      expect(screen.getByText('10 messages')).toBeInTheDocument()
      expect(screen.getByText('completed')).toBeInTheDocument()
    })
  })

  it('expands conversation to show messages', async () => {
    const mockConversations = [
      {
        id: 'conv-1',
        userId: 'test-user',
        topic: 'greeting',
        difficulty: 'beginner',
        voice: 'shimmer',
        startedAt: { toDate: () => new Date('2024-01-15T10:00:00Z') },
        endedAt: null,
        durationMs: 60000,
        messageCount: 2,
        userMessageCount: 1,
        assistantMessageCount: 1,
        status: 'completed' as const,
        errorMessage: null,
      },
    ]

    const mockMessages = [
      { id: 'msg-1', role: 'user' as const, text: 'Hello', timestamp: { toDate: () => new Date() }, order: 1 },
      { id: 'msg-2', role: 'assistant' as const, text: 'Hi there!', timestamp: { toDate: () => new Date() }, order: 2 },
    ]

    vi.mocked(conversationService.getUserConversations).mockResolvedValue(mockConversations)
    vi.mocked(conversationService.getConversationMessages).mockResolvedValue(mockMessages)

    renderHistoryPage()

    await waitFor(() => {
      expect(screen.getByText('Greetings')).toBeInTheDocument()
    })

    // Click to expand
    fireEvent.click(screen.getByText('Greetings'))

    await waitFor(() => {
      expect(screen.getByText('Hello')).toBeInTheDocument()
      expect(screen.getByText('Hi there!')).toBeInTheDocument()
    })
  })

  it('shows error state when loading fails', async () => {
    vi.mocked(conversationService.getUserConversations).mockRejectedValue(
      new Error('Network error')
    )

    renderHistoryPage()

    await waitFor(() => {
      expect(screen.getByText(/Failed to load/)).toBeInTheDocument()
    })
  })

  it('has back link to tutor page', async () => {
    vi.mocked(conversationService.getUserConversations).mockResolvedValue([])

    renderHistoryPage()

    await waitFor(() => {
      expect(screen.getByRole('link', { name: /back to tutor/i })).toBeInTheDocument()
    })
  })

  it('shows start conversation link when empty', async () => {
    vi.mocked(conversationService.getUserConversations).mockResolvedValue([])

    renderHistoryPage()

    await waitFor(() => {
      expect(screen.getByRole('link', { name: /start your first conversation/i })).toBeInTheDocument()
    })
  })

  it('formats duration correctly', async () => {
    const mockConversations = [
      {
        id: 'conv-1',
        userId: 'test-user',
        topic: 'greeting',
        difficulty: 'beginner',
        voice: 'shimmer',
        startedAt: { toDate: () => new Date() },
        endedAt: null,
        durationMs: 125000, // 2m 5s
        messageCount: 5,
        userMessageCount: 2,
        assistantMessageCount: 3,
        status: 'completed' as const,
        errorMessage: null,
      },
    ]

    vi.mocked(conversationService.getUserConversations).mockResolvedValue(mockConversations)

    renderHistoryPage()

    await waitFor(() => {
      expect(screen.getByText('2m 5s')).toBeInTheDocument()
    })
  })
})
