import {
  collection,
  doc,
  addDoc,
  getDoc,
  getDocs,
  updateDoc,
  query,
  where,
  orderBy,
  limit,
  serverTimestamp,
  type Timestamp,
} from 'firebase/firestore'
import { db } from '../lib/firebase'
import {
  calculateSM2,
  calculateMasteryScore,
  calculateNextReviewDate,
  getDefaultSM2State,
  isMastered,
} from '../utils/sm2Algorithm'
import type { DetectedReason, Importance } from '../utils/vocabularyParser'

export interface VocabularyItem {
  id: string
  userId: string

  // Content
  term: string
  definition: string
  exampleSentence: string
  nativeTranslation?: string

  // Context
  sourceConversationId: string
  sourceTopic: string
  sourceContext: string
  detectedReason: DetectedReason

  // Priority & Importance
  importance: Importance
  frequency: number
  topicRelevance: string[]

  // SM-2 Algorithm Fields
  easeFactor: number
  interval: number
  repetitions: number
  nextReviewDate: Timestamp

  // Progress
  masteryScore: number
  status: 'active' | 'mastered' | 'archived'

  // Timestamps
  createdAt: Timestamp
  lastReviewedAt: Timestamp | null
}

export interface VocabularyReview {
  id: string
  reviewedAt: Timestamp
  quality: number
  responseTimeMs: number
  reviewType: 'flashcard' | 'quiz' | 'conversation'
  conversationId?: string
  previousEaseFactor: number
  previousInterval: number
  previousRepetitions: number
  newEaseFactor: number
  newInterval: number
  newRepetitions: number
}

export interface VocabularyStats {
  totalItems: number
  dueNow: number
  mastered: number
  averageMastery: number
}

export interface CreateVocabularyInput {
  term: string
  definition: string
  exampleSentence: string
  nativeTranslation?: string
  sourceConversationId: string
  sourceTopic: string
  sourceContext: string
  detectedReason: DetectedReason
  importance: Importance
  frequency: number
  topicRelevance: string[]
}

/**
 * Create a new vocabulary item with SM-2 defaults
 */
export async function createVocabularyItem(
  userId: string,
  input: CreateVocabularyInput
): Promise<string> {
  const vocabRef = collection(db, 'users', userId, 'vocabulary')

  const sm2State = getDefaultSM2State()

  const newItem = {
    userId,
    term: input.term,
    definition: input.definition,
    exampleSentence: input.exampleSentence,
    nativeTranslation: input.nativeTranslation || null,
    sourceConversationId: input.sourceConversationId,
    sourceTopic: input.sourceTopic,
    sourceContext: input.sourceContext,
    detectedReason: input.detectedReason,
    importance: input.importance,
    frequency: input.frequency,
    topicRelevance: input.topicRelevance,
    easeFactor: sm2State.easeFactor,
    interval: sm2State.interval,
    repetitions: sm2State.repetitions,
    nextReviewDate: serverTimestamp(), // Due immediately
    masteryScore: 0,
    status: 'active' as const,
    createdAt: serverTimestamp(),
    lastReviewedAt: null,
  }

  const docRef = await addDoc(vocabRef, newItem)
  return docRef.id
}

/**
 * Get vocabulary items that are due for review, sorted by importance
 */
export async function getDueVocabulary(
  userId: string,
  maxItems: number = 20
): Promise<VocabularyItem[]> {
  const vocabRef = collection(db, 'users', userId, 'vocabulary')
  const now = new Date()

  // Query active items that are due
  const q = query(
    vocabRef,
    where('status', '==', 'active'),
    where('nextReviewDate', '<=', now),
    orderBy('nextReviewDate', 'asc'),
    limit(maxItems * 2) // Get extra to sort by importance
  )

  const snapshot = await getDocs(q)
  const items = snapshot.docs.map(
    (doc) =>
      ({
        id: doc.id,
        ...doc.data(),
      }) as VocabularyItem
  )

  // Sort by importance (high > medium > low), then by frequency
  const importanceOrder: Record<Importance, number> = {
    high: 0,
    medium: 1,
    low: 2,
  }

  items.sort((a, b) => {
    const impDiff = importanceOrder[a.importance] - importanceOrder[b.importance]
    if (impDiff !== 0) return impDiff
    return b.frequency - a.frequency // Higher frequency first
  })

  return items.slice(0, maxItems)
}

/**
 * Get vocabulary items relevant to a specific topic for conversation review
 */
export async function getVocabularyForTopic(
  userId: string,
  topic: string,
  maxItems: number = 5
): Promise<VocabularyItem[]> {
  const vocabRef = collection(db, 'users', userId, 'vocabulary')
  const now = new Date()

  // Query items relevant to this topic that are due
  const q = query(
    vocabRef,
    where('topicRelevance', 'array-contains', topic),
    where('status', '==', 'active'),
    where('nextReviewDate', '<=', now),
    limit(maxItems * 2)
  )

  const snapshot = await getDocs(q)
  const items = snapshot.docs.map(
    (doc) =>
      ({
        id: doc.id,
        ...doc.data(),
      }) as VocabularyItem
  )

  // Sort by importance, then by lowest mastery (needs more practice)
  const importanceOrder: Record<Importance, number> = {
    high: 0,
    medium: 1,
    low: 2,
  }

  items.sort((a, b) => {
    const impDiff = importanceOrder[a.importance] - importanceOrder[b.importance]
    if (impDiff !== 0) return impDiff
    return a.masteryScore - b.masteryScore // Lower mastery first
  })

  return items.slice(0, maxItems)
}

