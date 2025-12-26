import type { VocabularyItem } from '../services/vocabularyService'

const API_URL = import.meta.env.VITE_API_URL || ''

export interface SessionConfig {
  instructions: string
  voice?: string
  model: string
  input_audio_transcription?: {
    model: string
  }
  turn_detection?: {
    type: string
    threshold: number
    prefix_padding_ms: number
    silence_duration_ms: number
  } | null
  tools?: Array<{
    name: string
    type: string
    description?: string
    parameters?: Record<string, unknown>
  }>
  tool_choice?: string
}

export interface EphemeralSession {
  ephemeral_key: string
  session_config: SessionConfig
}

/**
 * Fetches an ephemeral session from the backend API
 */
export async function fetchEphemeralSession(
  idToken: string,
  topic: string,
  vocabularyReview: VocabularyItem[]
): Promise<EphemeralSession> {
  const sessionResponse = await fetch(`${API_URL}/api/session/create`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${idToken}`
    },
    body: JSON.stringify({
      topic,
      difficulty: 'beginner',
      vocabularyReview: vocabularyReview.length > 0 ? vocabularyReview : undefined
    })
  })

  if (!sessionResponse.ok) {
    const errorData = await sessionResponse.json()
    throw new Error(errorData.detail || 'Failed to create session')
  }

  return await sessionResponse.json()
}

/**
 * Negotiates WebRTC connection with OpenAI Realtime API
 */
export async function negotiateWebRTC(
  offer: RTCSessionDescriptionInit,
  ephemeralKey: string,
  model: string
): Promise<RTCSessionDescriptionInit> {
  if (!model) {
    throw new Error('Model not configured in session')
  }

  const sdpResponse = await fetch(`https://api.openai.com/v1/realtime?model=${model}`, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${ephemeralKey}`,
      'Content-Type': 'application/sdp'
    },
    body: offer.sdp
  })

  if (!sdpResponse.ok) {
    throw new Error('Failed to connect to OpenAI Realtime API')
  }

  const answerSdp = await sdpResponse.text()
  return { type: 'answer', sdp: answerSdp }
}
