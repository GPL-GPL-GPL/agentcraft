import { BookOpen, Boxes, FolderOpen, FolderPlus, Hammer, RefreshCw, Send, Shield, Swords, UserPlus, Wrench, X } from "lucide-react";
import { useMemo, useState } from "react";
import type { ReactNode } from "react";
import type {
  AgentRole,
  AgentRuntime,
  AgentUnitEntity,
  BuildingEntity,
  Mission,
  ProjectTemplate,
  RuntimeDetection,
  SandboxMode,
} from "@shared/contracts";
import { COMMAND_TILE_VISUALS } from "../visuals/assetManifest";
import type { CommandTileVisual } from "../visuals/assetManifest";

interface CommandBarProps {
  disabled: boolean;
  prompt: string;
  runtimes: RuntimeDetection[];
  selectedRuntime: AgentRuntime;
  requestedSandboxMode: SandboxMode;
  selectedMission?: Mission;
  selectedBuilding?: BuildingEntity;
  selectedAgent?: AgentUnitEntity;
  selectedWorkspaceName?: string;
  onPromptChange(prompt: string): void;
  onRuntimeChange(runtime: AgentRuntime): void;
  onSandboxChange(mode: SandboxMode): void;
  onCreateMission(prompt: string, role?: AgentRole, runtime?: AgentRuntime): Promise<void>;
  onSendPrompt(missionId: string, prompt: string): Promise<void>;
  onPickWorkspace(): Promise<void>;
  onCreateProject(name: string, template: ProjectTemplate, locationMode: "default" | "choose"): Promise<boolean>;
  onRefreshQuests(): Promise<void>;
  onClearSelection(): void;
}

interface CommandTile {
  id: string;
  label: string;
  description: string;
  icon: ReactNode;
  enabled: boolean;
  visual?: CommandTileVisual;
  action?: () => void | Promise<void>;
}

