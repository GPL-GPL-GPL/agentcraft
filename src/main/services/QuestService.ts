import { access, readFile } from "node:fs/promises";
import { join } from "node:path";
import type { Quest } from "@shared/contracts";
import { newId } from "./Ids";

export class QuestService {
  async generate(rootPath: string): Promise<Quest[]> {
    const quests: Quest[] = [];
    const hasPackage = await exists(join(rootPath, "package.json"));
    const hasPyproject = await exists(join(rootPath, "pyproject.toml"));
    const hasReadme = await exists(join(rootPath, "README.md"));
    const hasTests = await exists(join(rootPath, "tests")) || await exists(join(rootPath, "src", "__tests__"));

    if (hasPackage) {
      const packageJson = await safeRead(join(rootPath, "package.json"));
      if (packageJson.includes("\"test\"")) {
        quests.push(this.quest("Run and stabilize the JavaScript test suite", "tests", "high", "package.json"));
      }
      if (packageJson.includes("\"lint\"")) {
        quests.push(this.quest("Run lint and fix actionable violations", "lint", "medium", "package.json"));
      }
      quests.push(this.quest("Review shared UI components for duplication and extract durable abstractions", "refactor", "medium", "package.json"));
    }

    if (hasPyproject) {
      quests.push(this.quest("Run Python tests and fix failures with the smallest safe patch", "tests", "high", "pyproject.toml"));
      quests.push(this.quest("Inspect Python service boundaries and propose low-risk object model cleanup", "refactor", "medium", "pyproject.toml"));
    }

    if (!hasReadme) {
      quests.push(this.quest("Create a README that documents setup, development commands, and architecture", "docs", "medium", "workspace scan"));
    }

    if (!hasTests) {
      quests.push(this.quest("Identify the highest-risk module and add a focused first test", "tests", "medium", "workspace scan"));
    }

    if (quests.length === 0) {
      quests.push(this.quest("Scan the workspace and identify one small maintainability improvement", "refactor", "low", "workspace scan"));
    }

    return quests;
  }

  private quest(title: string, kind: Quest["kind"], priority: Quest["priority"], source: string): Quest {
    return {
      id: newId("quest"),
      title,
      kind,
      priority,
      source,
      prompt: `${title}. Work in the mission worktree only, explain what changed, and leave review notes with verification evidence.`,
    };
  }
}

async function exists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

async function safeRead(path: string): Promise<string> {
  try {
    return await readFile(path, "utf-8");
  } catch {
    return "";
  }
}
