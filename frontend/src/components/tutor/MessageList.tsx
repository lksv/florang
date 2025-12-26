import { useRef, useEffect } from 'react'
import { TranscriptItem } from './TranscriptItem'
import type { Message } from '../../hooks/useConversation'

export interface MessageListProps {
  messages: Message[]
  currentUserText: string
  currentAssistantText: string
  pendingToolCallCount: number
}

export function MessageList({
  messages,
  currentUserText,
  currentAssistantText,
  pendingToolCallCount
}: MessageListProps) {
  const messagesEndRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, currentUserText, currentAssistantText])

  return (
    <div className="conversation">
      {messages.map((msg) => (
        <TranscriptItem key={msg.id} message={msg} />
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
