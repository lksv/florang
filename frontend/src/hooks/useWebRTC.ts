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
  } = options

  const [isConnected, setIsConnected] = useState(false)
  const [isConnecting, setIsConnecting] = useState(false)

  const peerConnectionRef = useRef<RTCPeerConnection | null>(null)
  const dataChannelRef = useRef<RTCDataChannel | null>(null)
  const audioElementRef = useRef<HTMLAudioElement | null>(null)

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

      const pc = new RTCPeerConnection()
      peerConnectionRef.current = pc

      const audioEl = document.createElement('audio')
      audioEl.autoplay = true
      audioElementRef.current = audioEl

      pc.ontrack = (event) => {
        audioEl.srcObject = event.streams[0]
      }

      const mediaStream = await navigator.mediaDevices.getUserMedia({ audio: true })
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

        setTimeout(() => {
          dc.send(JSON.stringify({
            type: 'conversation.item.create',
            item: {
              type: 'message',
              role: 'user',
              content: [{
                type: 'input_text',
                text: 'Hello! Please greet me and introduce yourself as my English tutor.'
              }]
            }
          }))
          setTimeout(() => {
            dc.send(JSON.stringify({ type: 'response.create' }))
          }, 100)
        }, 500)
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
    } finally {
      setIsConnecting(false)
    }
  }, [userId, userToken, topic, inputMode, vocabReviewItemsRef, onServerEvent, onConnected, onError, startConversation])

  const disconnect = useCallback(async () => {
    if (dataChannelRef.current) {
      dataChannelRef.current.close()
      dataChannelRef.current = null
    }
    if (peerConnectionRef.current) {
      peerConnectionRef.current.close()
      peerConnectionRef.current = null
    }
    if (audioElementRef.current) {
      audioElementRef.current.srcObject = null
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
