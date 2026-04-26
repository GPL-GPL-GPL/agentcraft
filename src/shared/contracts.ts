export type AgentRuntime = "codex" | "claude";
export type AgentRole = "scout" | "builder" | "reviewer" | "scribe" | "tester";
export type RuntimeStatus = "available" | "missing" | "error";
export type MissionStatus =
  | "queued"
  | "preparing"
  | "running"
  | "blocked"
  | "review"
  | "completed"
  | "failed"
  | "stopped";
export type SandboxMode = "docker" | "native";
export type MissionEventType =
  | "system"
  | "stdout"
  | "stderr"
  | "status"
  | "review"
  | "collision"
  | "blocker"
  | "telemetry";
export type MissionEventLevel = "info" | "warning" | "error";
export type AgentTelemetryEventName =
  | "mission.started"
  | "rules.read"
  | "skill.invoked"
  | "project.entered"
  | "phase.planning"
  | "phase.working"
  | "file.touched"
  | "blocker.raised"
  | "review.ready"
  | "mission.finished";

export interface RuntimeDetection {
  runtime: AgentRuntime;
  displayName: string;
  status: RuntimeStatus;
  command: string;
  version?: string;
  detail?: string;
}

export interface Workspace {
  id: string;
  name: string;
  rootPath: string;
  createdAt: string;
  updatedAt: string;
}

export interface Mission {
  id: string;
  workspaceId: string;
  runtime: AgentRuntime;
  role: AgentRole;
  prompt: string;
  status: MissionStatus;
  branchName: string;
  worktreePath: string;
  sandboxMode: SandboxMode;
  requestedSandboxMode: SandboxMode;
  assignedAgentId: string;
  createdAt: string;
  updatedAt: string;
  summary?: string;
  error?: string;
}

export interface AgentPosition {
  x: number;
  y: number;
  z: number;
}

export interface AgentUnit {
  id: string;
  runtime: AgentRuntime;
  role: AgentRole;
  displayName: string;
  status: MissionStatus | "idle";
  currentMissionId?: string;
  position: AgentPosition;
  activitySummary: string;
  invokedSkills?: string[];
  currentOrder?: UnitOrder;
}

export interface MissionEvent {
  id: string;
  missionId: string;
  type: MissionEventType;
  level: MissionEventLevel;
  message: string;
  createdAt: string;
  metadata?: Record<string, unknown>;
}

export interface FileChange {
  path: string;
  status: string;
}

export interface Collision {
  path: string;
  missionIds: string[];
  severity: "watch" | "conflict";
}

export interface ReviewEvidence {
  type: "screenshot" | "video" | "log" | "manual";
  label: string;
  path?: string;
  capturedAt: string;
}

export interface ReviewBundle {
  missionId: string;
  diffSummary: string;
  changedFiles: FileChange[];
  collisions: Collision[];
  logs: MissionEvent[];
  evidence: ReviewEvidence[];
  recommendedAction: "review" | "merge-ready" | "resolve-collisions" | "rerun";
}

export interface Quest {
  id: string;
  title: string;
  prompt: string;
  kind: "manual" | "tests" | "refactor" | "docs" | "lint";
  priority: "low" | "medium" | "high";
  source: string;
}

export interface MapNode {
  id: string;
  name: string;
  path: string;
  kind: "directory" | "file";
  depth: number;
  fileCount: number;
  children?: MapNode[];
}

export interface CreateMissionInput {
  workspaceId: string;
  runtime: AgentRuntime;
  role: AgentRole;
  prompt: string;
  requestedSandboxMode: SandboxMode;
  rallyPointId?: string;
}

export interface AgentTelemetryEvent {
  event: AgentTelemetryEventName;
  missionId?: string;
  agentId?: string;
  role?: AgentRole;
  runtime?: AgentRuntime;
  skill?: string;
  skills?: string[];
  file?: string;
  files?: string[];
  ruleFile?: string;
  projectPath?: string;
  phase?: string;
  message?: string;
  timestamp?: string;
}

