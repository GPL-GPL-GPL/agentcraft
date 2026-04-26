import type {
  AgentTelemetryEvent,
  AgentUnit,
  AgentUnitEntity,
  BuildingEntity,
  BuildingType,
  Mission,
  ProjectCampEntity,
  RallyPoint,
  RTSCommandScene,
  SceneVector,
  UnitOrder,
  WorksiteEntity,
  Workspace,
} from "./contracts";

export interface BuildSceneInput {
  workspaces: Workspace[];
  missions: Mission[];
  units: AgentUnit[];
  telemetryEvents: AgentTelemetryEvent[];
  dockerAvailable: boolean;
}

export const BUILDING_DEFINITIONS: BuildingEntity[] = [
  building("building-town-hall", "Town Hall", "town-hall", "H", "Open or create projects, inspect global command state.", { x: 0, y: 0, z: 0 }, "keep", [2.3, 2.0], ["banners", "planning-table", "command-glow"], "--color-building-town", [
    command("open-workspace", "Open Workspace", "Select an existing Git project.", true),
    command("new-project", "New Project", "Create and register a project.", true),
  ]),
  building("building-barracks", "Barracks", "barracks", "B", "Spawn role + runtime agents and assign missions.", { x: -4.2, y: 0, z: 1.2 }, "yard", [2.8, 1.3], ["rally-flag", "spawn-gate", "weapon-racks"], "--color-building-barracks", [
    command("spawn-agent", "Spawn Agent", "Create an agent mission with role, runtime, prompt, and rally point.", true),
  ]),
  building("building-skills-hall", "Skills Hall", "skills-hall", "K", "Shows installed and invoked skills.", { x: 3.7, y: 0, z: 1.6 }, "arcane-tower", [1.5, 1.5], ["rotating-glyphs", "skill-plaques", "archive-crystals"], "--color-building-skills", [
    command("inspect-skills", "Inspect Skills", "View available and invoked skills.", true),
  ]),
  building("building-rules-library", "Rules Library", "rules-library", "R", "Read AGENTS.md, CLAUDE.md, and project rule files.", { x: 4.6, y: 0, z: -1.7 }, "archive", [2.0, 1.4], ["scroll-racks", "book-stacks", "parchment-panels"], "--color-building-rules", [
    command("inspect-rules", "Inspect Rules", "Open detected project instructions.", true),
  ]),
  building("building-review-tower", "Review Tower", "review-tower", "V", "Inspect diffs, review bundles, evidence, and readiness.", { x: -1.4, y: 0, z: -3.6 }, "watchtower", [1.4, 1.4], ["diff-ribbons", "evidence-lanterns", "status-beacon"], "--color-building-review", [
    command("review-bundles", "Review Bundles", "Inspect mission output.", true),
  ]),
  building("building-docker-forge", "Docker Forge", "docker-forge", "D", "Docker image, sandbox, and container health.", { x: 1.7, y: 0, z: -3.4 }, "forge", [1.9, 1.55], ["heat-vents", "container-blocks", "anvil-core"], "--color-building-docker", [
    command("inspect-docker", "Inspect Docker", "Check sandbox readiness.", true),
  ]),
  building("building-scout-tower", "Scout Tower", "scout-tower", "Q", "Discover quests, repo scans, and maintenance opportunities.", { x: -5.8, y: 0, z: -2.4 }, "lookout", [1.3, 1.3], ["scanning-lens", "quest-beacon", "signal-flags"], "--color-building-scout", [
    command("refresh-quests", "Refresh Quests", "Scan selected project for suggested work.", true),
  ]),
  building("building-workshop", "Workshop", "workshop", "W", "Runtime adapters, upgrades, and tool health.", { x: 6.0, y: 0, z: 2.8 }, "crane", [2.1, 1.5], ["crane", "gear-props", "runtime-bench"], "--color-building-workshop", [
    command("inspect-runtimes", "Inspect Runtimes", "View Codex and Claude adapter health.", true),
  ]),
];

