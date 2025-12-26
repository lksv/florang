export interface TalkDockProps {
  isConnected: boolean
  inputMode: 'vad' | 'ptt'
  isPttPressed: boolean
  onPttMouseDown: () => void
  onPttMouseUp: () => void
  onDisconnect: () => void
}

export function TalkDock({
  isConnected,
  inputMode,
  isPttPressed,
  onPttMouseDown,
  onPttMouseUp,
  onDisconnect
}: TalkDockProps) {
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
