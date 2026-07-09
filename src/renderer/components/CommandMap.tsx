import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { MOUSE, TOUCH, Vector3 } from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import type {
  AgentTelemetryEvent,
  AgentUnit,
  AgentUnitEntity,
  BuildingEntity,
  Mission,
  RTSCommandScene,
  Workspace,
} from "@shared/contracts";
import { buildRTSCommandScene } from "@shared/scene";
import {
  CommandTerrain,
  HighFidelityBuilding,
  MovingAgentVisual,
  ProjectCampsVisual,
  RallyFlagsVisual,
  WorksiteVisual,
} from "./CommandMapVisuals";
import type { ThemeColors } from "./CommandMapVisuals";

interface CommandMapProps {
  workspaces: Workspace[];
  units: AgentUnit[];
  missions: Mission[];
  telemetryEvents: AgentTelemetryEvent[];
  dockerAvailable: boolean;
  selectedMissionId?: string;
  selectedWorkspaceId?: string;
  selectedBuildingId?: string;
  selectedAgentId?: string;
  onSelectMission(missionId: string): void;
  onSelectBuilding(building: BuildingEntity): void;
  onSelectAgent(agent: AgentUnitEntity): void;
}

export function CommandMap({
  workspaces,
  units,
  missions,
  telemetryEvents,
  dockerAvailable,
  selectedMissionId,
  selectedWorkspaceId,
  selectedBuildingId,
  selectedAgentId,
  onSelectMission,
  onSelectBuilding,
  onSelectAgent,
}: CommandMapProps) {
  const colors = useThemeColors();
  const [hoveredBuildingId, setHoveredBuildingId] = useState<string>();
  const [labelPositions, setLabelPositions] = useState<LabelPositions>({});

  const scene = useMemo(
    () => buildRTSCommandScene({ workspaces, missions, units, telemetryEvents, dockerAvailable }),
    [dockerAvailable, missions, telemetryEvents, units, workspaces],
  );
  const targetPositions = useMemo(
    () => new Map(scene.entities.map((entity) => [entity.id, new Vector3(entity.position.x, entity.position.y, entity.position.z)])),
    [scene.entities],
  );

  if (!colors) {
    return <div className="map-loading">Loading command map</div>;
  }

  return (
    <div className="command-map">
      <Canvas
        shadows
        camera={{ position: [0, 9.8, 12.2], fov: 42 }}
        gl={{ preserveDrawingBuffer: true, antialias: true }}
      >
        <MapCameraControls />
        <SceneLabelProjector scene={scene} onPositions={setLabelPositions} />
        <hemisphereLight color={colors.stoneLight} groundColor={colors.terrain} intensity={0.86} />
        <directionalLight
          castShadow
          position={[4.8, 8.6, 5.2]}
          intensity={2.15}
          shadow-mapSize-width={2048}
          shadow-mapSize-height={2048}
          shadow-camera-left={-9}
          shadow-camera-right={9}
          shadow-camera-top={9}
          shadow-camera-bottom={-9}
        />
        <spotLight
          castShadow
          color={colors.selected}
          position={[-4.5, 5.6, 4.8]}
          angle={0.54}
          penumbra={0.62}
          intensity={0.72}
          distance={16}
        />
        <Suspense fallback={null}>
          <CommandTerrain colors={colors} />
          <ProjectCampsVisual scene={scene} colors={colors} selectedWorkspaceId={selectedWorkspaceId} />
          <WorksiteVisual scene={scene} colors={colors} />
          <RallyFlagsVisual scene={scene} colors={colors} />
          {scene.buildings.map((building) => (
            <HighFidelityBuilding
              key={building.id}
              building={building}
              colors={colors}
              selected={selectedBuildingId === building.id}
              hovered={hoveredBuildingId === building.id}
              onSelect={() => onSelectBuilding(building)}
              onHover={(hovered) => setHoveredBuildingId(hovered ? building.id : undefined)}
            />
          ))}
          {scene.agents.map((agent) => (
            <MovingAgentVisual
              key={agent.id}
              agent={agent}
              targetPositions={targetPositions}
              colors={colors}
              selected={agent.id === selectedAgentId || agent.missionId === selectedMissionId}
              onSelect={() => {
                onSelectAgent(agent);
                if (agent.missionId) {
                  onSelectMission(agent.missionId);
                }
              }}
            />
          ))}
        </Suspense>
      </Canvas>

      <div className="map-overlay">
        <span>Command Base</span>
        <strong>{workspaces.find((workspace) => workspace.id === selectedWorkspaceId)?.name ?? "No project selected"}</strong>
      </div>

      <div className="map-label-layer">
        {scene.buildings.map((building) => (
          <button
            key={building.id}
            className={selectedBuildingId === building.id ? "map-label active" : "map-label"}
            style={labelStyle(labelPositions[building.id])}
            onMouseEnter={() => setHoveredBuildingId(building.id)}
            onMouseLeave={() => setHoveredBuildingId(undefined)}
            onClick={() => onSelectBuilding(building)}
          >
            <strong>{building.name}</strong>
            <span>{building.hotkey}</span>
          </button>
        ))}
        {scene.projectCamps.map((camp) => (
          <button
            key={camp.id}
            className="map-label project"
            style={labelStyle(labelPositions[camp.id])}
          >
            <strong>{camp.name}</strong>
            <span>{camp.activeMissionIds.length} active</span>
          </button>
        ))}
        {scene.worksites.map((worksite) => (
          <button
            key={worksite.id}
            className="map-label worksite"
            style={labelStyle(labelPositions[worksite.id])}
          >
            <strong>{worksite.name}</strong>
            <span>{worksite.activeMissionIds.length} workers</span>
          </button>
        ))}
        {scene.agents.filter((agent) => agent.status !== "idle" || agent.invokedSkills.length > 0).map((agent) => (
          <button
            key={agent.id}
            className={agent.id === selectedAgentId || agent.missionId === selectedMissionId ? "map-label agent active" : "map-label agent"}
            style={labelStyle(labelPositions[agent.id])}
            onClick={() => {
              onSelectAgent(agent);
              if (agent.missionId) {
                onSelectMission(agent.missionId);
              }
            }}
          >
            <strong>{agent.role}/{agent.runtime}</strong>
            <span>{agent.order.label}</span>
            {agent.invokedSkills.length > 0 && (
              <div className="skill-stack">
                {agent.invokedSkills.slice(0, 3).map((skill) => (
                  <small key={skill}>{skill}</small>
                ))}
              </div>
            )}
          </button>
        ))}
      </div>
    </div>
  );
}

