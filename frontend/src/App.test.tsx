import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import App from './App'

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

describe('App', () => {
  beforeEach(() => {
    mockFetch.mockReset()
    // Default mock for topics endpoint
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

  it('renders header with title', async () => {
    render(<App />)
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('English Tutor')
  })

  it('renders start conversation button', () => {
    render(<App />)
    expect(screen.getByRole('button', { name: /start conversation/i })).toBeInTheDocument()
  })

  it('shows not connected status initially', () => {
    render(<App />)
    expect(screen.getByText(/not connected/i)).toBeInTheDocument()
  })

  it('renders topic dropdown', () => {
    render(<App />)
    expect(screen.getByLabelText(/choose a topic/i)).toBeInTheDocument()
  })

  it('fetches topics on mount', async () => {
    render(<App />)

    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledWith('/api/topics')
    })
  })

  it('displays fetched topics in dropdown', async () => {
    render(<App />)

    await waitFor(() => {
      expect(screen.getByText(/Greetings - Learn to say hello/)).toBeInTheDocument()
    })
  })
})
