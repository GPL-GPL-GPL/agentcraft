import { describe, expect, it } from "vitest";
import type { FileChange, Mission } from "../../src/shared/contracts";
import { CollisionService } from "../../src/main/services/CollisionService";

const baseMission: Mission = {
  id: "mis_a",
  workspaceId: "wrk_a",
  runtime: "codex",
  role: "builder",
  prompt: "Test",
  status: "running",
  branchName: "agentcraft/test-a",
  worktreePath: "A",
  sandboxMode: "native",
  requestedSandboxMode: "docker",
  assignedAgentId: "unit_a",
  createdAt: "2026-04-26T00:00:00.000Z",
  updatedAt: "2026-04-26T00:00:00.000Z",
};

describe("CollisionService", () => {
  it("detects file overlap across active missions", () => {
    const service = new CollisionService();
    const missions = [
      baseMission,
      { ...baseMission, id: "mis_b", branchName: "agentcraft/test-b" },
    ];
    const changes = new Map<string, FileChange[]>([
      ["mis_a", [{ path: "src/app.ts", status: "M" }]],
      ["mis_b", [{ path: "src/app.ts", status: "M" }]],
    ]);

    expect(service.detect(missions, changes)).toEqual([
      {
        path: "src/app.ts",
        missionIds: ["mis_a", "mis_b"],
        severity: "watch",
      },
    ]);
  });

  it("ignores completed missions", () => {
    const service = new CollisionService();
    const missions = [
      baseMission,
      { ...baseMission, id: "mis_b", status: "completed" as const },
    ];
    const changes = new Map<string, FileChange[]>([
      ["mis_a", [{ path: "src/app.ts", status: "M" }]],
      ["mis_b", [{ path: "src/app.ts", status: "M" }]],
    ]);

    expect(service.detect(missions, changes)).toEqual([]);
  });
});
