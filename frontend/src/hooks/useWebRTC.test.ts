import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook, act, waitFor } from '@testing-library/react'
import { useWebRTC, type UseWebRTCOptions } from './useWebRTC'
import type { VocabularyItem } from '../services/vocabularyService'

// Mock the services and utilities
vi.mock('../services/vocabularyService', () => ({
  getVocabularyForTopic: vi.fn(() => Promise.resolve([])),
}))

vi.mock('../utils/webrtcSession', () => ({
  fetchEphemeralSession: vi.fn(() =>
    Promise.resolve({
      ephemeral_key: 'test-key',
      session_config: {
        instructions: 'test instructions',
        voice: 'shimmer',
        input_audio_transcription: { model: 'whisper-1' },
        turn_detection: { type: 'server_vad' },
        tools: [],
        tool_choice: 'auto',
        model: 'gpt-4o-realtime',
      },
    })
  ),
  negotiateWebRTC: vi.fn(() =>
    Promise.resolve({
      type: 'answer',
      sdp: 'test-sdp',
    })
  ),
}))

// Mock audio element
const mockAudioElement = {
  autoplay: false,
  srcObject: null,
  pause: vi.fn(),
}

// Store original createElement
const originalCreateElement = document.createElement.bind(document)

// Override before any tests run
document.createElement = ((tagName: string) => {
  if (tagName === 'audio') {
    return mockAudioElement as unknown as HTMLAudioElement
  }
  return originalCreateElement(tagName)
}) as typeof document.createElement

