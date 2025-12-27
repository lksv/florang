import { useState, useRef, useCallback } from 'react'
import { getVocabularyForTopic, type VocabularyItem } from '../services/vocabularyService'
import {
  fetchEphemeralSession,
  negotiateWebRTC,
} from '../utils/webrtcSession'

export interface UseWebRTCOptions {
  userId: string | undefined
  userToken: () => Promise<string | undefined>
  topic: string
  inputMode: 'vad' | 'ptt'
  vocabReviewItemsRef: React.MutableRefObject<VocabularyItem[]>
  itemOrderRef: React.MutableRefObject<Map<string, number>>
  orderCounterRef: React.MutableRefObject<number>
  onServerEvent: (event: MessageEvent) => void
  onConnected: () => void
  onDisconnected: () => void
  onError: (error: string) => void
  startConversation: (topic: string, difficulty: string, voice: string) => Promise<string>
  // Audio capture callbacks
  onRemoteStream?: (stream: MediaStream) => void
  onSessionConfig?: (config: { instructions: string }) => void
}

export function useWebRTC(options: UseWebRTCOptions) {
  const {
    userId,
    userToken,
    topic,
    inputMode,
    vocabReviewItemsRef,
    itemOrderRef,
    orderCounterRef,
    onServerEvent,
    onConnected,
    onDisconnected,
    onError,
    startConversation,
    onRemoteStream,
    onSessionConfig,
  } = options

  const [isConnected, setIsConnected] = useState(false)
  const [isConnecting, setIsConnecting] = useState(false)

  const peerConnectionRef = useRef<RTCPeerConnection | null>(null)
  const dataChannelRef = useRef<RTCDataChannel | null>(null)
  const audioElementRef = useRef<HTMLAudioElement | null>(null)
  const mediaStreamRef = useRef<MediaStream | null>(null)

  const connect = useCallback(async () => {
    setIsConnecting(true)
    onError('')

    try {
      const idToken = await userToken()
      if (!idToken) {
        throw new Error('Not authenticated')
      }

      // Fetch vocabulary to review for this topic
      let vocabularyReview: Array<{ id: string; term: string; reason: string }> = []
      if (userId) {
        try {
          const reviewItems = await getVocabularyForTopic(userId, topic, 5)
          vocabularyReview = reviewItems.map(item => ({
            id: item.id,
            term: item.term,
            reason: item.detectedReason === 'mispronounced'
              ? 'pronunciation issue'
              : item.detectedReason === 'unknown_word'
              ? "didn't know this word"
              : item.detectedReason === 'grammar_error'
              ? 'grammar mistake'
              : 'vocabulary gap'
          }))
          vocabReviewItemsRef.current = reviewItems
          console.log('Vocabulary to review:', vocabularyReview)
        } catch (err) {
          console.error('Failed to fetch vocabulary for review:', err)
        }
      }

      const { ephemeral_key, session_config } = await fetchEphemeralSession(
        idToken,
        topic,
        vocabularyReview as unknown as VocabularyItem[]
      )

      // Store original instructions for clarification feature
      onSessionConfig?.({ instructions: session_config.instructions })

      const pc = new RTCPeerConnection()
      peerConnectionRef.current = pc

      const audioEl = document.createElement('audio')
      audioEl.autoplay = true
      audioElementRef.current = audioEl

      pc.ontrack = (event) => {
        audioEl.srcObject = event.streams[0]
        // Expose remote stream for audio capture
        onRemoteStream?.(event.streams[0])
      }

      // Get media stream with echo cancellation enabled
      const mediaStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        }
      })
      mediaStreamRef.current = mediaStream

      mediaStream.getTracks().forEach(track => {
        pc.addTrack(track, mediaStream)
      })

      const dc = pc.createDataChannel('oai-events')
      dataChannelRef.current = dc

      dc.onopen = () => {
        const sessionUpdate = {
          type: 'session.update',
          session: {
            modalities: ['text', 'audio'],
            instructions: session_config.instructions,
            voice: session_config.voice || 'shimmer',
            input_audio_transcription: session_config.input_audio_transcription || {
              model: 'whisper-1'
            },
            turn_detection: inputMode === 'vad'
              ? session_config.turn_detection
              : null,  // PTT mode: disable server VAD
            tools: session_config.tools || [],
            tool_choice: session_config.tool_choice || 'auto'
          }
        }
        console.log('🔧 Sending session.update with tools:', sessionUpdate.session.tools?.length || 0, 'tools')
        console.log('🔧 Tool names:', sessionUpdate.session.tools?.map((t: { name: string }) => t.name))
        dc.send(JSON.stringify(sessionUpdate))
        // response.create is triggered by onSessionReady callback after session.updated event
      }

      dc.onmessage = onServerEvent
      dc.onerror = () => onError('Connection error occurred')
      dc.onclose = () => setIsConnected(false)

      const offer = await pc.createOffer()
      await pc.setLocalDescription(offer)

      const answer = await negotiateWebRTC(offer, ephemeral_key, session_config.model)
      await pc.setRemoteDescription(new RTCSessionDescription(answer))

      // Create conversation in Firestore
      if (userId) {
        try {
          await startConversation(
            topic,
            'beginner',
            session_config.voice || 'shimmer'
          )
        } catch (err) {
          console.error('Failed to create conversation:', err)
        }
      }

      setIsConnected(true)
      onConnected()
    } catch (err) {
      console.error('Connection error:', err)
      onError(err instanceof Error ? err.message : 'Failed to connect')

      // Cleanup any partially initialized resources on error
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach(track => track.stop())
        mediaStreamRef.current = null
      }
      if (peerConnectionRef.current) {
        try {
          peerConnectionRef.current.close()
        } catch {
          // Ignore close errors
        }
        peerConnectionRef.current = null
      }
      if (dataChannelRef.current) {
        try {
          dataChannelRef.current.close()
        } catch {
          // Ignore close errors
        }
        dataChannelRef.current = null
      }
      if (audioElementRef.current) {
        audioElementRef.current.srcObject = null
        audioElementRef.current = null
      }
    } finally {
      setIsConnecting(false)
    }
  }, [userId, userToken, topic, inputMode, vocabReviewItemsRef, onServerEvent, onConnected, onError, startConversation, onRemoteStream, onSessionConfig])

  const disconnect = useCallback(async () => {
    // Close data channel
    if (dataChannelRef.current) {
      try {
        dataChannelRef.current.close()
      } catch (err) {
        console.error('Error closing data channel:', err)
      }
      dataChannelRef.current = null
    }

    // Stop all media tracks (microphone)
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach(track => {
        track.stop()
      })
      mediaStreamRef.current = null
    }

    // Close peer connection
    if (peerConnectionRef.current) {
      try {
        peerConnectionRef.current.close()
      } catch (err) {
        console.error('Error closing peer connection:', err)
      }
      peerConnectionRef.current = null
    }

    // Clean up audio element
    if (audioElementRef.current) {
      try {
        audioElementRef.current.pause()
        audioElementRef.current.srcObject = null
      } catch (err) {
        console.error('Error cleaning up audio element:', err)
      }
      audioElementRef.current = null
    }

    itemOrderRef.current.clear()
    orderCounterRef.current = 0
    setIsConnected(false)

    onDisconnected()
  }, [itemOrderRef, orderCounterRef, onDisconnected])

  return {
    isConnected,
    isConnecting,
    dataChannel: dataChannelRef.current,
    connect,
    disconnect,
  }
}
