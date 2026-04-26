import { describe, expect, it } from "vitest";
import { parseTelemetryLines, telemetryInstructionBlock } from "../../src/shared/telemetry";

describe("AgentCraft telemetry", () => {
  it("parses AGENTCRAFT_EVENT JSON lines from mixed runtime output", () => {
    const parsed = parseTelemetryLines([
      "normal stdout",
      'AGENTCRAFT_EVENT {"event":"mission.started","missionId":"mis_1","agentId":"unit_1","message":"Starting"}',
      'AGENTCRAFT_EVENT: {"event":"skill.invoked","missionId":"mis_1","skill":"openai-docs"}',
    ].join("\n"));

    expect(parsed.errors).toEqual([]);
    expect(parsed.events).toEqual([
      {
        event: "mission.started",
        missionId: "mis_1",
        agentId: "unit_1",
        message: "Starting",
      },
      {
        event: "skill.invoked",
        missionId: "mis_1",
        skill: "openai-docs",
      },
    ]);
  });

  it("recovers from malformed telemetry and continues parsing later events", () => {
    const parsed = parseTelemetryLines([
      "AGENTCRAFT_EVENT {bad json",
      'AGENTCRAFT_EVENT {"event":"unknown.event"}',
      'AGENTCRAFT_EVENT {"event":"file.touched","missionId":"mis_1","file":"src/app.tsx"}',
    ].join("\n"));

    expect(parsed.errors).toHaveLength(2);
    expect(parsed.events).toEqual([
      {
        event: "file.touched",
        missionId: "mis_1",
        file: "src/app.tsx",
      },
    ]);
  });

  it("documents the strict event protocol in mission prompts", () => {
    const block = telemetryInstructionBlock("mis_1", "unit_1");

    expect(block).toContain("AGENTCRAFT_EVENT");
    expect(block).toContain("mission.started");
    expect(block).toContain("skill.invoked");
    expect(block).toContain("file.touched");
    expect(block).toContain('"missionId":"mis_1"');
    expect(block).toContain('"agentId":"unit_1"');
  });
});
