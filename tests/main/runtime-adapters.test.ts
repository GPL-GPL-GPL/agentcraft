import { describe, expect, it } from "vitest";
import { CodexRuntimeAdapter } from "../../src/main/adapters/CodexRuntimeAdapter";
import type { CommandRunner, CommandResult } from "../../src/main/services/CommandRunner";

class FakeRunner {
  constructor(private readonly results: CommandResult[]) {}

  async run(): Promise<CommandResult> {
    const result = this.results.shift();
    if (!result) {
      throw new Error("No fake result queued");
    }
    return result;
  }
}

describe("CodexRuntimeAdapter", () => {
  it("reports an available runtime with version output", async () => {
    const adapter = new CodexRuntimeAdapter(
      new FakeRunner([
        { code: 0, stdout: "C:/bin/codex.exe", stderr: "" },
        { code: 0, stdout: "codex-cli 0.120.0", stderr: "" },
      ]) as unknown as CommandRunner,
    );

    await expect(adapter.detect()).resolves.toMatchObject({
      runtime: "codex",
      status: "available",
      version: "codex-cli 0.120.0",
    });
  });

  it("reports missing when the command cannot be located", async () => {
    const adapter = new CodexRuntimeAdapter(
      new FakeRunner([{ code: 1, stdout: "", stderr: "not found" }]) as unknown as CommandRunner,
    );

    await expect(adapter.detect()).resolves.toMatchObject({
      runtime: "codex",
      status: "missing",
    });
  });
});