export type SceneEntityKind = "building" | "agent" | "project-camp" | "worksite" | "rally-point";
export type BuildingType =
  | "town-hall"
  | "barracks"
  | "skills-hall"
  | "rules-library"
  | "review-tower"
  | "docker-forge"
  | "scout-tower"
  | "workshop";
export type UnitOrderType =
  | "idle"
  | "spawn"
  | "walk-to-building"
  | "walk-to-project"
  | "work"
  | "blocked"
  | "review";
export type BuildingSilhouette =
  | "keep"
  | "yard"
  | "arcane-tower"
  | "archive"
  | "watchtower"
  | "forge"
  | "lookout"
  | "crane";

export interface SceneVector {
  x: number;
  y: number;
  z: number;
}

export interface SceneEntity {
  id: string;
  kind: SceneEntityKind;
  name: string;
  position: SceneVector;
}

export interface BuildingCommand {
  id: string;
  label: string;
  description: string;
  enabled: boolean;
}

export interface BuildingEntity extends SceneEntity {
  kind: "building";
  type: BuildingType;
  hotkey: string;
  purpose: string;
  silhouette: BuildingSilhouette;
  footprint: [number, number];
  props: string[];
  accentToken: string;
  state: "ready" | "warning" | "active" | "disabled";
  commands: BuildingCommand[];
}

export interface ProjectCampEntity extends SceneEntity {
  kind: "project-camp";
  workspaceId: string;
  rootPath: string;
  activeMissionIds: string[];
}

export interface WorksiteEntity extends SceneEntity {
  kind: "worksite";
  resource: "lumber";
  activeMissionIds: string[];
}

export interface RallyPoint extends SceneEntity {
  kind: "rally-point";
  targetEntityId: string;
}

export interface UnitOrder {
  type: UnitOrderType;
  targetEntityId?: string;
  label: string;
}

export interface AgentUnitEntity extends SceneEntity {
  kind: "agent";
  unitId: string;
  runtime: AgentRuntime;
  role: AgentRole;
  missionId?: string;
  order: UnitOrder;
  invokedSkills: string[];
  status: MissionStatus | "idle";
}

export interface RTSCommandScene {
  entities: Array<BuildingEntity | ProjectCampEntity | WorksiteEntity | RallyPoint | AgentUnitEntity>;
  buildings: BuildingEntity[];
  agents: AgentUnitEntity[];
  projectCamps: ProjectCampEntity[];
  worksites: WorksiteEntity[];
  rallyPoints: RallyPoint[];
}

export type ProjectTemplate = "blank" | "typescript" | "agentcraft-plugin";

export interface AddWorkspaceInput {
  rootPath: string;
  name?: string;
}

export interface CreateProjectInput {
  name: string;
  template: ProjectTemplate;
  locationMode: "default" | "choose";
}

export interface CreateProjectRequest extends CreateProjectInput {
  parentPath: string;
}

export interface AgentCraftSnapshot {
  runtimes: RuntimeDetection[];
  workspaces: Workspace[];
  missions: Mission[];
  units: AgentUnit[];
  dockerAvailable: boolean;
  defaultProjectParentPath: string;
}

export interface DesignTokenTheme {
  baseSurface: string;
  secondarySurface: string;
  accent: string;
  status: Record<string, string>;
}

export const AGENTCRAFT_CHANNELS = {
  snapshot: "agentcraft:snapshot",
  runtimeDetect: "agentcraft:runtime-detect",
  workspaceAdd: "agentcraft:workspace-add",
  workspacePick: "agentcraft:workspace-pick",
  projectCreate: "agentcraft:project-create",
  workspaceList: "agentcraft:workspace-list",
  workspaceMap: "agentcraft:workspace-map",
  questGenerate: "agentcraft:quest-generate",
  missionCreate: "agentcraft:mission-create",
  missionList: "agentcraft:mission-list",
  missionStop: "agentcraft:mission-stop",
  missionSendPrompt: "agentcraft:mission-send-prompt",
  reviewBundle: "agentcraft:review-bundle",
  missionEvent: "agentcraft:mission-event",
  missionChanged: "agentcraft:mission-changed",
} as const;
