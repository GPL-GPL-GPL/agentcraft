import { access, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { AgentProcess, AgentRuntimeAdapter, RuntimeSession } from "../../src/main/adapters/AgentRuntimeAdapter";
import { LocalDatabase } from "../../src/main/services/LocalDatabase";
import { MissionService } from "../../src/main/services/MissionService";
import { CommandRunner } from "../../src/main/services/CommandRunner";

const roots: string[] = [];

describe("MissionService", () => {
  afterEach(async () => {
    await Promise.all(roots.map((root) => rm(root, { recursive: true, force: true })));
    roots.length = 0;
  });

  it("creates a mission, falls back from docker, and moves to review when changes exist", async () => {
    const root = await mkdtemp(join(tmpdir(), "agentcraft-service-"));
    roots.push(root);
    const db = new LocalDatabase(join(root, "state.sqlite"));
    const service = new MissionService(
      db,
      {
        ensureRepository: async () => undefined,
        createMissionWorktree: async () => ({ branchName: "agentcraft/test", worktreePath: join(root, "worktree") }),
        changedFiles: async () => [{ path: "src/app.ts", status: "M" }],
        diffSummary: async () => "src/app.ts | 2 +-",
      },
      {
        status: async () => ({ installed: true, daemonAvailable: false, detail: "daemon unavailable" }),
        ensureAgentImage: async () => true,
        verifyRuntime: async () => true,
        spawnRuntime: () => {
          throw new Error("Docker should not be used when daemon is unavailable");
        },
      },
      {
        detectAll: async () => [
          { runtime: "codex", displayName: "Codex CLI", status: "available", command: "codex", version: "test" },
        ],
        get: () => new FakeAdapter(),
      },
    );

    const workspace = await service.addWorkspace({ rootPath: root, name: "Test Repo" });
    const mission = await service.createMission({
      workspaceId: workspace.id,
      runtime: "codex",
      role: "builder",
      prompt: "Do the thing",
      requestedSandboxMode: "docker",
    });

    await new Promise((resolve) => setTimeout(resolve, 20));
    const finished = service.listMissions(workspace.id)[0];

    expect(mission.sandboxMode).toBe("native");
    expect(finished.status).toBe("review");
    await expect(service.reviewBundle(mission.id)).resolves.toMatchObject({
      changedFiles: [{ path: "src/app.ts", status: "M" }],
      recommendedAction: "review",
    });
    db.close();
  });

  it("creates a new Git project from a template and registers it as a workspace", async () => {
    const root = await mkdtemp(join(tmpdir(), "agentcraft-create-"));
    roots.push(root);
    const db = new LocalDatabase(join(root, "state.sqlite"));
    const service = new MissionService(db, fakeGitGateway(), fakeDockerGateway(), fakeRuntimeGateway());

    const workspace = await service.createProject({
      parentPath: root,
      name: "My New Agent App",
      template: "typescript",
      locationMode: "default",
    });

    await expect(access(join(workspace.rootPath, "package.json"))).resolves.toBeUndefined();
    await expect(readFile(join(workspace.rootPath, "README.md"), "utf-8")).resolves.toContain("my-new-agent-app");
    const git = await new CommandRunner().run("git", ["rev-parse", "--is-inside-work-tree"], {
      cwd: workspace.rootPath,
    });

    expect(workspace.name).toBe("my-new-agent-app");
    expect(git.stdout.trim()).toBe("true");
    expect(service.listWorkspaces()).toHaveLength(1);
    db.close();
  });
});

class FakeAdapter implements AgentRuntimeAdapter {
  readonly runtime = "codex" as const;
  readonly displayName = "Codex CLI";
  readonly command = "codex";

  async detect() {
    return {
      runtime: this.runtime,
      displayName: "Codex CLI",
      status: "available" as const,
      command: "codex",
      version: "test",
    };
  }

  async spawn(session: RuntimeSession): Promise<AgentProcess> {
    session.onStdout("working");
    setTimeout(() => session.onExit(0), 0);
    return {
      missionId: session.missionId,
      child: {} as AgentProcess["child"],
      stop: () => undefined,
      sendPrompt: () => undefined,
    };
  }

  buildArgs(session: RuntimeSession): string[] {
    return ["exec", session.prompt];
  }

  sendPrompt(): void {
    return undefined;
  }

  stop(): void {
    return undefined;
  }

  async *streamEvents(): AsyncIterable<string> {
    yield "working";
  }
}

function fakeGitGateway() {
  return {
    ensureRepository: async () => undefined,
    createMissionWorktree: async () => ({ branchName: "agentcraft/test", worktreePath: "worktree" }),
    changedFiles: async () => [],
    diffSummary: async () => "No tracked diff yet.",
  };
}

function fakeDockerGateway() {
  return {
    status: async () => ({ installed: true, daemonAvailable: false, detail: "daemon unavailable" }),
    ensureAgentImage: async () => true,
    verifyRuntime: async () => true,
    spawnRuntime: () => {
      throw new Error("Docker is not expected in this test");
    },
  };
}

function fakeRuntimeGateway() {
  return {
    detectAll: async () => [
      { runtime: "codex" as const, displayName: "Codex CLI", status: "available" as const, command: "codex", version: "test" },
    ],
    get: () => new FakeAdapter(),
  };
}
