import type {
  AddWorkspaceInput,
  AgentCraftSnapshot,
  CreateMissionInput,
  CreateProjectInput,
  MapNode,
  Mission,
  MissionEvent,
  Quest,
  ReviewBundle,
  RuntimeDetection,
  Workspace,
} from "./contracts";

export interface AgentCraftApi {
  getSnapshot(): Promise<AgentCraftSnapshot>;
  detectRuntimes(): Promise<RuntimeDetection[]>;
  listWorkspaces(): Promise<Workspace[]>;
  addWorkspace(input: AddWorkspaceInput): Promise<Workspace>;
  pickWorkspace(): Promise<Workspace | undefined>;
  createProject(input: CreateProjectInput): Promise<Workspace | undefined>;
  getWorkspaceMap(workspaceId: string): Promise<MapNode>;
  generateQuests(workspaceId: string): Promise<Quest[]>;
  createMission(input: CreateMissionInput): Promise<Mission>;
  listMissions(workspaceId?: string): Promise<Mission[]>;
  stopMission(missionId: string): Promise<Mission | undefined>;
  sendPrompt(missionId: string, prompt: string): Promise<void>;
  getReviewBundle(missionId: string): Promise<ReviewBundle>;
  onMissionEvent(callback: (event: MissionEvent) => void): () => void;
  onMissionChanged(callback: (mission: Mission) => void): () => void;
}

declare global {
  interface Window {
    agentcraft: AgentCraftApi;
  }
}
