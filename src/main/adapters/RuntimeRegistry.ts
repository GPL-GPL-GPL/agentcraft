import type { AgentRuntime, RuntimeDetection } from "@shared/contracts";
import { CommandRunner } from "../services/CommandRunner";
import type { AgentRuntimeAdapter } from "./AgentRuntimeAdapter";
import { ClaudeRuntimeAdapter } from "./ClaudeRuntimeAdapter";
import { CodexRuntimeAdapter } from "./CodexRuntimeAdapter";

export class RuntimeRegistry {
  private readonly adapters: Map<AgentRuntime, AgentRuntimeAdapter>;

  constructor(runner = new CommandRunner()) {
    this.adapters = new Map<AgentRuntime, AgentRuntimeAdapter>([
      ["codex", new CodexRuntimeAdapter(runner)],
      ["claude", new ClaudeRuntimeAdapter(runner)],
    ]);
  }

  get(runtime: AgentRuntime): AgentRuntimeAdapter {
    const adapter = this.adapters.get(runtime);
    if (!adapter) {
      throw new Error(`Unsupported runtime: ${runtime}`);
    }
    return adapter;
  }

  async detectAll(): Promise<RuntimeDetection[]> {
    return Promise.all([...this.adapters.values()].map((adapter) => adapter.detect()));
  }
}
