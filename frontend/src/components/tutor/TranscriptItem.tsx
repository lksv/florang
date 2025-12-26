import type { Message } from '../../hooks/useConversation'

export interface TranscriptItemProps {
  message: Message
  isPartial?: boolean
  isPendingTranscript?: boolean
}

export function TranscriptItem({ message, isPartial, isPendingTranscript }: TranscriptItemProps) {
  const getClassName = () => {
    const classes = ['message', message.role]
    if (isPartial) classes.push('partial')
    if (isPendingTranscript) classes.push('pending-transcript')
    return classes.join(' ')
  }

  const getHeader = () => {
    if (isPendingTranscript) return 'AI heard you...'
    if (isPartial && message.role === 'user') return 'You (speaking...)'
    if (isPartial && message.role === 'assistant') return 'Tutor (responding...)'
    return message.role === 'user' ? 'You' : 'Tutor'
  }

  return (
    <div className={getClassName()}>
      <div className="message-header">{getHeader()}</div>

      {isPendingTranscript ? (
        <div className="message-text pending-text">
          Waiting for speech recognition to complete...
        </div>
      ) : message.role === 'user' && message.modelTranscript ? (
        <div className="transcripts-inline">
          <div className="transcript-item">
            <div className="transcript-label-inline">📝 Whisper:</div>
            <div className="message-text">{message.text}</div>
          </div>
          <div className="transcript-item">
            <div className="transcript-label-inline">
              🤖 AI ({message.confidence || 'high'}):
            </div>
            <div className="message-text">{message.modelTranscript}</div>
            {message.pronunciationNotes && (
              <div className="pronunciation-note-inline">
                💡 {typeof message.pronunciationNotes === 'string'
                  ? message.pronunciationNotes
                  : JSON.stringify(message.pronunciationNotes)}
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="message-text">{message.text}</div>
      )}
    </div>
  )
}