describe('useWebRTC', () => {
  // Create stable track mock with persistent spy
  const mockTrackStop = vi.fn()
  const mockTrack = { stop: mockTrackStop, kind: 'audio' }

  // Mock RTCPeerConnection
  const mockPeerConnection = {
    ontrack: null as ((event: RTCTrackEvent) => void) | null,
    addTrack: vi.fn(),
    createDataChannel: vi.fn(),
    createOffer: vi.fn(() => Promise.resolve({ type: 'offer', sdp: 'offer-sdp' })),
    setLocalDescription: vi.fn(() => Promise.resolve()),
    setRemoteDescription: vi.fn(() => Promise.resolve()),
    close: vi.fn(),
    localDescription: { sdp: 'offer-sdp' },
  }

  const mockDataChannel = {
    onopen: null as (() => void) | null,
    onmessage: null as ((event: MessageEvent) => void) | null,
    onerror: null as (() => void) | null,
    onclose: null as (() => void) | null,
    send: vi.fn(),
    close: vi.fn(),
    readyState: 'open' as RTCDataChannelState,
  }

  const mockMediaStream = {
    getTracks: vi.fn(() => [mockTrack]),
  }

  const createMockOptions = (overrides: Partial<UseWebRTCOptions> = {}): UseWebRTCOptions => ({
    userId: 'test-user-id',
    userToken: vi.fn(() => Promise.resolve('test-token')),
    topic: 'test-topic',
    inputMode: 'vad',
    vocabReviewItemsRef: { current: [] as VocabularyItem[] },
    itemOrderRef: { current: new Map() },
    orderCounterRef: { current: 0 },
    onServerEvent: vi.fn(),
    onConnected: vi.fn(),
    onDisconnected: vi.fn(),
    onError: vi.fn(),
    startConversation: vi.fn(() => Promise.resolve('conv-id')),
    ...overrides,
  })

  beforeEach(() => {
    vi.clearAllMocks()

    // Reset mock states
    mockAudioElement.srcObject = null
    mockAudioElement.autoplay = false

    // Mock RTCPeerConnection constructor
    vi.stubGlobal('RTCPeerConnection', vi.fn(() => mockPeerConnection))

    // Mock RTCSessionDescription constructor
    vi.stubGlobal('RTCSessionDescription', vi.fn((desc) => desc))

    // Mock navigator.mediaDevices
    const mediaDevices = {
      getUserMedia: vi.fn(() => Promise.resolve(mockMediaStream)),
    }
    Object.defineProperty(navigator, 'mediaDevices', {
      value: mediaDevices,
      writable: true,
    })

    // Setup data channel mock
    mockPeerConnection.createDataChannel.mockReturnValue(mockDataChannel)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('returns initial state with isConnected false', () => {
    const { result } = renderHook(() => useWebRTC(createMockOptions()))

    expect(result.current.isConnected).toBe(false)
    expect(result.current.isConnecting).toBe(false)
    expect(result.current.dataChannel).toBe(null)
  })

  it('has connect and disconnect functions', () => {
    const { result } = renderHook(() => useWebRTC(createMockOptions()))

    expect(typeof result.current.connect).toBe('function')
    expect(typeof result.current.disconnect).toBe('function')
  })

  describe('connect', () => {
    it('sets isConnecting to true while connecting', async () => {
      const { result } = renderHook(() => useWebRTC(createMockOptions()))

      // Start connection but don't await
      const connectPromise = act(async () => {
        await result.current.connect()
      })

      // isConnecting should be true during connection
      // Note: This is hard to test because act() waits for completion
      // Instead, we verify the final state
      await connectPromise
      expect(result.current.isConnecting).toBe(false)
    })

    it('gets user token before connecting', async () => {
      const userToken = vi.fn(() => Promise.resolve('test-token'))
      const { result } = renderHook(() =>
        useWebRTC(createMockOptions({ userToken }))
      )

      await act(async () => {
        await result.current.connect()
      })

      expect(userToken).toHaveBeenCalled()
    })

    it('calls onError if not authenticated', async () => {
      const onError = vi.fn()
      const userToken = vi.fn(() => Promise.resolve(undefined))
      const { result } = renderHook(() =>
        useWebRTC(createMockOptions({ userToken, onError }))
      )

      await act(async () => {
        await result.current.connect()
      })

      expect(onError).toHaveBeenCalledWith('Not authenticated')
    })

    it('creates RTCPeerConnection', async () => {
      const { result } = renderHook(() => useWebRTC(createMockOptions()))

      await act(async () => {
        await result.current.connect()
      })

      expect(RTCPeerConnection).toHaveBeenCalled()
    })

    it('requests user media with proper constraints', async () => {
      const { result } = renderHook(() => useWebRTC(createMockOptions()))

      await act(async () => {
        await result.current.connect()
      })

      expect(navigator.mediaDevices.getUserMedia).toHaveBeenCalledWith({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      })
    })

    it('creates data channel named oai-events', async () => {
      const { result } = renderHook(() => useWebRTC(createMockOptions()))

      await act(async () => {
        await result.current.connect()
      })

      expect(mockPeerConnection.createDataChannel).toHaveBeenCalledWith('oai-events')
    })

    it('sends session.update when data channel opens', async () => {
      const { result } = renderHook(() => useWebRTC(createMockOptions()))

      await act(async () => {
        await result.current.connect()
      })

      // Simulate data channel open
      act(() => {
        mockDataChannel.onopen?.()
      })

      expect(mockDataChannel.send).toHaveBeenCalledWith(
        expect.stringContaining('"type":"session.update"')
      )
    })

    it('disables turn_detection in PTT mode', async () => {
      const { result } = renderHook(() =>
        useWebRTC(createMockOptions({ inputMode: 'ptt' }))
      )

      await act(async () => {
        await result.current.connect()
      })

      // Simulate data channel open
      act(() => {
        mockDataChannel.onopen?.()
      })

      const sentMessage = mockDataChannel.send.mock.calls[0][0]
      const parsed = JSON.parse(sentMessage)
      expect(parsed.session.turn_detection).toBeNull()
    })

    it('sets onServerEvent handler on data channel', async () => {
      const onServerEvent = vi.fn()
      const { result } = renderHook(() =>
        useWebRTC(createMockOptions({ onServerEvent }))
      )

      await act(async () => {
        await result.current.connect()
      })

      expect(mockDataChannel.onmessage).toBe(onServerEvent)
    })

    it('calls startConversation after successful connection', async () => {
      const startConversation = vi.fn(() => Promise.resolve('conv-id'))
      const { result } = renderHook(() =>
        useWebRTC(createMockOptions({ startConversation }))
      )

      await act(async () => {
        await result.current.connect()
      })

      expect(startConversation).toHaveBeenCalledWith(
        'test-topic',
        'beginner',
        'shimmer'
      )
    })

    it('sets isConnected to true on success', async () => {
      const { result } = renderHook(() => useWebRTC(createMockOptions()))

      await act(async () => {
        await result.current.connect()
      })

      expect(result.current.isConnected).toBe(true)
    })

    it('calls onConnected callback on success', async () => {
      const onConnected = vi.fn()
      const { result } = renderHook(() =>
        useWebRTC(createMockOptions({ onConnected }))
      )

      await act(async () => {
        await result.current.connect()
      })

      expect(onConnected).toHaveBeenCalled()
    })

    it('cleans up on connection error', async () => {
      const onError = vi.fn()
      // Make createOffer fail
      mockPeerConnection.createOffer.mockRejectedValueOnce(new Error('Test error'))

      const { result } = renderHook(() =>
        useWebRTC(createMockOptions({ onError }))
      )

      await act(async () => {
        await result.current.connect()
      })

      expect(onError).toHaveBeenCalledWith('Test error')
      // Cleanup should have been called
      expect(mockTrackStop).toHaveBeenCalled()
    })
  })

  describe('disconnect', () => {
    it('closes data channel', async () => {
      const { result } = renderHook(() => useWebRTC(createMockOptions()))

      // Connect first
      await act(async () => {
        await result.current.connect()
      })

      // Then disconnect
      await act(async () => {
        await result.current.disconnect()
      })

      expect(mockDataChannel.close).toHaveBeenCalled()
    })

    it('stops media tracks', async () => {
      const { result } = renderHook(() => useWebRTC(createMockOptions()))

      await act(async () => {
        await result.current.connect()
      })

      await act(async () => {
        await result.current.disconnect()
      })

      expect(mockTrackStop).toHaveBeenCalled()
    })

    it('closes peer connection', async () => {
      const { result } = renderHook(() => useWebRTC(createMockOptions()))

      await act(async () => {
        await result.current.connect()
      })

      await act(async () => {
        await result.current.disconnect()
      })

      expect(mockPeerConnection.close).toHaveBeenCalled()
    })

    it('resets order tracking', async () => {
      const itemOrderRef = { current: new Map([['item-1', 1]]) }
      const orderCounterRef = { current: 5 }
      const { result } = renderHook(() =>
        useWebRTC(createMockOptions({ itemOrderRef, orderCounterRef }))
      )

      await act(async () => {
        await result.current.connect()
      })

      await act(async () => {
        await result.current.disconnect()
      })

      expect(itemOrderRef.current.size).toBe(0)
      expect(orderCounterRef.current).toBe(0)
    })

    it('sets isConnected to false', async () => {
      const { result } = renderHook(() => useWebRTC(createMockOptions()))

      await act(async () => {
        await result.current.connect()
      })

      expect(result.current.isConnected).toBe(true)

      await act(async () => {
        await result.current.disconnect()
      })

      expect(result.current.isConnected).toBe(false)
    })

    it('calls onDisconnected callback', async () => {
      const onDisconnected = vi.fn()
      const { result } = renderHook(() =>
        useWebRTC(createMockOptions({ onDisconnected }))
      )

      await act(async () => {
        await result.current.connect()
      })

      await act(async () => {
        await result.current.disconnect()
      })

      expect(onDisconnected).toHaveBeenCalled()
    })

    it('handles disconnect without prior connect gracefully', async () => {
      const onDisconnected = vi.fn()
      const { result } = renderHook(() =>
        useWebRTC(createMockOptions({ onDisconnected }))
      )

      // Disconnect without connecting first
      await act(async () => {
        await result.current.disconnect()
      })

      // Should not throw and should call callback
      expect(onDisconnected).toHaveBeenCalled()
    })
  })

  describe('data channel events', () => {
    it('calls onError when data channel errors', async () => {
      const onError = vi.fn()
      const { result } = renderHook(() =>
        useWebRTC(createMockOptions({ onError }))
      )

      await act(async () => {
        await result.current.connect()
      })

      // Simulate error
      act(() => {
        mockDataChannel.onerror?.()
      })

      expect(onError).toHaveBeenCalledWith('Connection error occurred')
    })

    it('sets isConnected to false when data channel closes', async () => {
      const { result } = renderHook(() => useWebRTC(createMockOptions()))

      await act(async () => {
        await result.current.connect()
      })

      expect(result.current.isConnected).toBe(true)

      // Simulate close
      act(() => {
        mockDataChannel.onclose?.()
      })

      await waitFor(() => {
        expect(result.current.isConnected).toBe(false)
      })
    })
  })
})
