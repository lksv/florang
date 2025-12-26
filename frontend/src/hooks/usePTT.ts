import { useState, useRef, useCallback, useEffect } from 'react'

export interface UsePTTOptions {
  isConnectedRef: React.MutableRefObject<boolean>
  dataChannelRef: React.MutableRefObject<RTCDataChannel | null>
}

export function usePTT({ isConnectedRef, dataChannelRef }: UsePTTOptions) {
  const [inputMode, setInputMode] = useState<'vad' | 'ptt'>('ptt') // Default to push-to-talk
  const [isPttPressed, setIsPttPressed] = useState(false)
  const isResponseActiveRef = useRef(false) // Track if AI is currently responding

  const handlePttMouseDown = useCallback(() => {
    if (!isConnectedRef.current || !dataChannelRef.current) return

    const dataChannel = dataChannelRef.current

    // Cancel any in-progress AI response (only if one is active)
    if (isResponseActiveRef.current) {
      dataChannel.send(JSON.stringify({ type: 'response.cancel' }))
      dataChannel.send(JSON.stringify({ type: 'output_audio_buffer.clear' }))
      isResponseActiveRef.current = false
    }

    // Clear input buffer before recording
    dataChannel.send(JSON.stringify({ type: 'input_audio_buffer.clear' }))

    setIsPttPressed(true)
    console.log('PTT: Recording started')
  }, [isConnectedRef, dataChannelRef])

  const handlePttMouseUp = useCallback(() => {
    if (!isConnectedRef.current || !dataChannelRef.current) return

    const dataChannel = dataChannelRef.current

    // Commit the audio buffer and trigger response
    dataChannel.send(JSON.stringify({ type: 'input_audio_buffer.commit' }))
    dataChannel.send(JSON.stringify({ type: 'response.create' }))

    setIsPttPressed(false)
    console.log('PTT: Recording stopped, sent to AI')
  }, [isConnectedRef, dataChannelRef])

  const setResponseActive = useCallback((active: boolean) => {
    isResponseActiveRef.current = active
  }, [])

  // Keyboard support for PTT (Space bar)
  useEffect(() => {
    if (inputMode !== 'ptt' || !isConnectedRef.current) return

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !e.repeat && !isPttPressed) {
        e.preventDefault()
        handlePttMouseDown()
      }
    }

    const handleKeyUp = (e: KeyboardEvent) => {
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
  }, [inputMode, isConnectedRef, isPttPressed, handlePttMouseDown, handlePttMouseUp])

  return {
    inputMode,
    setInputMode,
    isPttPressed,
    handlePttMouseDown,
    handlePttMouseUp,
    setResponseActive,
  }
}
