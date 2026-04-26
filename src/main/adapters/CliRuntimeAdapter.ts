import type { ChildProcessWithoutNullStreams } from "node:child_process";
import type { AgentRuntime, RuntimeDetection } from "@shared/contracts";
import { CommandRunner } from "../services/CommandRunner";
import type { AgentProcess, AgentRuntimeAdapter, RuntimeSession } from "./AgentRuntimeAdapter";

export abstract class CliRuntimeAdapter implements AgentRuntimeAdapter {
  abstract readonly runtime: AgentRuntime;
  abstract readonly displayName: string;
  abstract readonly command: string;

  constructor(protected readonly runner: CommandRunner) {}

  abstract buildArgs(session: RuntimeSession): string[];

  async detect(): Promise<RuntimeDetection> {
    const locator = process.platform === "win32" ? "where.exe" : "which";
    const found = await this.runner.run(locator, [this.command], { timeoutMs: 4_000 });
    if (found.code !== 0) {
      return {
        runtime: this.runtime,
        displayName: this.displayName,
        status: "missing",
        command: this.command,
        detail: `${this.command} was not found on PATH.`,
      };
    }

    const version = await this.runner.run(this.command, ["--version"], { timeoutMs: 8_000 });
    if (version.code !== 0) {
      return {
        runtime: this.runtime,
        displayName: this.displayName,
        status: "error",
        command: this.command,
        detail: version.stderr.trim() || `Unable to read ${this.command} version.`,
      };
    }

    return {
      runtime: this.runtime,
      displayName: this.displayName,
      status: "available",
      command: this.command,
      version: version.stdout.trim() || version.stderr.trim(),
    };
  }

  async spawn(session: RuntimeSession): Promise<AgentProcess> {
    const args = this.buildArgs(session);
    const child = this.runner.spawn(this.command, args, {
      cwd: session.worktreePath,
      onStdout: session.onStdout,
      onStderr: session.onStderr,
    });
    child.on("close", session.onExit);
    child.on("error", session.onError);

    const processHandle: AgentProcess = {
      missionId: session.missionId,
      child,
      stop: () => this.stop(processHandle),
      sendPrompt: (prompt: string) => this.sendPrompt(processHandle, prompt),
    };
    return processHandle;
  }

  sendPrompt(process: AgentProcess, prompt: string): void {
    if (process.child.stdin.writable) {
      process.child.stdin.write(`\n${prompt}\n`);
    }
  }

  stop(process: AgentProcess): void {
    if (!process.child.killed) {
      process.child.kill();
    }
  }

  async *streamEvents(process: AgentProcess): AsyncIterable<string> {
    const queue: string[] = [];
    const push = (chunk: Buffer) => queue.push(chunk.toString());
    process.child.stdout.on("data", push);
    while (!process.child.killed) {
      const next = queue.shift();
      if (next !== undefined) {
        yield next;
      }
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }

  protected quotePrompt(prompt: string): string {
    return prompt.trim();
  }

  protected attachCommonListeners(child: ChildProcessWithoutNullStreams): void {
    child.stdin.setDefaultEncoding("utf-8");
  }
}
