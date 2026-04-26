import { Bot, FolderGit2, FolderOpen, Plus, RefreshCw, ScrollText, X } from "lucide-react";
import { useState } from "react";
import type { ProjectTemplate, Quest, RuntimeDetection, Workspace } from "@shared/contracts";

interface LeftPanelProps {
  runtimes: RuntimeDetection[];
  workspaces: Workspace[];
  quests: Quest[];
  selectedWorkspaceId?: string;
  defaultProjectParentPath: string;
  onPickWorkspace(): Promise<void>;
  onCreateProject(
    name: string,
    template: ProjectTemplate,
    locationMode: "default" | "choose",
  ): Promise<boolean>;
  onSelectWorkspace(workspaceId: string): Promise<void>;
  onUseQuest(prompt: string): void;
  onRefreshQuests(): Promise<void>;
}

export function LeftPanel({
  runtimes,
  workspaces,
  quests,
  selectedWorkspaceId,
  defaultProjectParentPath,
  onPickWorkspace,
  onCreateProject,
  onSelectWorkspace,
  onUseQuest,
  onRefreshQuests,
}: LeftPanelProps) {
  const [newProjectOpen, setNewProjectOpen] = useState(false);
  const [projectName, setProjectName] = useState("");
  const [template, setTemplate] = useState<ProjectTemplate>("typescript");
  const [busy, setBusy] = useState(false);

  async function createProject(locationMode: "default" | "choose") {
    if (!projectName.trim()) {
      return;
    }
    setBusy(true);
    try {
      const created = await onCreateProject(projectName.trim(), template, locationMode);
      if (created) {
        setProjectName("");
        setTemplate("typescript");
        setNewProjectOpen(false);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <aside className="panel left-panel">
      <section className="panel-section">
        <div className="section-title">
          <FolderGit2 size={16} />
          <span>Workspaces</span>
        </div>
        <div className="workspace-actions">
          <button className="action-button" disabled={busy} onClick={() => void onPickWorkspace()}>
            <FolderOpen size={15} />
            Open workspace
          </button>
          <button className="action-button" disabled={busy} onClick={() => setNewProjectOpen(true)}>
            <Plus size={15} />
            New project
          </button>
        </div>
        <div className="workspace-list">
          {workspaces.map((workspace) => (
            <button
              key={workspace.id}
              className={workspace.id === selectedWorkspaceId ? "list-row active" : "list-row"}
              onClick={() => void onSelectWorkspace(workspace.id)}
            >
              <strong>{workspace.name}</strong>
              <span>{workspace.rootPath}</span>
            </button>
          ))}
        </div>
      </section>

      {newProjectOpen && (
        <div className="modal-backdrop">
          <form className="project-modal" onSubmit={(event) => event.preventDefault()}>
            <div className="modal-header">
              <strong>Create Project</strong>
              <button type="button" className="icon-button" onClick={() => setNewProjectOpen(false)} title="Close">
                <X size={14} />
              </button>
            </div>
            <label>
              <span>Project name</span>
              <input
                value={projectName}
                onChange={(event) => setProjectName(event.target.value)}
                placeholder="agent-lab"
                autoFocus
              />
            </label>
            <div className="default-location">
              <span>Default location</span>
              <strong>{defaultProjectParentPath}</strong>
            </div>
            <div className="template-grid">
              {projectTemplates.map((option) => (
                <button
                  type="button"
                  key={option.id}
                  className={template === option.id ? "template-card active" : "template-card"}
                  onClick={() => setTemplate(option.id)}
                >
                  <strong>{option.label}</strong>
                  <span>{option.description}</span>
                </button>
              ))}
            </div>
            <div className="project-actions">
              <button
                className="primary-button"
                type="button"
                disabled={busy || !projectName.trim()}
                onClick={() => void createProject("default")}
              >
                <Plus size={15} />
                Create in default folder
              </button>
              <button
                className="secondary-button"
                type="button"
                disabled={busy || !projectName.trim()}
                onClick={() => void createProject("choose")}
              >
                <FolderOpen size={15} />
                Choose folder
              </button>
            </div>
          </form>
        </div>
      )}

      <section className="panel-section">
        <div className="section-title">
          <Bot size={16} />
          <span>Agent Barracks</span>
        </div>
        <div className="runtime-grid">
          {runtimes.map((runtime) => (
            <div key={runtime.runtime} className={`runtime-card ${runtime.status}`}>
              <strong>{runtime.displayName}</strong>
              <span>{runtime.version ?? runtime.detail ?? runtime.status}</span>
            </div>
          ))}
        </div>
      </section>

      <section className="panel-section grow">
        <div className="section-title">
          <ScrollText size={16} />
          <span>Quest Board</span>
          <button className="icon-button" onClick={() => void onRefreshQuests()} title="Refresh quests">
            <RefreshCw size={14} />
          </button>
        </div>
        <div className="quest-list">
          {quests.map((quest) => (
            <button key={quest.id} className="quest-card" onClick={() => onUseQuest(quest.prompt)}>
              <span className={`priority ${quest.priority}`}>{quest.priority}</span>
              <strong>{quest.title}</strong>
              <small>{quest.source}</small>
            </button>
          ))}
        </div>
      </section>
    </aside>
  );
}

const projectTemplates: Array<{ id: ProjectTemplate; label: string; description: string }> = [
  {
    id: "typescript",
    label: "TypeScript App",
    description: "Scaffold a small OOP-friendly TypeScript project.",
  },
  {
    id: "agentcraft-plugin",
    label: "Agent Plugin",
    description: "Create a typed plugin-shaped workspace for AgentCraft experiments.",
  },
  {
    id: "blank",
    label: "Blank Git",
    description: "Create a clean Git repo with AgentCraft instructions only.",
  },
];
