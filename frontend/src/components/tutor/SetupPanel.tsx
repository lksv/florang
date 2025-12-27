export interface Topic {
  id: string
  name: string
  description: string
}

export interface SetupPanelProps {
  currentTopic?: Topic
}

export function SetupPanel({ currentTopic }: SetupPanelProps) {
  return (
    <section className="setup-panel">
      {currentTopic ? (
        <div className="panel-card topic-card">
          <div className="panel-title">Current Lesson</div>
          <div className="current-topic">
            <h3>{currentTopic.name}</h3>
            <p>{currentTopic.description}</p>
          </div>
        </div>
      ) : (
        <div className="panel-card topic-card">
          <div className="panel-title">Loading lesson...</div>
        </div>
      )}
    </section>
  )
}
