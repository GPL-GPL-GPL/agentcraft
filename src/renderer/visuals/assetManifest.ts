import type { BuildingType } from "../../shared/contracts";

export type AssetLicense = "CC0" | "CC-BY";
export type AssetFormat = "jpg-map-set" | "glb" | "gltf";

export interface AssetManifestEntry {
  id: string;
  sourceUrl: string;
  creator: string;
  license: AssetLicense;
  licenseUrl: string;
  attribution: string;
  localPath: string;
  format: AssetFormat;
  usage: string[];
}

export interface EntityVisualDefinition {
  entityType: BuildingType | "project-camp" | "worksite" | "agent-unit";
  assetIds: string[];
  fallbackKind: string;
  accentToken: string;
  statusEffects: string[];
  animationRole: string;
}

export interface CommandTileVisual {
  commandId: string;
  icon: string;
  hotkey: string;
  statusAccent: string;
  tooltip: string;
}

export const ASSET_MANIFEST: AssetManifestEntry[] = [
  {
    id: "ambientcg-ground103",
    sourceUrl: "https://ambientcg.com/a/Ground103",
    creator: "ambientCG",
    license: "CC0",
    licenseUrl: "https://docs.ambientcg.com/license/",
    attribution: "Created using Ground103 from ambientCG.com, licensed under the Creative Commons CC0 1.0 Universal License.",
    localPath: "src/renderer/assets/pbr/ambientcg/Ground103",
    format: "jpg-map-set",
    usage: ["command terrain", "lumber grove ground", "project camp dirt"],
  },
  {
    id: "ambientcg-pavingstones018",
    sourceUrl: "https://ambientcg.com/a/PavingStones018",
    creator: "ambientCG",
    license: "CC0",
    licenseUrl: "https://docs.ambientcg.com/license/",
    attribution: "Created using PavingStones018 from ambientCG.com, licensed under the Creative Commons CC0 1.0 Universal License.",
    localPath: "src/renderer/assets/pbr/ambientcg/PavingStones018",
    format: "jpg-map-set",
    usage: ["stone plinths", "command paths", "tower bases"],
  },
  {
    id: "ambientcg-woodfloor051",
    sourceUrl: "https://ambientcg.com/a/WoodFloor051",
    creator: "ambientCG",
    license: "CC0",
    licenseUrl: "https://docs.ambientcg.com/license/",
    attribution: "Created using WoodFloor051 from ambientCG.com, licensed under the Creative Commons CC0 1.0 Universal License.",
    localPath: "src/renderer/assets/pbr/ambientcg/WoodFloor051",
    format: "jpg-map-set",
    usage: ["timber walls", "barracks yard", "workshop deck", "project crates"],
  },
];

export const ENTITY_VISUAL_DEFINITIONS: EntityVisualDefinition[] = [
  visual("town-hall", ["ambientcg-pavingstones018", "ambientcg-woodfloor051"], "stone keep with command banners", "--color-building-town", ["planning-table-glow", "operator-alert"], "command-idle"),
  visual("barracks", ["ambientcg-woodfloor051", "ambientcg-ground103"], "timber training yard with spawn gate", "--color-building-barracks", ["rally-flag", "spawn-gate"], "unit-spawn"),
  visual("skills-hall", ["ambientcg-pavingstones018"], "arcane tower with rotating glyphs", "--color-building-skills", ["glyph-orbit", "skill-plaques"], "telemetry-skill"),
  visual("rules-library", ["ambientcg-woodfloor051", "ambientcg-pavingstones018"], "archive with scroll racks and parchment panels", "--color-building-rules", ["rule-glow", "scroll-panels"], "telemetry-rules"),
  visual("review-tower", ["ambientcg-pavingstones018", "ambientcg-woodfloor051"], "watchtower with diff ribbons and beacon", "--color-building-review", ["review-beacon", "evidence-lanterns"], "telemetry-review"),
  visual("docker-forge", ["ambientcg-pavingstones018"], "forge with furnace and container blocks", "--color-building-docker", ["heat-vents", "sandbox-light"], "sandbox-status"),
  visual("scout-tower", ["ambientcg-woodfloor051", "ambientcg-pavingstones018"], "lookout tower with scanning lens", "--color-building-scout", ["quest-beacon", "lens-sweep"], "quest-scan"),
  visual("workshop", ["ambientcg-woodfloor051", "ambientcg-pavingstones018"], "runtime workbench with crane and gears", "--color-building-workshop", ["adapter-gears", "tool-rack"], "runtime-upgrade"),
  visual("project-camp", ["ambientcg-ground103", "ambientcg-woodfloor051"], "repo camp with tents, branch flag, and worktree crates", "--color-map-camp", ["branch-flag", "active-mission-glow"], "project-active"),
  visual("worksite", ["ambientcg-ground103", "ambientcg-woodfloor051"], "lumber grove with trees, log piles, and chop marks", "--color-map-worksite", ["chop-sparks", "worker-count"], "telemetry-work"),
  visual("agent-unit", ["ambientcg-pavingstones018"], "armored runtime unit with tool attachment", "--color-accent-secondary", ["selection-ring", "order-beacon"], "unit-order"),
];

