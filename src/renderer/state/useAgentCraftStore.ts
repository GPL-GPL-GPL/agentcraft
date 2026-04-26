import { create } from "zustand";
import type {
  AgentCraftSnapshot,
  AgentRuntime,
  AgentRole,
  AgentTelemetryEvent,
  AgentUnit,
  MapNode,
  Mission,
  MissionEvent,
  ProjectTemplate,
  Quest,
  ReviewBundle,
  RuntimeDetection,
  SandboxMode,
  Workspace,
} from "@shared/contracts";

interface AgentCraftState {
  loading: boolean;
  error?: string;
  runtimes: RuntimeDetection[];
  workspaces: Workspace[];
  missions: Mission[];
  units: AgentUnit[];
  quests: Quest[];
  missionEvents: MissionEvent[];
  telemetryEvents: AgentTelemetryEvent[];
  reviewBundle?: ReviewBundle;
  workspaceMap?: MapNode;
  selectedWorkspaceId?: string;
  selectedMissionId?: string;
  selectedRuntime: AgentRuntime;
  requestedSandboxMode: SandboxMode;
  dockerAvailable: boolean;
  defaultProjectParentPath: string;
  load(): Promise<void>;
  addWorkspace(rootPath: string): Promise<void>;
  pickWorkspace(): Promise<void>;
  createProject(name: string, template: ProjectTemplate, locationMode: "default" | "choose"): Promise<boolean>;
  selectWorkspace(workspaceId: string): Promise<void>;
  generateQuests(): Promise<void>;
  createMission(prompt: string, role?: AgentRole, runtime?: AgentRuntime): Promise<void>;
  selectMission(missionId: string): Promise<void>;
  stopMission(missionId: string): Promise<void>;
  sendPrompt(missionId: string, prompt: string): Promise<void>;
  setRuntime(runtime: AgentRuntime): void;
  setSandboxMode(mode: SandboxMode): void;
  attachLiveEvents(): () => void;
}

