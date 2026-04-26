import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { CommandRunner } from "../../src/main/services/CommandRunner";
import { GitService } from "../../src/main/services/GitService";

const roots: string[] = [];

describe("GitService", () => {
  afterEach(async () => {
    await Promise.all(roots.map((root) => rm(root, { recursive: true, force: true })));
    roots.length = 0;
  });

  it("creates an isolated mission worktree and reports changed files", async () => {
    const repo = await mkdtemp(join(tmpdir(), "agentcraft-repo-"));
    const worktrees = await mkdtemp(join(tmpdir(), "agentcraft-worktrees-"));
    roots.push(repo, worktrees);

    const runner = new CommandRunner();
    await runner.run("git", ["init"], { cwd: repo });
    await runner.run("git", ["config", "user.email", "agentcraft@example.local"], { cwd: repo });
    await runner.run("git", ["config", "user.name", "AgentCraft"], { cwd: repo });
    await writeFile(join(repo, "README.md"), "AgentCraft test\n");
    await runner.run("git", ["add", "README.md"], { cwd: repo });
    await runner.run("git", ["commit", "-m", "initial"], { cwd: repo });

    const service = new GitService(worktrees, runner);
    const worktree = await service.createMissionWorktree(repo, "mis_test123456", "Refactor tests");
    await writeFile(join(worktree.worktreePath, "README.md"), "AgentCraft test changed\n");

    expect(worktree.branchName).toContain("agentcraft/refactor-tests");
    await expect(service.changedFiles(worktree.worktreePath)).resolves.toEqual([
      { path: "README.md", status: "M" },
    ]);
  });
});
