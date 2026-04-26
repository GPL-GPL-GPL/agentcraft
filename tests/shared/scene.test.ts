import { describe, expect, it } from "vitest";
import type { AgentTelemetryEvent, AgentUnit, Mission, Workspace } from "../../src/shared/contracts";
import { BUILDING_DEFINITIONS, buildRTSCommandScene, validateUniqueBuildingDefinitions } from "../../src/shared/scene";

const workspace: Workspace = {
  id: "wrk_1",
  name: "agentcraft",
  rootPath: "C:\\Users\\gabeb\\projects\\agentcraft",
  createdAt: "2026-04-26T00:00:00.000Z",
  updatedAt: "2026-04-26T00:00:00.000Z",
};

const mission: Mission = {
  id: "mis_1",
  workspaceId: workspace.id,
  runtime: "codex",
  role: "builder",
  prompt: "Build the map",
  status: "running",
  branchName: "agentcraft/build-map",
  worktreePath: "C:\\Users\\gabeb\\AppData\\agentcraft\\worktrees\\mis_1",
  sandboxMode: "docker",
  requestedSandboxMode: "docker",
  assignedAgentId: "unit_1",
  createdAt: "2026-04-26T00:00:00.000Z",
  updatedAt: "2026-04-26T00:00:00.000Z",
};

const unit: AgentUnit = {
  id: "unit_1",
  runtime: "codex",
  role: "builder",
  displayName: "Builder / Codex",
  status: "running",
  currentMissionId: mission.id,
  position: { x: -4, y: 0, z: 1.2 },
  activitySummary: "Executing mission",
};

describe("RTS command scene", () => {
  it("has unique, visually distinct building definitions", () => {
    expect(validateUniqueBuildingDefinitions()).toEqual([]);
    expect(BUILDING_DEFINITIONS.map((building) => building.type)).toHaveLength(new Set(BUILDING_DEFINITIONS.map((building) => building.type)).size);
    expect(BUILDING_DEFINITIONS.map((building) => building.silhouette)).toHaveLength(new Set(BUILDING_DEFINITIONS.map((building) => building.silhouette)).size);
    expect(BUILDING_DEFINITIONS.every((building) => building.props.length >= 3)).toBe(true);
    expect(BUILDING_DEFINITIONS.every((building) => building.commands.length > 0)).toBe(true);
  });

  it("generates named buildings, project camps, worksites, rally points, and agents", () => {
    const scene = buildRTSCommandScene({
      workspaces: [workspace],
      missions: [mission],
      units: [unit],
      telemetryEvents: [],
      dockerAvailable: true,
    });

    expect(scene.buildings.map((building) => building.name)).toEqual([
      "Town Hall",
      "Barracks",
      "Skills Hall",
      "Rules Library",
      "Review Tower",
      "Docker Forge",
      "Scout Tower",
      "Workshop",
    ]);
    expect(scene.projectCamps).toEqual([
      expect.objectContaining({
        kind: "project-camp",
        name: "agentcraft",
        activeMissionIds: ["mis_1"],
      }),
    ]);
    expect(scene.worksites).toEqual([
      expect.objectContaining({
        kind: "worksite",
        name: "Lumber Grove",
      }),
    ]);
    expect(scene.rallyPoints).toHaveLength(1);
    expect(scene.agents).toEqual([
      expect.objectContaining({
        name: "Builder / Codex",
        role: "builder",
        runtime: "codex",
      }),
    ]);
  });

  it("updates unit orders only from telemetry-derived events", () => {
    const expectedTargets: Array<[AgentTelemetryEvent, string, string]> = [
      [{ event: "mission.started", missionId: "mis_1" }, "walk-to-building", "building-barracks"],
      [{ event: "rules.read", missionId: "mis_1", ruleFile: "AGENTS.md" }, "walk-to-building", "building-rules-library"],
      [{ event: "skill.invoked", missionId: "mis_1", skill: "openai-docs" }, "walk-to-building", "building-skills-hall"],
      [{ event: "project.entered", missionId: "mis_1" }, "walk-to-project", "project-camp-wrk_1"],
      [{ event: "phase.working", missionId: "mis_1" }, "work", "worksite-lumber-grove"],
      [{ event: "review.ready", missionId: "mis_1" }, "review", "building-review-tower"],
    ];

    for (const [event, orderType, targetEntityId] of expectedTargets) {
      const scene = buildRTSCommandScene({
        workspaces: [workspace],
        missions: [mission],
        units: [unit],
        telemetryEvents: [event],
        dockerAvailable: true,
      });

      expect(scene.agents[0].order).toMatchObject({ type: orderType, targetEntityId });
    }
  });

  it("attaches invoked skills above the agent from skill telemetry", () => {
    const scene = buildRTSCommandScene({
      workspaces: [workspace],
      missions: [mission],
      units: [unit],
      telemetryEvents: [
        { event: "skill.invoked", missionId: "mis_1", skill: "openai-docs" },
        { event: "skill.invoked", missionId: "mis_1", skills: ["pdf", "browser-use"] },
      ],
      dockerAvailable: true,
    });

    expect(scene.agents[0].invokedSkills).toEqual(["openai-docs", "pdf", "browser-use"]);
  });
});