export const useAgentCraftStore = create<AgentCraftState>((set, get) => ({
  loading: true,
  runtimes: [],
  workspaces: [],
  missions: [],
  units: [],
  quests: [],
  missionEvents: [],
  telemetryEvents: [],
  selectedRuntime: "codex",
  requestedSandboxMode: "docker",
  dockerAvailable: false,
  defaultProjectParentPath: "",

  async load() {
    set({ loading: true, error: undefined });
    try {
      const snapshot: AgentCraftSnapshot = await window.agentcraft.getSnapshot();
      const selectedWorkspaceId = get().selectedWorkspaceId ?? snapshot.workspaces[0]?.id;
      set({
        ...snapshot,
        selectedWorkspaceId,
        selectedMissionId: get().selectedMissionId ?? snapshot.missions[0]?.id,
        loading: false,
      });
      if (selectedWorkspaceId) {
        await get().selectWorkspace(selectedWorkspaceId);
      }
    } catch (error) {
      set({ loading: false, error: messageFrom(error) });
    }
  },

  async addWorkspace(rootPath: string) {
    const workspace = await window.agentcraft.addWorkspace({ rootPath });
    const workspaces = await window.agentcraft.listWorkspaces();
    set({ workspaces, selectedWorkspaceId: workspace.id, error: undefined });
    await get().selectWorkspace(workspace.id);
  },

  async pickWorkspace() {
    set({ error: undefined });
    try {
      const workspace = await window.agentcraft.pickWorkspace();
      if (!workspace) {
        return;
      }
      const workspaces = await window.agentcraft.listWorkspaces();
      set({ workspaces, selectedWorkspaceId: workspace.id });
      await get().selectWorkspace(workspace.id);
    } catch (error) {
      set({ error: messageFrom(error) });
    }
  },

  async createProject(name: string, template: ProjectTemplate, locationMode: "default" | "choose") {
    set({ error: undefined });
    try {
      const workspace = await window.agentcraft.createProject({ name, template, locationMode });
      if (!workspace) {
        return false;
      }
      const workspaces = await window.agentcraft.listWorkspaces();
      set({ workspaces, selectedWorkspaceId: workspace.id });
      await get().selectWorkspace(workspace.id);
      return true;
    } catch (error) {
      set({ error: messageFrom(error) });
      return false;
    }
  },

  async selectWorkspace(workspaceId: string) {
    set({ selectedWorkspaceId: workspaceId, error: undefined });
    try {
      const [workspaceMap, quests, missions] = await Promise.all([
        window.agentcraft.getWorkspaceMap(workspaceId),
        window.agentcraft.generateQuests(workspaceId),
        window.agentcraft.listMissions(workspaceId),
      ]);
      set({
        workspaceMap,
        quests,
        missions,
        selectedMissionId: missions[0]?.id,
      });
      if (missions[0]?.id) {
        await get().selectMission(missions[0].id);
      }
    } catch (error) {
      set({ error: messageFrom(error) });
    }
  },

  async generateQuests() {
    const workspaceId = get().selectedWorkspaceId;
    if (!workspaceId) {
      return;
    }
    set({ quests: await window.agentcraft.generateQuests(workspaceId) });
  },

  async createMission(prompt: string, role: AgentRole = "builder", runtime?: AgentRuntime) {
    const workspaceId = get().selectedWorkspaceId;
    if (!workspaceId || !prompt.trim()) {
      return;
    }
    const mission = await window.agentcraft.createMission({
      workspaceId,
      prompt: prompt.trim(),
      runtime: runtime ?? get().selectedRuntime,
      role,
      requestedSandboxMode: get().requestedSandboxMode,
    });
    const missions = await window.agentcraft.listMissions(workspaceId);
    set({ missions, selectedMissionId: mission.id, error: undefined });
    await get().selectMission(mission.id);
  },

  async selectMission(missionId: string) {
    const reviewBundle = await window.agentcraft.getReviewBundle(missionId);
    const telemetryEvents = reviewBundle.logs
      .map((event) => event.metadata?.telemetry)
      .filter((event): event is AgentTelemetryEvent => Boolean(event));
    set({
      selectedMissionId: missionId,
      reviewBundle,
      missionEvents: reviewBundle.logs,
      telemetryEvents: [...get().telemetryEvents, ...telemetryEvents].slice(-500),
      error: undefined,
    });
  },

  async stopMission(missionId: string) {
    await window.agentcraft.stopMission(missionId);
    const workspaceId = get().selectedWorkspaceId;
    set({ missions: await window.agentcraft.listMissions(workspaceId) });
    await get().selectMission(missionId);
  },

  async sendPrompt(missionId: string, prompt: string) {
    if (!prompt.trim()) {
      return;
    }
    await window.agentcraft.sendPrompt(missionId, prompt.trim());
  },

  setRuntime(runtime: AgentRuntime) {
    set({ selectedRuntime: runtime });
  },

  setSandboxMode(mode: SandboxMode) {
    set({ requestedSandboxMode: mode });
  },

  attachLiveEvents() {
    const offEvent = window.agentcraft.onMissionEvent((event) => {
      const selectedMissionId = get().selectedMissionId;
      if (event.type === "telemetry" && event.metadata?.telemetry) {
        set({
          telemetryEvents: [
            ...get().telemetryEvents,
            event.metadata.telemetry as AgentTelemetryEvent,
          ].slice(-500),
        });
      }
      if (selectedMissionId === event.missionId) {
        set({ missionEvents: [...get().missionEvents, event].slice(-250) });
      }
    });
    const offMission = window.agentcraft.onMissionChanged((mission) => {
      const missions = [mission, ...get().missions.filter((existing) => existing.id !== mission.id)];
      const units = get().units.map((unit) =>
        unit.id === mission.assignedAgentId
          ? {
              ...unit,
              status: mission.status,
              currentMissionId: mission.id,
              activitySummary: mission.summary ?? mission.status,
            }
          : unit,
      );
      set({ missions, units });
      if (get().selectedMissionId === mission.id) {
        void get().selectMission(mission.id);
      }
    });
    return () => {
      offEvent();
      offMission();
    };
  },
}));

function messageFrom(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
