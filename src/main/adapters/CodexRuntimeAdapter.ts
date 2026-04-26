import type { AgentRuntime } from "@shared/contracts";
import type { RuntimeSession } from "./AgentRuntimeAdapter";
import { CliRuntimeAdapter } from "./CliRuntimeAdapter";

export class CodexRuntimeAdapter extends CliRuntimeAdapter {
  readonly runtime: AgentRuntime = "codex";
  readonly displayName = "Codex CLI";
  readonly command = "codex";

  buildArgs(session: RuntimeSession): string[] {
    return [
      "exec",
      "--cd",
      session.worktreePath,
      "--sandbox",
      "workspace-write",
      "--ask-for-approval",
      "never",
      this.quotePrompt(session.prompt),
    ];
  }
}