interface LabelPosition {
  left: number;
  top: number;
  visible: boolean;
}

type LabelPositions = Record<string, LabelPosition>;

function MapCameraControls() {
  const { camera, gl } = useThree();
  const controlsRef = useRef<OrbitControls | null>(null);

  useEffect(() => {
    const controls = new OrbitControls(camera, gl.domElement);
    controls.enableRotate = false;
    controls.enablePan = true;
    controls.enableZoom = true;
    controls.enableDamping = true;
    controls.dampingFactor = 0.12;
    controls.screenSpacePanning = true;
    controls.minDistance = 6;
    controls.maxDistance = 22;
    controls.target.set(0, 0, 0);
    controls.mouseButtons = {
      LEFT: MOUSE.PAN,
      MIDDLE: MOUSE.DOLLY,
      RIGHT: MOUSE.PAN,
    };
    controls.touches = {
      ONE: TOUCH.PAN,
      TWO: TOUCH.DOLLY_PAN,
    };
    controlsRef.current = controls;
    return () => controls.dispose();
  }, [camera, gl]);

  useFrame(() => controlsRef.current?.update());
  return null;
}

function SceneLabelProjector({
  scene,
  onPositions,
}: {
  scene: RTSCommandScene;
  onPositions(positions: LabelPositions): void;
}) {
  const { camera, size } = useThree();
  const lastSignature = useRef("");
  const world = useMemo(() => new Vector3(), []);

  useFrame(() => {
    const next: LabelPositions = {};
    for (const entity of scene.entities) {
      world.set(entity.position.x, entity.position.y + labelHeight(entity.kind), entity.position.z);
      world.project(camera);
      const rawLeft = (world.x * 0.5 + 0.5) * size.width;
      const rawTop = (-world.y * 0.5 + 0.5) * size.height;
      next[entity.id] = {
        left: clamp(rawLeft, 84, size.width - 84),
        top: clamp(rawTop, 28, size.height - 28),
        visible: world.z > -1 && world.z < 1,
      };
    }

    const signature = Object.entries(next)
      .map(([id, position]) => `${id}:${Math.round(position.left)}:${Math.round(position.top)}:${position.visible}`)
      .join("|");
    if (signature !== lastSignature.current) {
      lastSignature.current = signature;
      onPositions(next);
    }
  });

  return null;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function labelHeight(kind: RTSCommandScene["entities"][number]["kind"]): number {
  switch (kind) {
    case "building":
      return 2.58;
    case "agent":
      return 1.52;
    case "project-camp":
      return 1.08;
    case "worksite":
      return 1.62;
    case "rally-point":
      return 1.08;
  }
}

function labelStyle(position: LabelPosition | undefined): CSSProperties {
  if (!position) {
    return { visibility: "hidden" };
  }
  return {
    left: `${position.left}px`,
    top: `${position.top}px`,
    visibility: position.visible ? "visible" : "hidden",
  };
}

function useThemeColors(): ThemeColors | undefined {
  const [colors, setColors] = useState<ThemeColors>();

  useEffect(() => {
    const styles = getComputedStyle(document.documentElement);
    const read = (name: string) => styles.getPropertyValue(name).trim();
    setColors({
      background: read("--color-renderer-sky"),
      terrain: read("--color-map-terrain"),
      terrainTable: read("--color-map-table"),
      terrainPath: read("--color-map-path"),
      ridge: read("--color-map-ridge"),
      codex: read("--color-agent-codex"),
      claude: read("--color-agent-claude"),
      selected: read("--color-accent-primary"),
      hover: read("--color-selection-hover"),
      selectionGlow: read("--color-selection-glow"),
      outline: read("--color-hover-outline"),
      fog: read("--color-renderer-fog"),
      stoneDark: read("--color-pbr-stone-dark"),
      stoneLight: read("--color-pbr-stone-light"),
      woodDark: read("--color-pbr-wood-dark"),
      woodLight: read("--color-pbr-wood-light"),
      metalDark: read("--color-pbr-metal-dark"),
      metalLight: read("--color-pbr-metal-light"),
      roof: read("--color-pbr-roof"),
      banner: read("--color-pbr-banner"),
      parchment: read("--color-pbr-parchment"),
      glyph: read("--color-pbr-glyph"),
      buildingTown: read("--color-building-town"),
      buildingBarracks: read("--color-building-barracks"),
      buildingSkills: read("--color-building-skills"),
      buildingRules: read("--color-building-rules"),
      buildingReview: read("--color-building-review"),
      buildingDocker: read("--color-building-docker"),
      buildingScout: read("--color-building-scout"),
      buildingWorkshop: read("--color-building-workshop"),
      camp: read("--color-map-camp"),
      worksite: read("--color-map-worksite"),
      warning: read("--color-status-conflict"),
    });
  }, []);

  return colors;
}
