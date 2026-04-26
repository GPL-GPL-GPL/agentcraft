import { mkdir, rm } from "node:fs/promises";
import { join } from "node:path";
import type { FileChange } from "@shared/contracts";
import { CommandRunner } from "./CommandRunner";
import { slugify } from "./Ids";

export interface WorktreeResult {
  branchName: string;
  worktreePath: string;
}

export class GitService {
  constructor(
    private readonly worktreeRoot: string,
    private readonly runner = new CommandRunner(),
  ) {}

  async ensureRepository(rootPath: string): Promise<void> {
    const result = await this.runner.run("git", ["-C", rootPath, "rev-parse", "--show-toplevel"], {
      timeoutMs: 8_000,
    });
    if (result.code !== 0) {
      throw new Error(result.stderr.trim() || "Selected workspace is not a Git repository.");
    }
  }

  async createMissionWorktree(rootPath: string, missionId: string, prompt: string): Promise<WorktreeResult> {
    await this.ensureRepository(rootPath);
    await mkdir(this.worktreeRoot, { recursive: true });

    const branchName = `agentcraft/${slugify(prompt)}-${missionId.slice(-8)}`;
    const worktreePath = join(this.worktreeRoot, missionId);
    await rm(worktreePath, { recursive: true, force: true });

    const result = await this.runner.run(
      "git",
      ["-C", rootPath, "worktree", "add", "-b", branchName, worktreePath, "HEAD"],
      { timeoutMs: 30_000 },
    );
    if (result.code !== 0) {
      throw new Error(result.stderr.trim() || "Unable to create mission worktree.");
    }

    return { branchName, worktreePath };
  }

  async changedFiles(worktreePath: string): Promise<FileChange[]> {
    const result = await this.runner.run("git", ["-C", worktreePath, "status", "--porcelain=v1"], {
      timeoutMs: 10_000,
    });
    if (result.code !== 0) {
      return [];
    }

    return result.stdout
      .split(/\r?\n/)
      .map((line) => line.trimEnd())
      .filter(Boolean)
      .map((line) => {
        const status = line.slice(0, 2).trim() || "M";
        const path = line.slice(3).replace(/^"|"$/g, "");
        return { status, path };
      });
  }

  async diffSummary(worktreePath: string): Promise<string> {
    const stat = await this.runner.run("git", ["-C", worktreePath, "diff", "--stat"], {
      timeoutMs: 10_000,
    });
    const staged = await this.runner.run("git", ["-C", worktreePath, "diff", "--cached", "--stat"], {
      timeoutMs: 10_000,
    });
    const output = [stat.stdout.trim(), staged.stdout.trim()].filter(Boolean).join("\n");
    return output || "No tracked diff yet.";
  }
}
