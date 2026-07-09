import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { BUILDING_DEFINITIONS } from "../../src/shared/scene";
import {
  ASSET_MANIFEST,
  COMMAND_TILE_VISUALS,
  ENTITY_VISUAL_DEFINITIONS,
  validateAssetManifest,
  validateVisualDefinitions,
} from "../../src/renderer/visuals/assetManifest";

describe("renderer asset manifest", () => {
  it("captures source, license, creator, attribution, and local paths for every asset", () => {
    expect(validateAssetManifest()).toEqual([]);
    for (const asset of ASSET_MANIFEST) {
      expect(asset.sourceUrl).toMatch(/^https:\/\//);
      expect(asset.creator.length).toBeGreaterThan(0);
      expect(asset.licenseUrl).toMatch(/^https:\/\//);
      expect(asset.attribution.length).toBeGreaterThan(0);
      expect(existsSync(join(process.cwd(), asset.localPath))).toBe(true);
    }
  });

  it("does not reference protected Blizzard, Warcraft, or StarCraft asset names", () => {
    const protectedPattern = /\b(blizzard|warcraft|starcraft)\b/i;
    for (const asset of ASSET_MANIFEST) {
      expect([
        asset.id,
        asset.sourceUrl,
        asset.creator,
        asset.attribution,
        asset.localPath,
        ...asset.usage,
      ].join(" ")).not.toMatch(protectedPattern);
    }
  });

  it("maps every RTS entity visual to existing assets and resolved design tokens", () => {
    expect(validateVisualDefinitions()).toEqual([]);

    const tokenCss = readFileSync(join(process.cwd(), "src", "renderer", "styles", "tokens.css"), "utf-8");
    const buildingTypes = new Set(BUILDING_DEFINITIONS.map((building) => building.type));
    const visualTypes = new Set(ENTITY_VISUAL_DEFINITIONS.map((definition) => definition.entityType));

    for (const buildingType of buildingTypes) {
      expect(visualTypes.has(buildingType)).toBe(true);
    }
    for (const entityType of ["project-camp", "worksite", "agent-unit"] as const) {
      expect(visualTypes.has(entityType)).toBe(true);
    }
    for (const definition of ENTITY_VISUAL_DEFINITIONS) {
      expect(tokenCss).toContain(definition.accentToken);
      expect(definition.statusEffects.length).toBeGreaterThan(0);
      expect(definition.animationRole.length).toBeGreaterThan(0);
    }
  });

  it("defines command tile visual treatment for building commands", () => {
    const commandIds = new Set(BUILDING_DEFINITIONS.flatMap((building) => building.commands.map((command) => command.id)));
    const visualIds = new Set(COMMAND_TILE_VISUALS.map((visual) => visual.commandId));

    for (const commandId of commandIds) {
      expect(visualIds.has(commandId)).toBe(true);
    }
    for (const visual of COMMAND_TILE_VISUALS) {
      expect(visual.hotkey.length).toBeGreaterThan(0);
      expect(visual.statusAccent.startsWith("--color-")).toBe(true);
      expect(visual.tooltip.length).toBeGreaterThan(0);
    }
  });
});
