import type { AgentRuntime } from "@shared/contracts";
import type { RuntimeSession } from "./AgentRuntimeAdapter";
import { CliRuntimeAdapter } from "./CliRuntimeAdapter";

export class ClaudeRuntimeAdapter extends CliRuntimeAdapter {
  readonly runtime: AgentRuntime = "claude";
  readonly displayName = "Claude Code";
  readonly command = "claude";

  buildArgs(session: RuntimeSession): string[] {
    return [
      "--print",
      "--output-format",
      "stream-json",
      "--permission-mode",
      session.sandboxed ? "dontAsk" : "acceptEdits",
      "--add-dir",
      session.worktreePath,
      this.quotePrompt(session.prompt),
    ];
  }
}
