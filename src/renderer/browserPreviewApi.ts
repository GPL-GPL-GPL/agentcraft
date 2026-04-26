import type { AgentCraftApi } from "@shared/preload";
import type { AgentUnit, MapNode, Mission, MissionEvent, ReviewBundle, Workspace } from "@shared/contracts";

export function installBrowserPreviewApi(): void {
  if (window.agentcraft) {
    return;
  }

  const workspace: Workspace = {
    id: "wrk_preview",
    name: "agentcraft-preview",
    rootPath: "C:\\Users\\gabeb\\projects\\agentcraft",
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  const missions: Mission[] = [];
  const units: AgentUnit[] = [
    {
      id: "unit_codex_preview",
      runtime: "codex",
      role: "builder",
      displayName: "Builder / Codex",
      status: "idle",
      position: { x: -2, y: 0, z: 1 },
      activitySummary: "Awaiting command",
    },
    {
      id: "unit_claude_preview",
      runtime: "claude",
      role: "reviewer",
      displayName: "Reviewer / Claude",
      status: "idle",
      position: { x: 2, y: 0, z: -1 },
      activitySummary: "Awaiting command",
    },
  ];
  const events: MissionEvent[] = [];

  const api: AgentCraftApi = {
    async getSnapshot() {
      return {
        runtimes: [
          { runtime: "codex", displayName: "Codex CLI", status: "available", command: "codex", version: "preview" },
          { runtime: "claude", displayName: "Claude Code", status: "available", command: "claude", version: "preview" },
        ],
        workspaces: [workspace],
        missions,
        units,
        dockerAvailable: false,
        defaultProjectParentPath: "C:\\Users\\gabeb\\projects",
      };
    },
    async detectRuntimes() {
      return (await api.getSnapshot()).runtimes;
    },
    async listWorkspaces() {
      return [workspace];
    },
    async addWorkspace() {
      return workspace;
    },
    async pickWorkspace() {
      return workspace;
    },
    async createProject(input) {
      workspace.name = input.name.trim() || workspace.name;
      return workspace;
    },
    async getWorkspaceMap() {
      return previewMap;
    },
    async generateQuests() {
      return [
        {
          id: "quest_preview_tests",
          title: "Run and stabilize the desktop test suite",
          prompt: "Run the AgentCraft test suite and fix the smallest actionable issue.",
          kind: "tests",
          priority: "high",
          source: "browser preview",
        },
        {
          id: "quest_preview_review",
          title: "Review mission isolation boundaries",
          prompt: "Inspect mission isolation and propose one safe improvement.",
          kind: "refactor",
          priority: "medium",
          source: "browser preview",
        },
      ];
    },
    async createMission(input) {
      const mission: Mission = {
        id: `mis_preview_${missions.length + 1}`,
        workspaceId: input.workspaceId,
        runtime: input.runtime,
        role: input.role,
        prompt: input.prompt,
        status: "running",
        branchName: "agentcraft/browser-preview",
        worktreePath: workspace.rootPath,
        sandboxMode: "native",
        requestedSandboxMode: input.requestedSandboxMode,
        assignedAgentId: `unit_${input.runtime}_preview`,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        summary: "Browser preview mission",
      };
      missions.unshift(mission);
      const unit = units.find((item) => item.id === mission.assignedAgentId);
      if (unit) {
        unit.role = input.role;
        unit.status = "running";
        unit.currentMissionId = mission.id;
        unit.activitySummary = "Awaiting telemetry";
      }
      return mission;
    },
    async listMissions() {
      return missions;
    },
    async stopMission(missionId) {
      const mission = missions.find((item) => item.id === missionId);
      if (mission) {
        mission.status = "stopped";
      }
      return mission;
    },
    async sendPrompt() {
      return undefined;
    },
    async getReviewBundle(missionId) {
      const bundle: ReviewBundle = {
        missionId,
        diffSummary: "Browser preview has no filesystem diff.",
        changedFiles: [],
        collisions: [],
        logs: events,
        evidence: [],
        recommendedAction: "merge-ready",
      };
      return bundle;
    },
    onMissionEvent() {
      return () => undefined;
    },
    onMissionChanged() {
      return () => undefined;
    },
  };

  window.agentcraft = api;
}

const previewMap: MapNode = {
  id: "agentcraft-preview",
  name: "agentcraft-preview",
  path: "C:\\Users\\gabeb\\projects\\agentcraft",
  kind: "directory",
  depth: 0,
  fileCount: 24,
  children: [
    node("src", "directory", 1, [
      node("main", "directory", 2),
      node("renderer", "directory", 2),
      node("shared", "directory", 2),
    ]),
    node("tests", "directory", 1),
    node("package.json", "file", 1),
    node("README.md", "file", 1),
  ],
};

function node(name: string, kind: MapNode["kind"], depth: number, children: MapNode[] = []): MapNode {
  return {
    id: name,
    name,
    path: `preview/${name}`,
    kind,
    depth,
    fileCount: kind === "file" ? 1 : children.reduce((sum, child) => sum + child.fileCount, 0),
    children,
  };
}
