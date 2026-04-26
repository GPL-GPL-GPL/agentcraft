import { describe, expect, it } from "vitest";
import { DockerService } from "../../src/main/services/DockerService";
import type { CommandResult, CommandRunner } from "../../src/main/services/CommandRunner";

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

describe("DockerService", () => {
  it("reports daemon availability", async () => {
    const service = new DockerService(
      new FakeRunner([
        { code: 0, stdout: "Docker version 29.3.1", stderr: "" },
        { code: 0, stdout: "\"29.3.1\"", stderr: "" },
      ]) as unknown as CommandRunner,
    );

    await expect(service.status()).resolves.toMatchObject({
      installed: true,
      daemonAvailable: true,
      version: "29.3.1",
    });
  });

  it("falls back when the daemon is unavailable", async () => {
    const service = new DockerService(
      new FakeRunner([
        { code: 0, stdout: "Docker version 29.3.1", stderr: "" },
        { code: 1, stdout: "", stderr: "daemon unavailable" },
      ]) as unknown as CommandRunner,
    );

    await expect(service.status()).resolves.toMatchObject({
      installed: true,
      daemonAvailable: false,
      detail: "daemon unavailable",
    });
  });
});
