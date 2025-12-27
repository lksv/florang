import { useRef, useCallback, useState } from 'react'

interface CapturedAudio {
  messageId: string
  audioBlob: Blob
  createdAt: Date
}

interface UseAudioCaptureOptions {
  maxStoredMessages?: number
}

export function useAudioCapture(options: UseAudioCaptureOptions = {}) {
  const { maxStoredMessages = 5 } = options

  const audioStoreRef = useRef<Map<string, CapturedAudio>>(new Map())
  const currentRecorderRef = useRef<MediaRecorder | null>(null)
  const currentChunksRef = useRef<Blob[]>([])
  const currentMessageIdRef = useRef<string | null>(null)
  // State to trigger re-renders when audio is stored
  const [storedMessageIds, setStoredMessageIds] = useState<Set<string>>(new Set())

  const cleanupOldAudio = useCallback(() => {
    const entries = Array.from(audioStoreRef.current.entries())
    if (entries.length > maxStoredMessages) {
      // Sort by creation time, remove oldest
      entries.sort((a, b) => a[1].createdAt.getTime() - b[1].createdAt.getTime())
      const toRemove = entries.slice(0, entries.length - maxStoredMessages)
      const idsToRemove: string[] = []
      for (const [id] of toRemove) {
        audioStoreRef.current.delete(id)
        idsToRemove.push(id)
      }
      // Sync state with ref
      if (idsToRemove.length > 0) {
        setStoredMessageIds(prev => {
          const next = new Set(prev)
          idsToRemove.forEach(id => next.delete(id))
          return next
        })
      }
    }
  }, [maxStoredMessages])

  const stopCapture = useCallback(() => {
    if (currentRecorderRef.current && currentRecorderRef.current.state === 'recording') {
      currentRecorderRef.current.stop()
    }
    currentRecorderRef.current = null
  }, [])

  const startCapture = useCallback((stream: MediaStream, messageId: string) => {
    // Stop any existing recording
    stopCapture()

    currentMessageIdRef.current = messageId
    currentChunksRef.current = []

    // Check browser support for MediaRecorder
    if (!MediaRecorder.isTypeSupported('audio/webm;codecs=opus')) {
      console.warn('audio/webm;codecs=opus not supported, trying audio/webm')
    }

    const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
      ? 'audio/webm;codecs=opus'
      : MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/webm'
        : 'audio/mp4'

    try {
      const recorder = new MediaRecorder(stream, { mimeType })

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) {
          currentChunksRef.current.push(e.data)
        }
      }

      recorder.onstop = () => {
        if (currentChunksRef.current.length > 0 && currentMessageIdRef.current) {
          const blob = new Blob(currentChunksRef.current, { type: mimeType })
          const msgId = currentMessageIdRef.current
          audioStoreRef.current.set(msgId, {
            messageId: msgId,
            audioBlob: blob,
            createdAt: new Date()
          })
          cleanupOldAudio()
          // Update state to trigger re-render in parent components
          setStoredMessageIds(prev => new Set([...prev, msgId]))
          console.log('Audio captured for message:', msgId, 'size:', blob.size, 'chunks:', currentChunksRef.current.length)
        }
        currentChunksRef.current = []
        currentMessageIdRef.current = null
      }

      recorder.onerror = (e) => {
        console.error('MediaRecorder error:', e)
      }

      currentRecorderRef.current = recorder
      // Use timeslice to collect data every 100ms - prevents data loss
      recorder.start(100)
      console.log('Started audio capture for message:', messageId)
    } catch (err) {
      console.error('Failed to start MediaRecorder:', err)
    }
  }, [stopCapture, cleanupOldAudio])

  const hasAudio = useCallback((messageId: string): boolean => {
    // Use both ref (for actual data) and state (for reactivity)
    return storedMessageIds.has(messageId) && audioStoreRef.current.has(messageId)
  }, [storedMessageIds])

  const playAudio = useCallback(async (messageId: string): Promise<void> => {
    const audio = audioStoreRef.current.get(messageId)
    if (!audio) {
      console.warn('No audio found for message:', messageId)
      return
    }

    const url = URL.createObjectURL(audio.audioBlob)
    const audioEl = new Audio(url)

    return new Promise((resolve, reject) => {
      audioEl.onended = () => {
        URL.revokeObjectURL(url)
        resolve()
      }
      audioEl.onerror = (e) => {
        URL.revokeObjectURL(url)
        console.error('Audio playback error:', e)
        reject(e)
      }
      audioEl.play().catch((err) => {
        URL.revokeObjectURL(url)
        reject(err)
      })
    })
  }, [])

  const cleanupAll = useCallback(() => {
    stopCapture()
    audioStoreRef.current.clear()
    setStoredMessageIds(new Set())
    console.log('Cleaned up all captured audio')
  }, [stopCapture])

  const getStoredMessageIds = useCallback((): string[] => {
    return Array.from(audioStoreRef.current.keys())
  }, [])

  return {
    startCapture,
    stopCapture,
    hasAudio,
    playAudio,
    cleanupAll,
    getStoredMessageIds
  }
}
