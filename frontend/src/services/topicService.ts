/**
 * Topic Service
 * Handles topic API calls (global + custom topics)
 */

export interface Topic {
  id: string
  name: string
  description: string
  isCustom: boolean
  practicePhrases?: string[]
  additionalInstructions?: string
}

export interface CustomTopicCreate {
  name: string
  description: string
  practice_phrases?: string[]
  additional_instructions?: string
}

export interface CustomTopicUpdate {
  name?: string
  description?: string
  practice_phrases?: string[]
  additional_instructions?: string
  is_active?: boolean
}

const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000'

/**
 * Get all topics (global + custom)
 */
export async function getTopics(authToken: string): Promise<Topic[]> {
  const response = await fetch(`${API_BASE_URL}/api/topics`, {
    headers: {
      Authorization: `Bearer ${authToken}`,
    },
  })

  if (!response.ok) {
    throw new Error('Failed to get topics')
  }

  const data = await response.json()
  return data.topics
}

/**
 * Get custom topics only
 */
export async function getCustomTopics(authToken: string): Promise<Topic[]> {
  const response = await fetch(`${API_BASE_URL}/api/topics/custom`, {
    headers: {
      Authorization: `Bearer ${authToken}`,
    },
  })

  if (!response.ok) {
    throw new Error('Failed to get custom topics')
  }

  const data = await response.json()
  return data.topics
}

/**
 * Create a custom topic
 */
export async function createCustomTopic(
  authToken: string,
  topic: CustomTopicCreate
): Promise<string> {
  const response = await fetch(`${API_BASE_URL}/api/topics/custom`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${authToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(topic),
  })

  if (!response.ok) {
    throw new Error('Failed to create custom topic')
  }

  const data = await response.json()
  return data.id
}

/**
 * Update a custom topic
 */
export async function updateCustomTopic(
  authToken: string,
  topicId: string,
  updates: CustomTopicUpdate
): Promise<void> {
  const response = await fetch(`${API_BASE_URL}/api/topics/custom/${topicId}`, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${authToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(updates),
  })

  if (!response.ok) {
    throw new Error('Failed to update custom topic')
  }
}

/**
 * Delete (archive) a custom topic
 */
export async function deleteCustomTopic(
  authToken: string,
  topicId: string
): Promise<void> {
  const response = await fetch(`${API_BASE_URL}/api/topics/custom/${topicId}`, {
    method: 'DELETE',
    headers: {
      Authorization: `Bearer ${authToken}`,
    },
  })

  if (!response.ok) {
    throw new Error('Failed to delete custom topic')
  }
}
