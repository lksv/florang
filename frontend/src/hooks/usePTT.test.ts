import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { usePTT, type UsePTTOptions } from './usePTT'

describe('usePTT', () => {
  const mockDataChannel = {
    send: vi.fn(),
    readyState: 'open' as RTCDataChannelState,
  }

  const createMockOptions = (overrides: Partial<UsePTTOptions> = {}): UsePTTOptions => ({
    isConnectedRef: { current: true },
    dataChannelRef: { current: mockDataChannel as unknown as RTCDataChannel },
    inputMode: 'ptt',
    ...overrides,
  })

  beforeEach(() => {
    vi.clearAllMocks()
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('returns initial state with isPttPressed false', () => {
    const { result } = renderHook(() => usePTT(createMockOptions()))

    expect(result.current.isPttPressed).toBe(false)
    expect(result.current.inputMode).toBe('ptt')
  })

  it('handlePttMouseDown sets isPttPressed to true and clears input buffer', () => {
    const { result } = renderHook(() => usePTT(createMockOptions()))

    act(() => {
      result.current.handlePttMouseDown()
    })

    expect(result.current.isPttPressed).toBe(true)
    expect(mockDataChannel.send).toHaveBeenCalledWith(
      JSON.stringify({ type: 'input_audio_buffer.clear' })
    )
  })

  it('handlePttMouseUp commits audio buffer and creates response', () => {
    const { result } = renderHook(() => usePTT(createMockOptions()))

    act(() => {
      result.current.handlePttMouseDown()
    })

    act(() => {
      result.current.handlePttMouseUp()
    })

    expect(result.current.isPttPressed).toBe(false)
    expect(mockDataChannel.send).toHaveBeenCalledWith(
      JSON.stringify({ type: 'input_audio_buffer.commit' })
    )
    expect(mockDataChannel.send).toHaveBeenCalledWith(
      JSON.stringify({ type: 'response.create' })
    )
  })

  it('cancels AI response when mouse down if response is active', () => {
    const { result } = renderHook(() => usePTT(createMockOptions()))

    // Set response as active
    act(() => {
      result.current.setResponseActive(true)
    })

    act(() => {
      result.current.handlePttMouseDown()
    })

    expect(mockDataChannel.send).toHaveBeenCalledWith(
      JSON.stringify({ type: 'response.cancel' })
    )
    expect(mockDataChannel.send).toHaveBeenCalledWith(
      JSON.stringify({ type: 'output_audio_buffer.clear' })
    )
  })

  it('does not cancel response if no response is active', () => {
    const { result } = renderHook(() => usePTT(createMockOptions()))

    act(() => {
      result.current.handlePttMouseDown()
    })

    expect(mockDataChannel.send).not.toHaveBeenCalledWith(
      JSON.stringify({ type: 'response.cancel' })
    )
  })

  it('does nothing if not connected', () => {
    const { result } = renderHook(() =>
      usePTT(createMockOptions({ isConnectedRef: { current: false } }))
    )

    act(() => {
      result.current.handlePttMouseDown()
    })

    expect(result.current.isPttPressed).toBe(false)
    expect(mockDataChannel.send).not.toHaveBeenCalled()
  })

  it('does nothing if dataChannel is null', () => {
    const { result } = renderHook(() =>
      usePTT(createMockOptions({ dataChannelRef: { current: null } }))
    )

    act(() => {
      result.current.handlePttMouseDown()
    })

    expect(result.current.isPttPressed).toBe(false)
  })

  it('does nothing if dataChannel is not open', () => {
    const closedChannel = {
      ...mockDataChannel,
      readyState: 'closed' as RTCDataChannelState,
    }
    const { result } = renderHook(() =>
      usePTT(createMockOptions({ dataChannelRef: { current: closedChannel as unknown as RTCDataChannel } }))
    )

    act(() => {
      result.current.handlePttMouseDown()
    })

    expect(result.current.isPttPressed).toBe(false)
    expect(mockDataChannel.send).not.toHaveBeenCalled()
  })

  it('auto-stops recording after 30 seconds', () => {
    const { result } = renderHook(() => usePTT(createMockOptions()))

    act(() => {
      result.current.handlePttMouseDown()
    })

    expect(result.current.isPttPressed).toBe(true)

    // Fast-forward 30 seconds
    act(() => {
      vi.advanceTimersByTime(30000)
    })

    expect(result.current.isPttPressed).toBe(false)
    expect(mockDataChannel.send).toHaveBeenCalledWith(
      JSON.stringify({ type: 'input_audio_buffer.commit' })
    )
  })

  it('clears timeout when recording stopped manually before 30s', () => {
    const clearTimeoutSpy = vi.spyOn(global, 'clearTimeout')
    const { result } = renderHook(() => usePTT(createMockOptions()))

    act(() => {
      result.current.handlePttMouseDown()
    })

    act(() => {
      result.current.handlePttMouseUp()
    })

    expect(clearTimeoutSpy).toHaveBeenCalled()
  })

  describe('keyboard support', () => {
    it('starts recording on Space key down in PTT mode', () => {
      const { result } = renderHook(() => usePTT(createMockOptions()))

      act(() => {
        window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space' }))
      })

      expect(result.current.isPttPressed).toBe(true)
    })

    it('stops recording on Space key up in PTT mode', () => {
      const { result } = renderHook(() => usePTT(createMockOptions()))

      act(() => {
        window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space' }))
      })

      act(() => {
        window.dispatchEvent(new KeyboardEvent('keyup', { code: 'Space' }))
      })

      expect(result.current.isPttPressed).toBe(false)
      expect(mockDataChannel.send).toHaveBeenCalledWith(
        JSON.stringify({ type: 'input_audio_buffer.commit' })
      )
    })

    it('does not start recording on Space in VAD mode', () => {
      const { result } = renderHook(() =>
        usePTT(createMockOptions({ inputMode: 'vad' }))
      )

      act(() => {
        window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space' }))
      })

      expect(result.current.isPttPressed).toBe(false)
      expect(mockDataChannel.send).not.toHaveBeenCalled()
    })

    it('ignores repeated key events', () => {
      renderHook(() => usePTT(createMockOptions()))

      act(() => {
        window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space' }))
      })

      const callCountAfterFirst = mockDataChannel.send.mock.calls.length

      // Repeated key event
      act(() => {
        window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', repeat: true }))
      })

      expect(mockDataChannel.send.mock.calls.length).toBe(callCountAfterFirst)
    })

    it('ignores Space key when text input is focused', () => {
      const textInputFocusedRef = { current: true }
      const { result } = renderHook(() =>
        usePTT(createMockOptions({ textInputFocusedRef }))
      )

      act(() => {
        window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space' }))
      })

      expect(result.current.isPttPressed).toBe(false)
      expect(mockDataChannel.send).not.toHaveBeenCalled()
    })

    it('cleans up keyboard event listeners on unmount', () => {
      const removeEventListenerSpy = vi.spyOn(window, 'removeEventListener')
      const { unmount } = renderHook(() => usePTT(createMockOptions()))

      unmount()

      expect(removeEventListenerSpy).toHaveBeenCalledWith('keydown', expect.any(Function))
      expect(removeEventListenerSpy).toHaveBeenCalledWith('keyup', expect.any(Function))
    })
  })

  it('cleans up timeout on unmount', () => {
    const clearTimeoutSpy = vi.spyOn(global, 'clearTimeout')
    const { result, unmount } = renderHook(() => usePTT(createMockOptions()))

    act(() => {
      result.current.handlePttMouseDown()
    })

    unmount()

    expect(clearTimeoutSpy).toHaveBeenCalled()
  })
})
