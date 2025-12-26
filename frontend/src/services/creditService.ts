/**
 * Credit service API calls
 */

export interface CreditSummary {
  total_credits: number
  total_conversations: number
  total_tokens: number
  total_input_tokens: number
  total_output_tokens: number
  total_audio_duration_seconds: number
  total_input_audio_tokens: number
  total_output_audio_tokens: number
  total_function_calls: number
  average_credits_per_conversation: number
}

export interface ConversationCredits {
  conversation_id: string
  total_credits: number
  total_tokens: number
  input_tokens: number
  output_tokens: number
  input_audio_tokens: number
  output_audio_tokens: number
  cached_tokens: number
  audio_duration_seconds: number
  function_call_count: number
  message_count: number
  breakdown: MessageCreditBreakdown[]
}

export interface MessageCreditBreakdown {
  message_id: string
  role: string
  credits: number
  total_tokens: number
  input_tokens: number
  output_tokens: number
  audio_duration_seconds: number
}

export interface CreditsUpdate {
  total_tokens: number
  input_tokens: number
  output_tokens: number
  input_audio_tokens: number
  output_audio_tokens: number
  cached_tokens: number
  audio_duration_seconds: number
  function_call_count: number
  message_id?: string
}

export interface CreditsUpdateResponse {
  credits_updated: number
  total_tokens: number
  formatted_credits: string
}

/**
 * Get credit summary from backend
 *
 * @param token - Firebase auth token
 * @returns User's credit summary
 */
export async function getCreditSummary(token: string): Promise<CreditSummary> {
  const apiUrl = import.meta.env.VITE_API_URL || 'http://localhost:8000'
  const response = await fetch(`${apiUrl}/api/credits/summary`, {
    headers: {
      'Authorization': `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
  })

  if (!response.ok) {
    throw new Error(`Failed to fetch credit summary: ${response.statusText}`)
  }

  return response.json()
}

/**
 * Get conversation credit breakdown
 *
 * @param conversationId - The conversation ID
 * @param token - Firebase auth token
 * @returns Conversation credit details
 */
export async function getConversationCredits(
  conversationId: string,
  token: string
): Promise<ConversationCredits> {
  const apiUrl = import.meta.env.VITE_API_URL || 'http://localhost:8000'
  const response = await fetch(`${apiUrl}/api/conversations/${conversationId}/credits`, {
    headers: {
      'Authorization': `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
  })

  if (!response.ok) {
    throw new Error(`Failed to fetch conversation credits: ${response.statusText}`)
  }

  return response.json()
}

/**
 * Update credits for a conversation
 *
 * @param conversationId - The conversation ID
 * @param token - Firebase auth token
 * @param usage - Usage data to add
 * @returns Updated credits response
 */
export async function updateConversationCredits(
  conversationId: string,
  token: string,
  usage: CreditsUpdate
): Promise<CreditsUpdateResponse> {
  const apiUrl = import.meta.env.VITE_API_URL || 'http://localhost:8000'
  const response = await fetch(`${apiUrl}/api/conversations/${conversationId}/credits`, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      total_tokens: usage.total_tokens,
      input_tokens: usage.input_tokens,
      output_tokens: usage.output_tokens,
      input_audio_tokens: usage.input_audio_tokens,
      output_audio_tokens: usage.output_audio_tokens,
      cached_tokens: usage.cached_tokens,
      audio_duration_seconds: usage.audio_duration_seconds,
      function_call_count: usage.function_call_count,
      message_id: usage.message_id,
    }),
  })

  if (!response.ok) {
    throw new Error(`Failed to update credits: ${response.statusText}`)
  }

  return response.json()
}