/**
 * Get all vocabulary items for a user
 */
export async function getUserVocabulary(
  userId: string,
  statusFilter?: 'active' | 'mastered' | 'archived'
): Promise<VocabularyItem[]> {
  const vocabRef = collection(db, 'users', userId, 'vocabulary')

  let q
  if (statusFilter) {
    q = query(
      vocabRef,
      where('status', '==', statusFilter),
      orderBy('createdAt', 'desc')
    )
  } else {
    q = query(vocabRef, orderBy('createdAt', 'desc'))
  }

  const snapshot = await getDocs(q)
  return snapshot.docs.map(
    (doc) =>
      ({
        id: doc.id,
        ...doc.data(),
      }) as VocabularyItem
  )
}

/**
 * Submit a review and update SM-2 state
 */
export async function submitReview(
  userId: string,
  vocabId: string,
  quality: number,
  responseTimeMs: number,
  reviewType: 'flashcard' | 'quiz' | 'conversation',
  conversationId?: string
): Promise<VocabularyItem> {
  const vocabRef = doc(db, 'users', userId, 'vocabulary', vocabId)
  const vocabSnap = await getDoc(vocabRef)

  if (!vocabSnap.exists()) {
    throw new Error('Vocabulary item not found')
  }

  const current = vocabSnap.data() as VocabularyItem

  // Store previous state for review record
  const previous = {
    easeFactor: current.easeFactor,
    interval: current.interval,
    repetitions: current.repetitions,
  }

  // Apply SM-2 algorithm
  const newState = calculateSM2(
    current.easeFactor,
    current.interval,
    current.repetitions,
    quality
  )

  // Calculate mastery score
  const masteryScore = calculateMasteryScore(
    newState.repetitions,
    quality,
    current.masteryScore
  )

  // Calculate next review date
  const nextReviewDate = calculateNextReviewDate(newState.interval)

  // Check if mastered
  const status = isMastered(masteryScore, newState.interval)
    ? 'mastered'
    : 'active'

  // Update vocabulary item
  await updateDoc(vocabRef, {
    easeFactor: newState.easeFactor,
    interval: newState.interval,
    repetitions: newState.repetitions,
    nextReviewDate,
    masteryScore,
    status,
    lastReviewedAt: serverTimestamp(),
  })

  // Record review in subcollection
  const reviewsRef = collection(
    db,
    'users',
    userId,
    'vocabulary',
    vocabId,
    'reviews'
  )
  await addDoc(reviewsRef, {
    reviewedAt: serverTimestamp(),
    quality,
    responseTimeMs,
    reviewType,
    conversationId: conversationId || null,
    previousEaseFactor: previous.easeFactor,
    previousInterval: previous.interval,
    previousRepetitions: previous.repetitions,
    newEaseFactor: newState.easeFactor,
    newInterval: newState.interval,
    newRepetitions: newState.repetitions,
  })

  // Return updated item
  const updatedSnap = await getDoc(vocabRef)
  return {
    id: updatedSnap.id,
    ...updatedSnap.data(),
  } as VocabularyItem
}

/**
 * Get vocabulary statistics for a user
 */
export async function getVocabularyStats(
  userId: string
): Promise<VocabularyStats> {
  const all = await getUserVocabulary(userId)
  const now = new Date()

  const activeItems = all.filter((item) => item.status === 'active')
  const dueItems = activeItems.filter((item) => {
    const reviewDate = item.nextReviewDate?.toDate?.()
    return reviewDate && reviewDate <= now
  })
  const masteredItems = all.filter((item) => item.status === 'mastered')
  const avgMastery =
    all.length > 0
      ? all.reduce((sum, item) => sum + item.masteryScore, 0) / all.length
      : 0

  return {
    totalItems: all.length,
    dueNow: dueItems.length,
    mastered: masteredItems.length,
    averageMastery: Math.round(avgMastery),
  }
}

/**
 * Check if a term already exists in user's vocabulary
 */
export async function checkDuplicateTerm(
  userId: string,
  term: string
): Promise<boolean> {
  const vocabRef = collection(db, 'users', userId, 'vocabulary')
  const normalizedTerm = term.toLowerCase().trim()

  // Query for exact match (case-insensitive would require storing lowercase version)
  const q = query(vocabRef, where('term', '==', term.trim()), limit(1))

  const snapshot = await getDocs(q)
  return !snapshot.empty
}

/**
 * Get a single vocabulary item by ID
 */
export async function getVocabularyItem(
  userId: string,
  vocabId: string
): Promise<VocabularyItem | null> {
  const vocabRef = doc(db, 'users', userId, 'vocabulary', vocabId)
  const vocabSnap = await getDoc(vocabRef)

  if (!vocabSnap.exists()) {
    return null
  }

  return {
    id: vocabSnap.id,
    ...vocabSnap.data(),
  } as VocabularyItem
}

/**
 * Archive a vocabulary item (soft delete)
 */
export async function archiveVocabularyItem(
  userId: string,
  vocabId: string
): Promise<void> {
  const vocabRef = doc(db, 'users', userId, 'vocabulary', vocabId)
  await updateDoc(vocabRef, {
    status: 'archived',
  })
}
