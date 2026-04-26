import { FileDiff, GitBranch, Radio, Square, TerminalSquare } from "lucide-react";
import type { Mission, MissionEvent, ReviewBundle } from "@shared/contracts";

interface RightPanelProps {
  selectedMission?: Mission;
  events: MissionEvent[];
  reviewBundle?: ReviewBundle;
  onStopMission(missionId: string): Promise<void>;
}

export function RightPanel({ selectedMission, events, reviewBundle, onStopMission }: RightPanelProps) {
  return (
    <aside className="panel right-panel">
      <section className="panel-section">
        <div className="section-title">
          <Radio size={16} />
          <span>Mission Status</span>
        </div>
        {selectedMission ? (
          <div className="mission-card">
            <div className={`status-pill ${selectedMission.status}`}>{selectedMission.status}</div>
            <h2>{selectedMission.prompt}</h2>
            <div className="meta-row">
              <GitBranch size={14} />
              <span>{selectedMission.branchName}</span>
            </div>
            <div className="meta-row">
              <TerminalSquare size={14} />
              <span>{selectedMission.sandboxMode}</span>
            </div>
            <button className="danger-button" onClick={() => void onStopMission(selectedMission.id)}>
              <Square size={14} />
              Stop mission
            </button>
          </div>
        ) : (
          <div className="empty-state">Select or create a mission.</div>
        )}
      </section>

      <section className="panel-section">
        <div className="section-title">
          <FileDiff size={16} />
          <span>Review Bundle</span>
        </div>
        {reviewBundle ? (
          <div className="review-bundle">
            <div className={`recommendation ${reviewBundle.recommendedAction}`}>{reviewBundle.recommendedAction}</div>
            <pre>{reviewBundle.diffSummary}</pre>
            <div className="changed-files">
              {reviewBundle.changedFiles.map((file) => (
                <span key={`${file.status}-${file.path}`}>
                  {file.status} {file.path}
                </span>
              ))}
              {reviewBundle.changedFiles.length === 0 && <span>No changed files yet.</span>}
            </div>
          </div>
        ) : (
          <div className="empty-state">No review data yet.</div>
        )}
      </section>

      <section className="panel-section grow">
        <div className="section-title">
          <TerminalSquare size={16} />
          <span>Event Stream</span>
        </div>
        <div className="event-log">
          {events.map((event) => (
            <div key={event.id} className={`event-row ${event.level}`}>
              <span>{new Date(event.createdAt).toLocaleTimeString()}</span>
              <p>{event.message}</p>
            </div>
          ))}
        </div>
      </section>
    </aside>
  );
}
