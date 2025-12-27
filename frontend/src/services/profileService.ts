/**
 * Profile Service
 * Handles student profile API calls
 */

export interface StudentProfile {
  level: 'beginner' | 'elementary' | 'intermediate'
  age_group: 'child' | 'teen' | 'adult'
  interests: string[]
  gamification_level: number
  custom_instructions?: string | null
  vad_threshold?: number
  vad_silence_duration_ms?: number
  input_mode: 'ptt' | 'vad'
}

const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000'

/**
 * Get student profile
 */
export async function getProfile(authToken: string): Promise<StudentProfile> {
  const response = await fetch(`${API_BASE_URL}/api/profile`, {
    headers: {
      Authorization: `Bearer ${authToken}`,
    },
  })

  if (!response.ok) {
    throw new Error('Failed to get profile')
  }

  return response.json()
}

/**
 * Update student profile
 */
export async function updateProfile(
  authToken: string,
  updates: Partial<StudentProfile>
): Promise<void> {
  const response = await fetch(`${API_BASE_URL}/api/profile`, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${authToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(updates),
  })

  if (!response.ok) {
    throw new Error('Failed to update profile')
  }
}
