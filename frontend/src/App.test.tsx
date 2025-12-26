import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import App from './App'
import { AuthProvider } from './contexts/AuthContext'

// Mock firebase
vi.mock('./lib/firebase', () => ({
  auth: {
    onAuthStateChanged: vi.fn((callback) => {
      callback(null)
      return vi.fn()
    }),
  },
  db: {},
}))

vi.mock('firebase/auth', () => ({
  onAuthStateChanged: vi.fn((_auth, callback) => {
    callback(null)
    return vi.fn()
  }),
  signInWithEmailAndPassword: vi.fn(),
  createUserWithEmailAndPassword: vi.fn(),
  signInWithPopup: vi.fn(),
  GoogleAuthProvider: vi.fn(),
  signOut: vi.fn(),
}))

vi.mock('firebase/firestore', () => ({
  doc: vi.fn(),
  getDoc: vi.fn(),
  setDoc: vi.fn(),
  updateDoc: vi.fn(),
  serverTimestamp: vi.fn(),
}))

// Mock fetch globally
const mockFetch = vi.fn()
global.fetch = mockFetch

// Mock RTCPeerConnection
vi.stubGlobal('RTCPeerConnection', vi.fn(() => ({
  createOffer: vi.fn(),
  setLocalDescription: vi.fn(),
  setRemoteDescription: vi.fn(),
  addTrack: vi.fn(),
  createDataChannel: vi.fn(() => ({
    addEventListener: vi.fn(),
  })),
  addEventListener: vi.fn(),
  close: vi.fn(),
})))

// Mock navigator.mediaDevices
vi.stubGlobal('navigator', {
  ...navigator,
  mediaDevices: {
    getUserMedia: vi.fn(() => Promise.resolve({
      getTracks: () => [{ kind: 'audio' }],
    })),
  },
})

function renderWithProviders(
  ui: React.ReactElement,
  { route = '/' } = {}
) {
  return render(
    <MemoryRouter initialEntries={[route]}>
      <AuthProvider>
        {ui}
      </AuthProvider>
    </MemoryRouter>
  )
}

describe('App', () => {
  beforeEach(() => {
    mockFetch.mockReset()
    mockFetch.mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({
        topics: [
          { id: 'greeting', name: 'Greetings', description: 'Learn to say hello' },
          { id: 'colors', name: 'Colors', description: 'Learn color names' },
        ],
        difficulties: [
          { id: 'beginner', name: 'Beginner', description: 'For beginners' },
        ],
      }),
    })
  })

  it('redirects to login when not authenticated', async () => {
    renderWithProviders(<App />)

    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Welcome to Florang')
    })
  })

  it('shows sign in form on login page', async () => {
    renderWithProviders(<App />, { route: '/login' })

    await waitFor(() => {
      expect(screen.getByText(/sign in to continue/i)).toBeInTheDocument()
    })
  })

  it('shows sign up form on signup page', async () => {
    renderWithProviders(<App />, { route: '/signup' })

    await waitFor(() => {
      expect(screen.getByText(/create an account/i)).toBeInTheDocument()
    })
  })

  it('shows Google sign in button on login page', async () => {
    renderWithProviders(<App />, { route: '/login' })

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /continue with google/i })).toBeInTheDocument()
    })
  })

  it('has link to sign up from login page', async () => {
    renderWithProviders(<App />, { route: '/login' })

    await waitFor(() => {
      expect(screen.getByRole('link', { name: /sign up/i })).toBeInTheDocument()
    })
  })

  it('has link to login from sign up page', async () => {
    renderWithProviders(<App />, { route: '/signup' })

    await waitFor(() => {
      expect(screen.getByRole('link', { name: /sign in/i })).toBeInTheDocument()
    })
  })
})
