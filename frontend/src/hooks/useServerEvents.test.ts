import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { useServerEvents, type UseServerEventsOptions } from './useServerEvents'

vi.mock('../services/conversationService', () => ({
  addToolCall: vi.fn(() => Promise.resolve()),
  updateMessage: vi.fn(() => Promise.resolve()),
}))

vi.mock('../services/vocabularyService', () => ({
  createVocabularyItem: vi.fn(() => Promise.resolve()),
  checkDuplicateTerm: vi.fn(() => Promise.resolve(false)),
  submitReview: vi.fn(() => Promise.resolve()),
}))

vi.mock('../utils/vocabularyParser', () => ({
  parseVocabularyFromTranscript: vi.fn((text: string) => ({
    cleanText: text,
    vocabItems: [],
    reviewedItems: [],
  })),
}))

describe('useServerEvents', () => {
  const mockDataChannel = {
    send: vi.fn(),
    readyState: 'open' as RTCDataChannelState,
  }

  const createMockOptions = (overrides: Partial<UseServerEventsOptions> = {}): UseServerEventsOptions => ({
    userId: 'test-user-id',
    topic: 'test-topic',
    conversationIdRef: { current: 'conv-123' },
    itemOrderRef: { current: new Map() },
    orderCounterRef: { current: 0 },
    dataChannelRef: { current: mockDataChannel as unknown as RTCDataChannel },
    onMessage: vi.fn(),
    onPartialUser: vi.fn(),
    onPartialAssistant: vi.fn(),
    onError: vi.fn(),
    saveMessage: vi.fn(() => Promise.resolve()),
    saveDetectedVocabulary: vi.fn(() => Promise.resolve()),
    handleReviewedVocabulary: vi.fn(() => Promise.resolve()),
    setResponseActive: vi.fn(),
    ...overrides,
  })

  beforeEach(() => {
    vi.clearAllMocks()
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('returns handleServerEvent and clearPendingQueues', () => {
    const { result } = renderHook(() => useServerEvents(createMockOptions()))

    expect(typeof result.current.handleServerEvent).toBe('function')
    expect(typeof result.current.clearPendingQueues).toBe('function')
    expect(result.current.pendingToolCallCount).toBe(0)
  })

  describe('handleServerEvent', () => {
    it('handles session.created event', () => {
      const consoleSpy = vi.spyOn(console, 'log')
      const { result } = renderHook(() => useServerEvents(createMockOptions()))

      act(() => {
        result.current.handleServerEvent({
          data: JSON.stringify({ type: 'session.created' }),
        } as MessageEvent)
      })

      expect(consoleSpy).toHaveBeenCalledWith('Session created successfully')
    })

    it('handles session.updated event and calls onSessionReady', () => {
      const onSessionReady = vi.fn()
      const { result } = renderHook(() =>
        useServerEvents(createMockOptions({ onSessionReady }))
      )

      act(() => {
        result.current.handleServerEvent({
          data: JSON.stringify({ type: 'session.updated' }),
        } as MessageEvent)
      })

      expect(onSessionReady).toHaveBeenCalled()
    })

    it('handles conversation.item.created event and tracks order', () => {
      const itemOrderRef = { current: new Map<string, number>() }
      const orderCounterRef = { current: 0 }
      const { result } = renderHook(() =>
        useServerEvents(createMockOptions({ itemOrderRef, orderCounterRef }))
      )

      act(() => {
        result.current.handleServerEvent({
          data: JSON.stringify({
            type: 'conversation.item.created',
            item: { id: 'item-1' },
          }),
        } as MessageEvent)
      })

      expect(itemOrderRef.current.get('item-1')).toBe(1)
      expect(orderCounterRef.current).toBe(1)
    })

    it('handles input_audio_transcription.delta event', () => {
      const onPartialUser = vi.fn()
      const { result } = renderHook(() =>
        useServerEvents(createMockOptions({ onPartialUser }))
      )

      act(() => {
        result.current.handleServerEvent({
          data: JSON.stringify({
            type: 'conversation.item.input_audio_transcription.delta',
            delta: 'Hello',
          }),
        } as MessageEvent)
      })

      expect(onPartialUser).toHaveBeenCalledWith('Hello')
    })

    it('handles input_audio_transcription.completed event', async () => {
      const onMessage = vi.fn()
      const saveMessage = vi.fn(() => Promise.resolve())
      const { result } = renderHook(() =>
        useServerEvents(createMockOptions({ onMessage, saveMessage }))
      )

      await act(async () => {
        result.current.handleServerEvent({
          data: JSON.stringify({
            type: 'conversation.item.input_audio_transcription.completed',
            transcript: 'Hello world',
            item_id: 'msg-1',
          }),
        } as MessageEvent)
      })

      expect(onMessage).toHaveBeenCalledWith(
        expect.objectContaining({
          id: 'msg-1',
          role: 'user',
          text: 'Hello world',
        })
      )
      expect(saveMessage).toHaveBeenCalled()
    })

    it('handles response.audio_transcript.delta event and starts audio capture', () => {
      const onPartialAssistant = vi.fn()
      const setResponseActive = vi.fn()
      const onAssistantAudioStart = vi.fn()
      const { result } = renderHook(() =>
        useServerEvents(createMockOptions({ onPartialAssistant, setResponseActive, onAssistantAudioStart }))
      )

      act(() => {
        result.current.handleServerEvent({
          data: JSON.stringify({
            type: 'response.audio_transcript.delta',
            item_id: 'item-123',
            delta: 'I am',
          }),
        } as MessageEvent)
      })

      expect(setResponseActive).toHaveBeenCalledWith(true)
      expect(onPartialAssistant).toHaveBeenCalledWith('I am')
      expect(onAssistantAudioStart).toHaveBeenCalledWith('item-123')
    })

    it('handles response.audio_transcript.done event', () => {
      const onMessage = vi.fn()
      const saveMessage = vi.fn(() => Promise.resolve())
      const { result } = renderHook(() =>
        useServerEvents(createMockOptions({ onMessage, saveMessage }))
      )

      act(() => {
        result.current.handleServerEvent({
          data: JSON.stringify({
            type: 'response.audio_transcript.done',
            transcript: 'Hello, I am your tutor.',
            item_id: 'assistant-1',
          }),
        } as MessageEvent)
      })

      expect(onMessage).toHaveBeenCalledWith(
        expect.objectContaining({
          id: 'assistant-1',
          role: 'assistant',
          text: 'Hello, I am your tutor.',
        })
      )
      expect(saveMessage).toHaveBeenCalled()
    })

    it('handles response.done event with usage data', () => {
      const onCreditsUsed = vi.fn()
      const setResponseActive = vi.fn()
      const { result } = renderHook(() =>
        useServerEvents(createMockOptions({ onCreditsUsed, setResponseActive }))
      )

      act(() => {
        result.current.handleServerEvent({
          data: JSON.stringify({
            type: 'response.done',
            response: {
              status: 'completed',
              usage: {
                total_tokens: 100,
                input_tokens: 40,
                output_tokens: 60,
                input_token_details: {
                  audio_tokens: 10,
                  cached_tokens: 5,
                },
                output_token_details: {
                  audio_tokens: 20,
                },
              },
            },
          }),
        } as MessageEvent)
      })

      expect(setResponseActive).toHaveBeenCalledWith(false)
      expect(onCreditsUsed).toHaveBeenCalledWith(
        {
          totalTokens: 100,
          inputTokens: 40,
          outputTokens: 60,
          inputAudioTokens: 10,
          outputAudioTokens: 20,
          cachedTokens: 5,
        },
        undefined
      )
    })

    it('handles response.done with failed status', () => {
      const onError = vi.fn()
      const setResponseActive = vi.fn()
      const { result } = renderHook(() =>
        useServerEvents(createMockOptions({ onError, setResponseActive }))
      )

      act(() => {
        result.current.handleServerEvent({
          data: JSON.stringify({
            type: 'response.done',
            response: {
              status: 'failed',
              status_details: { error: 'Something went wrong' },
            },
          }),
        } as MessageEvent)
      })

      expect(setResponseActive).toHaveBeenCalledWith(false)
      expect(onError).toHaveBeenCalledWith(expect.stringContaining('Response failed'))
    })

    it('handles error event', () => {
      const onError = vi.fn()
      const { result } = renderHook(() =>
        useServerEvents(createMockOptions({ onError }))
      )

      act(() => {
        result.current.handleServerEvent({
          data: JSON.stringify({
            type: 'error',
            error: { message: 'Test error' },
          }),
        } as MessageEvent)
      })

      expect(onError).toHaveBeenCalledWith('Test error')
    })

    it('handles transcription.failed event', () => {
      const onError = vi.fn()
      const { result } = renderHook(() =>
        useServerEvents(createMockOptions({ onError }))
      )

      act(() => {
        result.current.handleServerEvent({
          data: JSON.stringify({
            type: 'conversation.item.input_audio_transcription.failed',
            error: { message: 'Transcription failed' },
          }),
        } as MessageEvent)
      })

      expect(onError).toHaveBeenCalledWith('Transcription failed: Transcription failed')
    })

    it('handles malformed JSON gracefully', () => {
      const consoleSpy = vi.spyOn(console, 'error')
      const { result } = renderHook(() => useServerEvents(createMockOptions()))

      act(() => {
        result.current.handleServerEvent({
          data: 'invalid json{',
        } as MessageEvent)
      })

      expect(consoleSpy).toHaveBeenCalledWith(
        'Failed to parse server event:',
        expect.any(Error)
      )
    })
  })

  describe('clearPendingQueues', () => {
    it('clears all pending state', async () => {
      const { result } = renderHook(() => useServerEvents(createMockOptions()))

      // Trigger some pending state by handling a transcription event
      await act(async () => {
        result.current.handleServerEvent({
          data: JSON.stringify({
            type: 'conversation.item.input_audio_transcription.completed',
            transcript: 'Test',
            item_id: 'msg-1',
          }),
        } as MessageEvent)
      })

      act(() => {
        result.current.clearPendingQueues()
      })

      expect(result.current.pendingToolCallCount).toBe(0)
    })
  })

  describe('cleanup on unmount', () => {
    it('clears pending timeouts on unmount', async () => {
      const clearTimeoutSpy = vi.spyOn(global, 'clearTimeout')
      const { result, unmount } = renderHook(() =>
        useServerEvents(createMockOptions())
      )

      // Create a pending transcription with timeout
      await act(async () => {
        result.current.handleServerEvent({
          data: JSON.stringify({
            type: 'conversation.item.input_audio_transcription.completed',
            transcript: 'Test',
            item_id: 'msg-1',
          }),
        } as MessageEvent)
      })

      unmount()

      expect(clearTimeoutSpy).toHaveBeenCalled()
    })
  })

  describe('pending tool calls queue', () => {
    it('stores tool calls that arrive before transcription', async () => {
      const { result } = renderHook(() => useServerEvents(createMockOptions()))

      // Simulate tool call arriving before transcription
      await act(async () => {
        result.current.handleServerEvent({
          data: JSON.stringify({
            type: 'response.function_call_arguments.done',
            name: 'transcribe_user_speech',
            call_id: 'call-1',
            arguments: JSON.stringify({
              understood_text: 'Hello',
              confidence: 'high',
            }),
          }),
        } as MessageEvent)
      })

      expect(result.current.pendingToolCallCount).toBe(1)
    })

    it('applies pending tool call when transcription arrives', async () => {
      const onMessage = vi.fn()
      const saveMessage = vi.fn(() => Promise.resolve())
      const { result } = renderHook(() =>
        useServerEvents(createMockOptions({ onMessage, saveMessage }))
      )

      // Tool call arrives first
      await act(async () => {
        result.current.handleServerEvent({
          data: JSON.stringify({
            type: 'response.function_call_arguments.done',
            name: 'transcribe_user_speech',
            call_id: 'call-1',
            arguments: JSON.stringify({
              understood_text: 'Hello there',
              confidence: 'high',
              pronunciation_notes: 'Good pronunciation',
            }),
          }),
        } as MessageEvent)
      })

      expect(result.current.pendingToolCallCount).toBe(1)

      // Then transcription arrives
      await act(async () => {
        result.current.handleServerEvent({
          data: JSON.stringify({
            type: 'conversation.item.input_audio_transcription.completed',
            transcript: 'Hello there',
            item_id: 'msg-1',
          }),
        } as MessageEvent)
      })

      // Pending tool call should be applied
      expect(result.current.pendingToolCallCount).toBe(0)

      // onMessage should be called with updated message
      expect(onMessage).toHaveBeenCalledWith(
        expect.objectContaining({
          modelTranscript: 'Hello there',
          confidence: 'high',
          pronunciationNotes: 'Good pronunciation',
        })
      )
    })
  })
})
