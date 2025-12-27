import { useState, useRef, useCallback, useEffect } from 'react'

// Maximum recording time before auto-stop (30 seconds)
const MAX_RECORDING_TIME = 30000

export interface UsePTTOptions {
  isConnectedRef: React.MutableRefObject<boolean>
  dataChannelRef: React.MutableRefObject<RTCDataChannel | null>
  textInputFocusedRef?: React.MutableRefObject<boolean>
  inputMode: 'vad' | 'ptt'  // Input mode is now passed as prop
}

export function usePTT({ isConnectedRef, dataChannelRef, textInputFocusedRef, inputMode }: UsePTTOptions) {
  const [isPttPressed, setIsPttPressed] = useState(false)
  const isResponseActiveRef = useRef(false) // Track if AI is currently responding
  const recordingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const handlePttMouseUp = useCallback(() => {
    if (!isConnectedRef.current || !dataChannelRef.current) return
    if (dataChannelRef.current.readyState !== 'open') return

    const dataChannel = dataChannelRef.current

    // Clear timeout if recording stopped manually
    if (recordingTimeoutRef.current) {
      clearTimeout(recordingTimeoutRef.current)
      recordingTimeoutRef.current = null
    }

    // Commit the audio buffer and trigger response
    dataChannel.send(JSON.stringify({ type: 'input_audio_buffer.commit' }))
    dataChannel.send(JSON.stringify({ type: 'response.create' }))

    setIsPttPressed(false)
    console.log('PTT: Recording stopped, sent to AI')
  }, [isConnectedRef, dataChannelRef])

  const handlePttMouseDown = useCallback(() => {
    if (!isConnectedRef.current || !dataChannelRef.current) return
    if (dataChannelRef.current.readyState !== 'open') return

    const dataChannel = dataChannelRef.current

    // Cancel any in-progress AI response (only if one is active)
    if (isResponseActiveRef.current) {
      dataChannel.send(JSON.stringify({ type: 'response.cancel' }))
      dataChannel.send(JSON.stringify({ type: 'output_audio_buffer.clear' }))
      isResponseActiveRef.current = false
    }

    // Clear input buffer before recording
    dataChannel.send(JSON.stringify({ type: 'input_audio_buffer.clear' }))

    // Set timeout to auto-stop recording after 30 seconds
    recordingTimeoutRef.current = setTimeout(() => {
      console.log('PTT: Auto-stopped after 30-second timeout')
      handlePttMouseUp()
    }, MAX_RECORDING_TIME)

    setIsPttPressed(true)
    console.log('PTT: Recording started')
  }, [isConnectedRef, dataChannelRef, handlePttMouseUp])

  const setResponseActive = useCallback((active: boolean) => {
    isResponseActiveRef.current = active
  }, [])

  // Cleanup timeout on unmount
  useEffect(() => {
    return () => {
      if (recordingTimeoutRef.current) {
        clearTimeout(recordingTimeoutRef.current)
      }
    }
  }, [])

  // Keyboard support for PTT (Space bar)
  useEffect(() => {
    if (inputMode !== 'ptt' || !isConnectedRef.current) return

    const handleKeyDown = (e: KeyboardEvent) => {
      // Skip if text input is focused
      if (textInputFocusedRef?.current) return

      if (e.code === 'Space' && !e.repeat && !isPttPressed) {
        e.preventDefault()
        handlePttMouseDown()
      }
    }

    const handleKeyUp = (e: KeyboardEvent) => {
      // Skip if text input is focused
      if (textInputFocusedRef?.current) return

      if (e.code === 'Space' && isPttPressed) {
        e.preventDefault()
        handlePttMouseUp()
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    window.addEventListener('keyup', handleKeyUp)

    return () => {
      window.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('keyup', handleKeyUp)
    }
  }, [inputMode, isConnectedRef, isPttPressed, handlePttMouseDown, handlePttMouseUp, textInputFocusedRef])

  return {
    inputMode,
    isPttPressed,
    handlePttMouseDown,
    handlePttMouseUp,
    setResponseActive,
  }
}
