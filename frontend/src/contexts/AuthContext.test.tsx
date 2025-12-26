import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, act } from '@testing-library/react'
import { AuthProvider, useAuth } from './AuthContext'
import * as firebaseAuth from 'firebase/auth'

vi.mock('../lib/firebase', () => ({
  auth: {},
  db: {},
}))

vi.mock('firebase/auth', () => ({
  onAuthStateChanged: vi.fn(),
  signInWithEmailAndPassword: vi.fn(),
  createUserWithEmailAndPassword: vi.fn(),
  signInWithPopup: vi.fn(),
  GoogleAuthProvider: vi.fn(),
  signOut: vi.fn(),
}))

vi.mock('firebase/firestore', () => ({
  doc: vi.fn(),
  getDoc: vi.fn(() => Promise.resolve({ exists: () => false })),
  setDoc: vi.fn(() => Promise.resolve()),
  updateDoc: vi.fn(() => Promise.resolve()),
  serverTimestamp: vi.fn(),
}))

function TestComponent() {
  const { user, loading } = useAuth()
  return (
    <div>
      <span data-testid="loading">{loading ? 'loading' : 'done'}</span>
      <span data-testid="user">{user ? user.email : 'no-user'}</span>
    </div>
  )
}

describe('AuthContext', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('provides loading state initially', async () => {
    let authCallback: ((user: unknown) => void) | null = null
    vi.mocked(firebaseAuth.onAuthStateChanged).mockImplementation((_auth, callback) => {
      authCallback = callback as (user: unknown) => void
      return vi.fn()
    })

    render(
      <AuthProvider>
        <TestComponent />
      </AuthProvider>
    )

    expect(screen.getByTestId('loading')).toHaveTextContent('loading')

    await act(async () => {
      authCallback?.(null)
    })

    await waitFor(() => {
      expect(screen.getByTestId('loading')).toHaveTextContent('done')
    })
  })

  it('provides user when authenticated', async () => {
    const mockUser = { email: 'test@example.com', uid: 'test-uid' }

    vi.mocked(firebaseAuth.onAuthStateChanged).mockImplementation((_auth, callback) => {
      (callback as (user: unknown) => void)(mockUser)
      return vi.fn()
    })

    render(
      <AuthProvider>
        <TestComponent />
      </AuthProvider>
    )

    await waitFor(() => {
      expect(screen.getByTestId('user')).toHaveTextContent('test@example.com')
    })
  })

  it('provides null user when not authenticated', async () => {
    vi.mocked(firebaseAuth.onAuthStateChanged).mockImplementation((_auth, callback) => {
      (callback as (user: unknown) => void)(null)
      return vi.fn()
    })

    render(
      <AuthProvider>
        <TestComponent />
      </AuthProvider>
    )

    await waitFor(() => {
      expect(screen.getByTestId('user')).toHaveTextContent('no-user')
    })
  })

  it('throws error when useAuth is used outside AuthProvider', () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {})

    expect(() => {
      render(<TestComponent />)
    }).toThrow('useAuth must be used within an AuthProvider')

    consoleSpy.mockRestore()
  })
})
