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

export interface Conversation {
  id: string
  userId: string
  startedAt: Timestamp
  endedAt: Timestamp | null
  durationMs: number | null
  topic: string
  difficulty: string
  voice: string
  messageCount: number
  userMessageCount: number
  assistantMessageCount: number
  status: 'active' | 'completed' | 'error'
  errorMessage: string | null
  // Credit tracking fields
  totalCredits?: number
  totalTokens?: number
  inputTokens?: number
  outputTokens?: number
  inputAudioTokens?: number
  outputAudioTokens?: number
  cachedTokens?: number
  audioDurationSeconds?: number
  functionCallCount?: number
  lastUpdated?: Timestamp
}

export interface ConversationMessage {
  id: string
  role: 'user' | 'assistant'
  text: string
  modelTranscript?: string  // Model's understanding of what student said
  confidence?: string        // Confidence level (high/medium/low)
  pronunciationNotes?: string // Optional pronunciation observations
  rawText?: string  // Original text with VOCAB_DETECTED markers (for debugging)
  timestamp: Timestamp
  order: number
  // Credit tracking fields
  totalTokens?: number
  inputTokens?: number
  outputTokens?: number
  audioDurationSeconds?: number
  creditsConsumed?: number
}

export interface ToolCall {
  id: string
  callId: string              // OpenAI call_id
  functionName: string        // 'report_vocabulary' | 'report_vocabulary_review'
  arguments: Record<string, unknown>
  output: Record<string, unknown>
  timestamp: Timestamp
  order: number               // To interleave with messages
  // Credit tracking fields
  creditsConsumed?: number
}

export async function createConversation(
  userId: string,
  topic: string,
  difficulty: string,
  voice: string = 'shimmer'
): Promise<string> {
  const conversationsRef = collection(db, 'conversations')

  const newConversation = {
    userId,
    startedAt: serverTimestamp(),
    endedAt: null,
    durationMs: null,
    topic,
    difficulty,
    voice,
    messageCount: 0,
    userMessageCount: 0,
    assistantMessageCount: 0,
    status: 'active' as const,
    errorMessage: null,
  }

  const docRef = await addDoc(conversationsRef, newConversation)
  return docRef.id
}

export async function addMessage(
  conversationId: string,
  message: {
    id: string
    role: 'user' | 'assistant'
    text: string
    rawText?: string
    modelTranscript?: string
    confidence?: string
    pronunciationNotes?: string
    order: number
  }
): Promise<void> {
  const messagesRef = collection(db, 'conversations', conversationId, 'messages')

  await addDoc(messagesRef, {
    id: message.id,
    role: message.role,
    text: message.text,
    ...(message.rawText && { rawText: message.rawText }),
    ...(message.modelTranscript && { modelTranscript: message.modelTranscript }),
    ...(message.confidence && { confidence: message.confidence }),
    ...(message.pronunciationNotes && { pronunciationNotes: message.pronunciationNotes }),
    timestamp: serverTimestamp(),
    order: message.order,
  })

  // Update conversation message counts
  const conversationRef = doc(db, 'conversations', conversationId)
  const conversationSnap = await getDoc(conversationRef)

  if (conversationSnap.exists()) {
    const data = conversationSnap.data()
    await updateDoc(conversationRef, {
      messageCount: (data.messageCount || 0) + 1,
      userMessageCount: message.role === 'user'
        ? (data.userMessageCount || 0) + 1
        : data.userMessageCount || 0,
      assistantMessageCount: message.role === 'assistant'
        ? (data.assistantMessageCount || 0) + 1
        : data.assistantMessageCount || 0,
    })
  }
}

export async function updateMessage(
  conversationId: string,
  messageId: string,
  updates: {
    modelTranscript?: string
    confidence?: string
    pronunciationNotes?: string
  },
  retries = 5
): Promise<void> {
  const messagesRef = collection(db, 'conversations', conversationId, 'messages')
  const q = query(messagesRef, where('id', '==', messageId))

  // Retry logic - message might not be saved yet (race condition)
  for (let attempt = 0; attempt < retries; attempt++) {
    const snapshot = await getDocs(q)

    if (!snapshot.empty) {
      // Filter out undefined values - Firestore doesn't accept them
      const cleanUpdates = Object.fromEntries(
        Object.entries(updates).filter(([, value]) => value !== undefined)
      )

      const docRef = snapshot.docs[0].ref
      await updateDoc(docRef, cleanUpdates)
      return
    }

    // Wait before retry (exponential backoff: 100ms, 200ms, 400ms, 800ms, 1600ms)
    if (attempt < retries - 1) {
      await new Promise(resolve => setTimeout(resolve, 100 * Math.pow(2, attempt)))
    }
  }

  throw new Error(`Message not found after ${retries} retries: ${messageId}`)
}

export async function endConversation(
  conversationId: string,
  status: 'completed' | 'error' = 'completed',
  errorMessage: string | null = null
): Promise<void> {
  const conversationRef = doc(db, 'conversations', conversationId)
  const conversationSnap = await getDoc(conversationRef)

  if (conversationSnap.exists()) {
    const data = conversationSnap.data()
    const startedAt = data.startedAt?.toDate?.() || new Date()
    const endedAt = new Date()
    const durationMs = endedAt.getTime() - startedAt.getTime()

    await updateDoc(conversationRef, {
      endedAt: serverTimestamp(),
      durationMs,
      status,
      errorMessage,
    })
  }
}

export async function getUserConversations(
  userId: string,
  maxResults: number = 20
): Promise<Conversation[]> {
  const conversationsRef = collection(db, 'conversations')
  const q = query(
    conversationsRef,
    where('userId', '==', userId),
    orderBy('startedAt', 'desc'),
    limit(maxResults)
  )

  const snapshot = await getDocs(q)
  return snapshot.docs.map(doc => ({
    id: doc.id,
    ...doc.data(),
  } as Conversation))
}

export async function getConversationMessages(
  conversationId: string
): Promise<ConversationMessage[]> {
  const messagesRef = collection(db, 'conversations', conversationId, 'messages')
  const q = query(messagesRef, orderBy('order', 'asc'))

  const snapshot = await getDocs(q)
  return snapshot.docs.map(doc => ({
    ...doc.data(),
  } as ConversationMessage))
}

export async function getConversation(
  conversationId: string
): Promise<Conversation | null> {
  const conversationRef = doc(db, 'conversations', conversationId)
  const conversationSnap = await getDoc(conversationRef)

  if (!conversationSnap.exists()) {
    return null
  }

  return {
    id: conversationSnap.id,
    ...conversationSnap.data(),
  } as Conversation
}

export async function addToolCall(
  conversationId: string,
  toolCall: {
    callId: string
    functionName: string
    arguments: Record<string, unknown>
    output: Record<string, unknown>
    order: number
  }
): Promise<void> {
  const toolCallsRef = collection(db, 'conversations', conversationId, 'toolCalls')

  await addDoc(toolCallsRef, {
    callId: toolCall.callId,
    functionName: toolCall.functionName,
    arguments: toolCall.arguments,
    output: toolCall.output,
    timestamp: serverTimestamp(),
    order: toolCall.order,
  })
}

export async function getConversationToolCalls(
  conversationId: string
): Promise<ToolCall[]> {
  const toolCallsRef = collection(db, 'conversations', conversationId, 'toolCalls')
  const q = query(toolCallsRef, orderBy('order', 'asc'))

  const snapshot = await getDocs(q)
  return snapshot.docs.map(doc => ({
    id: doc.id,
    ...doc.data(),
  } as ToolCall))
}
