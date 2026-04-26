import { readdir, stat } from "node:fs/promises";
import { basename, join, relative } from "node:path";
import type { MapNode } from "@shared/contracts";

const IGNORED_NAMES = new Set([
  ".git",
  ".next",
  ".turbo",
  ".vite",
  "node_modules",
  "dist",
  "out",
  "build",
  ".venv",
  "__pycache__",
]);

export class FileMapService {
  async build(rootPath: string): Promise<MapNode> {
    return this.walk(rootPath, rootPath, 0, 90);
  }

  private async walk(rootPath: string, currentPath: string, depth: number, budget: number): Promise<MapNode> {
    const info = await stat(currentPath);
    const name = depth === 0 ? basename(rootPath) : basename(currentPath);
    if (!info.isDirectory()) {
      return {
        id: relative(rootPath, currentPath) || name,
        name,
        path: currentPath,
        kind: "file",
        depth,
        fileCount: 1,
      };
    }

    if (depth >= 3 || budget <= 0) {
      return {
        id: relative(rootPath, currentPath) || name,
        name,
        path: currentPath,
        kind: "directory",
        depth,
        fileCount: 0,
        children: [],
      };
    }

    const entries = (await readdir(currentPath, { withFileTypes: true }))
      .filter((entry) => !IGNORED_NAMES.has(entry.name))
      .sort((a, b) => Number(b.isDirectory()) - Number(a.isDirectory()) || a.name.localeCompare(b.name))
      .slice(0, budget);

    const children: MapNode[] = [];
    let remaining = budget;
    for (const entry of entries) {
      if (remaining <= 0) {
        break;
      }
      const child = await this.walk(rootPath, join(currentPath, entry.name), depth + 1, Math.max(1, remaining - 1));
      remaining -= 1;
      children.push(child);
    }

    return {
      id: relative(rootPath, currentPath) || name,
      name,
      path: currentPath,
      kind: "directory",
      depth,
      fileCount: children.reduce((sum, child) => sum + child.fileCount, 0),
      children,
    };
  }
}
