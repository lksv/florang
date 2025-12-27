import { useRef, useEffect } from 'react'
import { TranscriptItem } from './TranscriptItem'
import type { Message } from '../../hooks/useConversation'

export interface MessageListProps {
  messages: Message[]
  currentUserText: string
  currentAssistantText: string
  pendingToolCallCount: number
  // Audio replay props
  onPlayAudio?: (messageId: string) => Promise<void>
  hasAudio?: (messageId: string) => boolean
  // Clarification props
  onRequestClarification?: (messageId: string, messageText: string) => void
  clarificationPending?: boolean
}

export function MessageList({
  messages,
  currentUserText,
  currentAssistantText,
  pendingToolCallCount,
  onPlayAudio,
  hasAudio,
  onRequestClarification,
  clarificationPending,
}: MessageListProps) {
  const messagesEndRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, currentUserText, currentAssistantText])

  // Find last 5 assistant messages for play button
  const assistantMessages = messages.filter(m => m.role === 'assistant')
  const recentAssistantIds = new Set(
    assistantMessages.slice(-5).map(m => m.id)
  )
  // Find the last assistant message for help button
  const lastAssistantMessage = assistantMessages[assistantMessages.length - 1]

  return (
    <div className="conversation">
      {messages.map((msg) => (
        <TranscriptItem
          key={msg.id}
          message={msg}
          showPlayButton={
            msg.role === 'assistant' &&
            recentAssistantIds.has(msg.id) &&
            hasAudio?.(msg.id)
          }
          onPlayAudio={onPlayAudio}
          showHelpButton={
            msg.role === 'assistant' &&
            msg.id === lastAssistantMessage?.id &&
            !clarificationPending
          }
          onRequestClarification={onRequestClarification}
        />
      ))}

      {currentUserText && (
        <TranscriptItem
          message={{
            id: 'current-user',
            role: 'user',
            text: currentUserText,
            timestamp: new Date(),
            order: 0,
          }}
          isPartial={true}
        />
      )}

      {pendingToolCallCount > 0 && (
        <TranscriptItem
          message={{
            id: 'pending-transcript',
            role: 'user',
            text: '',
            timestamp: new Date(),
            order: 0,
          }}
          isPendingTranscript={true}
        />
      )}

      {currentAssistantText && (
        <TranscriptItem
          message={{
            id: 'current-assistant',
            role: 'assistant',
            text: currentAssistantText,
            timestamp: new Date(),
            order: 0,
          }}
          isPartial={true}
        />
      )}

      <div ref={messagesEndRef} />
    </div>
  )
}