export function buildRTSCommandScene(input: BuildSceneInput): RTSCommandScene {
  const projectCamps = input.workspaces.map<ProjectCampEntity>((workspace, index) => {
    const activeMissionIds = input.missions
      .filter((mission) => mission.workspaceId === workspace.id && ["preparing", "running", "blocked", "review"].includes(mission.status))
      .map((mission) => mission.id);
    return {
      id: `project-camp-${workspace.id}`,
      kind: "project-camp",
      name: workspace.name,
      workspaceId: workspace.id,
      rootPath: workspace.rootPath,
      activeMissionIds,
      position: { x: -3 + index * 2.2, y: 0, z: 4.1 },
    };
  });

  const worksite: WorksiteEntity = {
    id: "worksite-lumber-grove",
    kind: "worksite",
    name: "Lumber Grove",
    resource: "lumber",
    activeMissionIds: latestWorkingMissionIds(input.telemetryEvents),
    position: { x: -6.4, y: 0, z: 3.7 },
  };

  const rallyPoints: RallyPoint[] = [
    {
      id: "rally-barracks-projects",
      kind: "rally-point",
      name: "Project Rally",
      targetEntityId: projectCamps[0]?.id ?? "building-town-hall",
      position: { x: -2.8, y: 0, z: 2.6 },
    },
  ];

  const agents = input.units.map<AgentUnitEntity>((unit) => {
    const mission = input.missions.find((item) => item.id === unit.currentMissionId);
    const order = orderFromTelemetry(unit, input.telemetryEvents, projectCamps);
    return {
      id: `agent-${unit.id}`,
      kind: "agent",
      name: unit.displayName,
      unitId: unit.id,
      runtime: unit.runtime,
      role: unit.role,
      missionId: mission?.id,
      order,
      invokedSkills: invokedSkillsForMission(mission?.id, input.telemetryEvents),
      status: unit.status,
      position: unit.position,
    };
  });

  const buildings: BuildingEntity[] = BUILDING_DEFINITIONS.map((building): BuildingEntity =>
    building.type === "docker-forge"
      ? {
          ...building,
          state: input.dockerAvailable ? "ready" : "warning",
          purpose: input.dockerAvailable
            ? "Docker sandbox is ready for containerized missions."
            : "Docker sandbox is unavailable; missions may fall back to native worktrees.",
        }
      : building,
  );

  return {
    entities: [...buildings, ...projectCamps, worksite, ...rallyPoints, ...agents],
    buildings,
    agents,
    projectCamps,
    worksites: [worksite],
    rallyPoints,
  };
}

export function validateUniqueBuildingDefinitions(buildings = BUILDING_DEFINITIONS): string[] {
  const errors: string[] = [];
  const by = <T>(name: string, values: T[]) => {
    if (new Set(values).size !== values.length) {
      errors.push(`Building definitions must have unique ${name}.`);
    }
  };

  by("type", buildings.map((building) => building.type));
  by("silhouette", buildings.map((building) => building.silhouette));
  by("footprint", buildings.map((building) => building.footprint.join("x")));
  by("accent token", buildings.map((building) => building.accentToken));
  for (const building of buildings) {
    if (building.props.length < 3) {
      errors.push(`${building.name} needs at least three visual props.`);
    }
    if (building.commands.length === 0) {
      errors.push(`${building.name} needs a command card action.`);
    }
  }

  return errors;
}

function building(
  id: string,
  name: string,
  type: BuildingType,
  hotkey: string,
  purpose: string,
  position: SceneVector,
  silhouette: BuildingEntity["silhouette"],
  footprint: [number, number],
  props: string[],
  accentToken: string,
  commands: BuildingEntity["commands"],
): BuildingEntity {
  return {
    id,
    kind: "building",
    name,
    type,
    hotkey,
    purpose,
    position,
    silhouette,
    footprint,
    props,
    accentToken,
    state: "ready",
    commands,
  };
}

function command(id: string, label: string, description: string, enabled: boolean) {
  return { id, label, description, enabled };
}

function latestWorkingMissionIds(events: AgentTelemetryEvent[]): string[] {
  return events
    .filter((event) => event.missionId && (event.event === "phase.working" || event.event === "file.touched"))
    .map((event) => event.missionId!)
    .filter((missionId, index, all) => all.indexOf(missionId) === index);
}

function invokedSkillsForMission(missionId: string | undefined, events: AgentTelemetryEvent[]): string[] {
  if (!missionId) {
    return [];
  }
  return events
    .filter((event) => event.missionId === missionId && event.event === "skill.invoked")
    .flatMap((event) => [event.skill, ...(event.skills ?? [])])
    .filter((skill): skill is string => Boolean(skill))
    .filter((skill, index, all) => all.indexOf(skill) === index);
}

function orderFromTelemetry(
  unit: AgentUnit,
  events: AgentTelemetryEvent[],
  projectCamps: ProjectCampEntity[],
): UnitOrder {
  const missionEvents = events.filter((event) => event.missionId === unit.currentMissionId);
  const latest = missionEvents[missionEvents.length - 1];
  if (!latest) {
    return unit.currentOrder ?? { type: "idle", label: unit.activitySummary || "Idle at rally point" };
  }

  switch (latest.event) {
    case "skill.invoked":
      return { type: "walk-to-building", targetEntityId: "building-skills-hall", label: `Invoking ${latest.skill ?? "skill"}` };
    case "rules.read":
      return { type: "walk-to-building", targetEntityId: "building-rules-library", label: `Reading ${latest.ruleFile ?? "rules"}` };
    case "project.entered":
      return { type: "walk-to-project", targetEntityId: projectCamps[0]?.id, label: "Entering project camp" };
    case "phase.working":
    case "file.touched":
      return { type: "work", targetEntityId: "worksite-lumber-grove", label: latest.file ? `Working on ${latest.file}` : "Chopping through task work" };
    case "blocker.raised":
      return { type: "blocked", targetEntityId: "building-town-hall", label: latest.message ?? "Needs operator input" };
    case "review.ready":
    case "mission.finished":
      return { type: "review", targetEntityId: "building-review-tower", label: "Ready for review" };
    case "phase.planning":
    case "mission.started":
      return { type: "walk-to-building", targetEntityId: "building-barracks", label: "Planning mission" };
    default:
      return { type: "idle", label: unit.activitySummary || "Idle" };
  }
}
