import type { ChildProcessWithoutNullStreams } from "node:child_process";
import type { AgentRuntime, RuntimeDetection } from "@shared/contracts";

export interface RuntimeSession {
  missionId: string;
  prompt: string;
  worktreePath: string;
  sandboxed: boolean;
  onStdout(chunk: string): void;
  onStderr(chunk: string): void;
  onExit(code: number | null): void;
  onError(error: Error): void;
}

export interface AgentProcess {
  missionId: string;
  child: ChildProcessWithoutNullStreams;
  stop(): void;
  sendPrompt(prompt: string): void;
}

export interface AgentRuntimeAdapter {
  readonly runtime: AgentRuntime;
  readonly displayName: string;
  readonly command: string;
  detect(): Promise<RuntimeDetection>;
  buildArgs(session: RuntimeSession): string[];
  spawn(session: RuntimeSession): Promise<AgentProcess>;
  sendPrompt(process: AgentProcess, prompt: string): void;
  stop(process: AgentProcess): void;
  streamEvents(process: AgentProcess): AsyncIterable<string>;
}