export function CommandBar({
  disabled,
  prompt,
  runtimes,
  selectedRuntime,
  requestedSandboxMode,
  selectedMission,
  selectedBuilding,
  selectedAgent,
  selectedWorkspaceName,
  onPromptChange,
  onRuntimeChange,
  onSandboxChange,
  onCreateMission,
  onSendPrompt,
  onPickWorkspace,
  onCreateProject,
  onRefreshQuests,
  onClearSelection,
}: CommandBarProps) {
  const [operatorPrompt, setOperatorPrompt] = useState("");
  const [projectName, setProjectName] = useState("");
  const [projectTemplate, setProjectTemplate] = useState<ProjectTemplate>("typescript");
  const [spawnRole, setSpawnRole] = useState<AgentRole>("builder");
  const availableRuntimes = runtimes.filter((runtime) => runtime.status === "available");

  const commandTiles = useMemo<CommandTile[]>(() => {
    if (selectedBuilding?.type === "town-hall") {
      return attachTileVisuals([
        {
          id: "open-workspace",
          label: "Open",
          description: "Select an existing Git workspace.",
          icon: <FolderOpen size={18} />,
          enabled: true,
          action: onPickWorkspace,
        },
        {
          id: "new-default",
          label: "Create",
          description: "Create this project under the default projects folder.",
          icon: <FolderPlus size={18} />,
          enabled: Boolean(projectName.trim()),
          action: async () => {
            const created = await onCreateProject(projectName, projectTemplate, "default");
            if (created) {
              setProjectName("");
            }
          },
        },
        {
          id: "new-choose",
          label: "Locate",
          description: "Choose a folder, then create this project there.",
          icon: <FolderPlus size={18} />,
          enabled: Boolean(projectName.trim()),
          action: async () => {
            const created = await onCreateProject(projectName, projectTemplate, "choose");
            if (created) {
              setProjectName("");
            }
          },
        },
      ]);
    }

    if (selectedBuilding?.type === "barracks") {
      return attachTileVisuals([
        {
          id: "spawn-agent",
          label: "Spawn",
          description: "Spawn the selected role and runtime from the Barracks.",
          icon: <UserPlus size={18} />,
          enabled: Boolean(prompt.trim()) && !disabled,
          action: () => onCreateMission(prompt, spawnRole, selectedRuntime),
        },
      ]);
    }

    if (selectedBuilding?.type === "scout-tower") {
      return attachTileVisuals([
        {
          id: "refresh-quests",
          label: "Scout",
          description: "Refresh generated maintenance quests for the selected project.",
          icon: <RefreshCw size={18} />,
          enabled: true,
          action: onRefreshQuests,
        },
      ]);
    }

    if (selectedBuilding) {
      return attachTileVisuals(selectedBuilding.commands.map((command) => ({
        id: command.id,
        label: command.label,
        description: command.description,
        icon: buildingCommandIcon(selectedBuilding),
        enabled: command.enabled,
      })));
    }

    if (selectedAgent) {
      return attachTileVisuals([
        {
          id: "send-agent-prompt",
          label: "Send",
          description: "Send a follow-up to the selected live agent.",
          icon: <Send size={18} />,
          enabled: Boolean(selectedMission && operatorPrompt.trim()),
          action: async () => {
            if (!selectedMission) {
              return;
            }
            await onSendPrompt(selectedMission.id, operatorPrompt);
            setOperatorPrompt("");
          },
        },
      ]);
    }

    return [];
  }, [
    disabled,
    onCreateMission,
    onCreateProject,
    onPickWorkspace,
    onRefreshQuests,
    onSendPrompt,
    operatorPrompt,
    projectName,
    projectTemplate,
    prompt,
    selectedAgent,
    selectedBuilding,
    selectedMission,
    selectedRuntime,
    spawnRole,
  ]);

  return (
    <footer className="command-bar rts-command-bar">
      <section className="selection-panel">
        <div className="selection-portrait">
          <strong>{selectedBuilding?.hotkey ?? selectedAgent?.role.slice(0, 1).toUpperCase() ?? "-"}</strong>
        </div>
        <div className="selection-summary">
          <div className="selection-title-row">
            <strong>{selectedBuilding?.name ?? selectedAgent?.name ?? "No Selection"}</strong>
            {(selectedBuilding || selectedAgent) && (
              <button className="icon-button" onClick={onClearSelection} title="Clear selection">
                <X size={14} />
              </button>
            )}
          </div>
          <span>{selectionSubtitle(selectedBuilding, selectedAgent, selectedWorkspaceName)}</span>
          <div className="selection-tags">
            {selectedBuilding?.props.slice(0, 3).map((prop) => <small key={prop}>{prop}</small>)}
            {selectedAgent?.invokedSkills.slice(0, 3).map((skill) => <small key={skill}>{skill}</small>)}
          </div>
        </div>
      </section>

      <section className="selection-detail">
        {selectedBuilding?.type === "town-hall" && (
          <div className="command-form">
            <div className="field-grid">
              <input value={projectName} onChange={(event) => setProjectName(event.target.value)} placeholder="new-project-name" />
              <select value={projectTemplate} onChange={(event) => setProjectTemplate(event.target.value as ProjectTemplate)}>
                <option value="typescript">TypeScript App</option>
                <option value="agentcraft-plugin">Agent Plugin</option>
                <option value="blank">Blank Git</option>
              </select>
            </div>
            <span>Town Hall handles project selection and creation.</span>
          </div>
        )}

        {selectedBuilding?.type === "barracks" && (
          <div className="command-form">
            <div className="compact-control-row">
              <select value={spawnRole} onChange={(event) => setSpawnRole(event.target.value as AgentRole)}>
                <option value="builder">Builder</option>
                <option value="scout">Scout</option>
                <option value="reviewer">Reviewer</option>
                <option value="tester">Tester</option>
                <option value="scribe">Scribe</option>
              </select>
              <div className="segmented">
                {(["codex", "claude"] as AgentRuntime[]).map((runtime) => {
                  const available = availableRuntimes.some((item) => item.runtime === runtime);
                  return (
                    <button
                      key={runtime}
                      className={selectedRuntime === runtime ? "active" : ""}
                      disabled={!available}
                      onClick={() => onRuntimeChange(runtime)}
                    >
                      <Swords size={14} />
                      {runtime}
                    </button>
                  );
                })}
              </div>
              <button
                className={requestedSandboxMode === "docker" ? "toggle active" : "toggle"}
                onClick={() => onSandboxChange(requestedSandboxMode === "docker" ? "native" : "docker")}
                title="Toggle sandbox mode"
              >
                <Shield size={15} />
                {requestedSandboxMode}
              </button>
            </div>
            <input
              className="mission-input"
              value={prompt}
              onChange={(event) => onPromptChange(event.target.value)}
              placeholder={`Assign ${spawnRole} to ${selectedWorkspaceName ?? "selected project"}`}
            />
          </div>
        )}

        {selectedAgent && (
          <div className="command-form">
            <div className="agent-order">
              <span>{selectedAgent.status}</span>
              <strong>{selectedAgent.order.label}</strong>
            </div>
            <input
              className="operator-input"
              value={operatorPrompt}
              onChange={(event) => setOperatorPrompt(event.target.value)}
              placeholder="Send follow-up to selected agent"
            />
          </div>
        )}

        {!selectedBuilding && !selectedAgent && (
          <div className="command-form empty-command-form">
            <strong>Select a building or unit on the map.</strong>
            <span>Barracks spawns agents. Town Hall opens or creates projects. Scout Tower refreshes quests.</span>
          </div>
        )}

        {selectedBuilding && !["town-hall", "barracks"].includes(selectedBuilding.type) && (
          <div className="command-form empty-command-form">
            <strong>{selectedBuilding.purpose}</strong>
            <span>{selectedBuilding.commands[0]?.description ?? "No active commands for this structure yet."}</span>
          </div>
        )}
      </section>

      <section className="command-card-grid" aria-label="Selected commands">
        {Array.from({ length: 9 }).map((_, index) => {
          const tile = commandTiles[index];
          return tile ? (
            <button
              key={tile.id}
              className="command-tile"
              disabled={!tile.enabled}
              title={tile.description}
              onClick={() => void tile.action?.()}
            >
              <kbd>{tile.visual?.hotkey ?? String(index + 1)}</kbd>
              {tile.icon}
              <span>{tile.label}</span>
            </button>
          ) : (
            <div key={`empty-${index}`} className="command-slot" />
          );
        })}
      </section>
    </footer>
  );
}

function selectionSubtitle(
  selectedBuilding: BuildingEntity | undefined,
  selectedAgent: AgentUnitEntity | undefined,
  selectedWorkspaceName: string | undefined,
): string {
  if (selectedBuilding) {
    return selectedBuilding.purpose;
  }
  if (selectedAgent) {
    return `${selectedAgent.role}/${selectedAgent.runtime} on ${selectedWorkspaceName ?? "unassigned project"}`;
  }
  return "Map command interface";
}

function buildingCommandIcon(building: BuildingEntity): ReactNode {
  switch (building.type) {
    case "skills-hall":
      return <BookOpen size={18} />;
    case "rules-library":
      return <BookOpen size={18} />;
    case "review-tower":
      return <Hammer size={18} />;
    case "docker-forge":
      return <Boxes size={18} />;
    case "workshop":
      return <Wrench size={18} />;
    case "town-hall":
    case "barracks":
    case "scout-tower":
      return <Hammer size={18} />;
  }
}

function attachTileVisuals(tiles: CommandTile[]): CommandTile[] {
  return tiles.map((tile) => ({
    ...tile,
    visual: COMMAND_TILE_VISUALS.find((visual) => visual.commandId === tile.id),
  }));
}
