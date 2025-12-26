import { useRef, useState } from 'react'

export interface TalkDockProps {
  isConnected: boolean
  inputMode: 'vad' | 'ptt'
  isPttPressed: boolean
  onPttMouseDown: () => void
  onPttMouseUp: () => void
  onDisconnect: () => void
  onSendTextMessage: (text: string) => void
  onTextInputFocusChange: (focused: boolean) => void
}

export function TalkDock({
  isConnected,
  inputMode,
  isPttPressed,
  onPttMouseDown,
  onPttMouseUp,
  onDisconnect,
  onSendTextMessage,
  onTextInputFocusChange,
}: TalkDockProps) {
  const [text, setText] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)

  const handleSend = () => {
    const trimmed = text.trim()
    if (!trimmed) return
    onSendTextMessage(trimmed)
    setText('')
    inputRef.current?.focus()
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      handleSend()
    }
  }

  const handleFocus = () => {
    onTextInputFocusChange(true)
  }

  const handleBlur = () => {
    onTextInputFocusChange(false)
  }

  return (
    <div className={`talk-dock ${isConnected ? 'connected' : 'disconnected'}`}>
      {isConnected ? (
        <>
          {inputMode === 'ptt' ? (
            <button
              className={`ptt-button ${isPttPressed ? 'recording' : ''}`}
              onMouseDown={onPttMouseDown}
              onMouseUp={onPttMouseUp}
              onMouseLeave={() => isPttPressed && onPttMouseUp()}
              onTouchStart={(e) => { e.preventDefault(); onPttMouseDown(); }}
              onTouchEnd={(e) => { e.preventDefault(); onPttMouseUp(); }}
            >
              <div className="ptt-icon">
                {isPttPressed ? '🔴' : '🎙️'}
              </div>
              <div className="ptt-text">
                {isPttPressed ? 'Recording...' : 'Hold to Speak'}
              </div>
              <div className="ptt-hint">Hold Space</div>
            </button>
          ) : (
            <div className="vad-orb">
              <span className="vad-pulse" />
              <div>
                <div className="vad-title">Auto-detect on</div>
                <div className="vad-subtitle">Speak naturally. We are listening.</div>
              </div>
            </div>
          )}

          {/* Text Input Section */}
          <div className="text-input-section">
            <input
              ref={inputRef}
              type="text"
              className="text-input-field"
              placeholder="Type a message..."
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={handleKeyDown}
              onFocus={handleFocus}
              onBlur={handleBlur}
              disabled={!isConnected}
            />
            <button
              className="text-send-button"
              onClick={handleSend}
              disabled={!isConnected || !text.trim()}
            >
              Send
            </button>
          </div>

          <button onClick={onDisconnect} className="dock-end">
            End
          </button>
        </>
      ) : (
        <div className="dock-idle">
          Select a topic and start a conversation to see the live transcript.
        </div>
      )}
    </div>
  )
}