export const COMMAND_TILE_VISUALS: CommandTileVisual[] = [
  commandTile("open-workspace", "folder-open", "O", "--color-accent-secondary", "Open an existing project workspace."),
  commandTile("new-project", "folder-plus", "N", "--color-accent-primary", "Create and register a project."),
  commandTile("spawn-agent", "user-plus", "S", "--color-status-running", "Spawn the selected role and runtime."),
  commandTile("refresh-quests", "scan", "Q", "--color-building-scout", "Refresh maintenance quests."),
  commandTile("inspect-skills", "book-open", "K", "--color-building-skills", "Inspect available and invoked skills."),
  commandTile("inspect-rules", "scroll-text", "R", "--color-building-rules", "Inspect detected project rules."),
  commandTile("review-bundles", "tower-control", "V", "--color-building-review", "Inspect review bundles and readiness."),
  commandTile("inspect-docker", "boxes", "D", "--color-building-docker", "Inspect Docker sandbox readiness."),
  commandTile("inspect-runtimes", "wrench", "W", "--color-building-workshop", "Inspect runtime adapter health."),
];

export function validateAssetManifest(entries = ASSET_MANIFEST): string[] {
  const errors: string[] = [];
  const ids = new Set<string>();

  for (const entry of entries) {
    if (ids.has(entry.id)) {
      errors.push(`Duplicate asset id: ${entry.id}.`);
    }
    ids.add(entry.id);

    if (!entry.sourceUrl || !entry.creator || !entry.license || !entry.licenseUrl || !entry.attribution || !entry.localPath || !entry.format) {
      errors.push(`${entry.id} must include source, creator, license, attribution, local path, and format metadata.`);
    }
    if (!["CC0", "CC-BY"].includes(entry.license)) {
      errors.push(`${entry.id} uses unsupported license ${entry.license}.`);
    }
    if (entry.usage.length === 0) {
      errors.push(`${entry.id} must declare at least one usage.`);
    }
    if (containsProtectedReference([entry.id, entry.sourceUrl, entry.creator, entry.attribution, entry.localPath, ...entry.usage])) {
      errors.push(`${entry.id} contains a protected asset reference.`);
    }
  }

  return errors;
}

export function validateVisualDefinitions(
  definitions = ENTITY_VISUAL_DEFINITIONS,
  manifest = ASSET_MANIFEST,
): string[] {
  const errors: string[] = [];
  const assetIds = new Set(manifest.map((entry) => entry.id));
  const entityTypes = new Set(definitions.map((definition) => definition.entityType));

  for (const definition of definitions) {
    if (definition.assetIds.length === 0) {
      errors.push(`${definition.entityType} must reference at least one asset.`);
    }
    for (const assetId of definition.assetIds) {
      if (!assetIds.has(assetId)) {
        errors.push(`${definition.entityType} references unknown asset ${assetId}.`);
      }
    }
    if (!definition.accentToken.startsWith("--color-")) {
      errors.push(`${definition.entityType} accent token must be semantic.`);
    }
    if (!definition.fallbackKind || definition.statusEffects.length === 0 || !definition.animationRole) {
      errors.push(`${definition.entityType} must define fallback, status effects, and animation role.`);
    }
  }

  const required: Array<EntityVisualDefinition["entityType"]> = [
    "town-hall",
    "barracks",
    "skills-hall",
    "rules-library",
    "review-tower",
    "docker-forge",
    "scout-tower",
    "workshop",
    "project-camp",
    "worksite",
    "agent-unit",
  ];

  for (const entityType of required) {
    if (!entityTypes.has(entityType)) {
      errors.push(`Missing visual definition for ${entityType}.`);
    }
  }

  return errors;
}

function visual(
  entityType: EntityVisualDefinition["entityType"],
  assetIds: string[],
  fallbackKind: string,
  accentToken: string,
  statusEffects: string[],
  animationRole: string,
): EntityVisualDefinition {
  return { entityType, assetIds, fallbackKind, accentToken, statusEffects, animationRole };
}

function commandTile(commandId: string, icon: string, hotkey: string, statusAccent: string, tooltip: string): CommandTileVisual {
  return { commandId, icon, hotkey, statusAccent, tooltip };
}

function containsProtectedReference(values: string[]): boolean {
  const protectedTerms = ["blizzard", "warcraft", "starcraft"];
  const haystack = values.join(" ").toLowerCase();
  return protectedTerms.some((term) => haystack.includes(term));
}
