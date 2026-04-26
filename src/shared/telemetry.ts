import type { AgentTelemetryEvent, AgentTelemetryEventName } from "./contracts";

const TELEMETRY_PREFIX = "AGENTCRAFT_EVENT";

const KNOWN_EVENTS: ReadonlySet<string> = new Set<AgentTelemetryEventName>([
  "mission.started",
  "rules.read",
  "skill.invoked",
  "project.entered",
  "phase.planning",
  "phase.working",
  "file.touched",
  "blocker.raised",
  "review.ready",
  "mission.finished",
]);

export interface TelemetryParseResult {
  events: AgentTelemetryEvent[];
  errors: string[];
}

export function parseTelemetryLines(text: string): TelemetryParseResult {
  const events: AgentTelemetryEvent[] = [];
  const errors: string[] = [];

  for (const line of text.split(/\r?\n/)) {
    const index = line.indexOf(TELEMETRY_PREFIX);
    if (index < 0) {
      continue;
    }

    const payload = line.slice(index + TELEMETRY_PREFIX.length).trim().replace(/^[:\s]+/, "");
    if (!payload) {
      errors.push("Telemetry marker found without JSON payload.");
      continue;
    }

    try {
      const parsed = JSON.parse(payload) as Partial<AgentTelemetryEvent>;
      if (!parsed.event || !KNOWN_EVENTS.has(parsed.event)) {
        errors.push(`Unknown telemetry event: ${String(parsed.event)}`);
        continue;
      }
      events.push(parsed as AgentTelemetryEvent);
    } catch (error) {
      errors.push(error instanceof Error ? error.message : String(error));
    }
  }

  return { events, errors };
}

export function telemetryInstructionBlock(missionId: string, agentId: string): string {
  return [
    "AgentCraft telemetry protocol:",
    "Emit machine-readable progress as a single-line JSON event prefixed by AGENTCRAFT_EVENT.",
    "Do not wrap telemetry in Markdown fences.",
    `Always include missionId "${missionId}" and agentId "${agentId}" when possible.`,
    "Allowed event names: mission.started, rules.read, skill.invoked, project.entered, phase.planning, phase.working, file.touched, blocker.raised, review.ready, mission.finished.",
    "Examples:",
    `AGENTCRAFT_EVENT {"event":"mission.started","missionId":"${missionId}","agentId":"${agentId}","message":"Starting plan"}`,
    `AGENTCRAFT_EVENT {"event":"skill.invoked","missionId":"${missionId}","agentId":"${agentId}","skill":"openai-docs"}`,
    `AGENTCRAFT_EVENT {"event":"file.touched","missionId":"${missionId}","agentId":"${agentId}","file":"src/app.tsx"}`,
  ].join("\n");
}
