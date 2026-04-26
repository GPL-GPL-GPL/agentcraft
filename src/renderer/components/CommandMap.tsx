import { useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import type { ThreeEvent } from "@react-three/fiber";
import type { Group } from "three";
import { MOUSE, TOUCH, Vector3 } from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import type {
  AgentTelemetryEvent,
  AgentUnit,
  AgentUnitEntity,
  BuildingEntity,
  BuildingType,
  Mission,
  RTSCommandScene,
  Workspace,
} from "@shared/contracts";
import { buildRTSCommandScene } from "@shared/scene";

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

interface ThemeColors {
  terrain: string;
  ridge: string;
  codex: string;
  claude: string;
  selected: string;
  buildingTown: string;
  buildingBarracks: string;
  buildingSkills: string;
  buildingRules: string;
  buildingReview: string;
  buildingDocker: string;
  buildingScout: string;
  buildingWorkshop: string;
  camp: string;
  worksite: string;
  warning: string;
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
      <Canvas camera={{ position: [0, 10, 12], fov: 45 }} gl={{ preserveDrawingBuffer: true }}>
        <MapCameraControls />
        <SceneLabelProjector scene={scene} onPositions={setLabelPositions} />
        <ambientLight intensity={0.76} />
        <directionalLight position={[4, 8, 6]} intensity={1.22} />
        <Terrain colors={colors} />
        <ProjectCamps scene={scene} colors={colors} selectedWorkspaceId={selectedWorkspaceId} />
        <Worksite scene={scene} colors={colors} />
        <RallyFlags scene={scene} colors={colors} />
        {scene.buildings.map((building) => (
          <BuildingMesh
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
          <MovingAgent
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
      next[entity.id] = {
        left: (world.x * 0.5 + 0.5) * size.width,
        top: (-world.y * 0.5 + 0.5) * size.height,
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

function labelHeight(kind: RTSCommandScene["entities"][number]["kind"]): number {
  switch (kind) {
    case "building":
      return 2.35;
    case "agent":
      return 1.35;
    case "project-camp":
      return 0.95;
    case "worksite":
      return 1.45;
    case "rally-point":
      return 1.0;
  }
}

function Terrain({ colors }: { colors: ThemeColors }) {
  return (
    <>
      <mesh rotation-x={-Math.PI / 2} position={[0, -0.06, 0]}>
        <planeGeometry args={[18, 13, 18, 12]} />
        <meshStandardMaterial color={colors.terrain} roughness={0.9} metalness={0.06} />
      </mesh>
      <gridHelper args={[18, 18, colors.ridge, colors.ridge]} position={[0, 0.01, 0]} />
    </>
  );
}

function BuildingMesh({
  building,
  colors,
  selected,
  hovered,
  onSelect,
  onHover,
}: {
  building: BuildingEntity;
  colors: ThemeColors;
  selected: boolean;
  hovered: boolean;
  onSelect(): void;
  onHover(hovered: boolean): void;
}) {
  const color = buildingColor(building.type, colors);
  return (
    <group
      position={[building.position.x, 0, building.position.z]}
      onClick={(event: ThreeEvent<MouseEvent>) => {
        event.stopPropagation();
        onSelect();
      }}
      onPointerEnter={(event: ThreeEvent<PointerEvent>) => {
        event.stopPropagation();
        onHover(true);
      }}
      onPointerLeave={() => onHover(false)}
    >
      <mesh rotation-x={-Math.PI / 2} position={[0, 0.025, 0]}>
        <boxGeometry args={[building.footprint[0], building.footprint[1], 0.05]} />
        <meshStandardMaterial color={hovered || selected ? colors.selected : colors.ridge} roughness={0.8} />
      </mesh>
      <BuildingSilhouette building={building} color={color} colors={colors} />
      {(selected || hovered) && (
        <mesh rotation-x={-Math.PI / 2} position={[0, 0.04, 0]}>
          <ringGeometry args={[Math.max(building.footprint[0], building.footprint[1]) * 0.62, Math.max(building.footprint[0], building.footprint[1]) * 0.68, 36]} />
          <meshBasicMaterial color={colors.selected} />
        </mesh>
      )}
    </group>
  );
}

function BuildingSilhouette({ building, color, colors }: { building: BuildingEntity; color: string; colors: ThemeColors }) {
  switch (building.type) {
    case "town-hall":
      return (
        <>
          <mesh position={[0, 0.55, 0]}>
            <boxGeometry args={[1.4, 1.1, 1.25]} />
            <meshStandardMaterial color={color} roughness={0.78} />
          </mesh>
          <mesh position={[0, 1.22, 0]}>
            <cylinderGeometry args={[0.72, 0.86, 0.38, 8]} />
            <meshStandardMaterial color={colors.selected} roughness={0.68} />
          </mesh>
          <mesh position={[-0.72, 0.92, 0.72]}>
            <boxGeometry args={[0.12, 0.9, 0.08]} />
            <meshStandardMaterial color={colors.warning} roughness={0.55} />
          </mesh>
        </>
      );
    case "barracks":
      return (
        <>
          <mesh position={[0, 0.32, 0]}>
            <boxGeometry args={[2.2, 0.64, 0.74]} />
            <meshStandardMaterial color={color} roughness={0.82} />
          </mesh>
          <mesh position={[0.95, 0.72, 0]}>
            <boxGeometry args={[0.18, 0.78, 0.88]} />
            <meshStandardMaterial color={colors.selected} roughness={0.65} />
          </mesh>
          <mesh position={[-0.9, 0.72, 0.52]}>
            <coneGeometry args={[0.18, 0.55, 4]} />
            <meshStandardMaterial color={colors.warning} roughness={0.6} />
          </mesh>
        </>
      );
    case "skills-hall":
      return (
        <>
          <mesh position={[0, 0.82, 0]}>
            <cylinderGeometry args={[0.48, 0.62, 1.64, 9]} />
            <meshStandardMaterial color={color} roughness={0.62} metalness={0.1} />
          </mesh>
          <mesh position={[0, 1.78, 0]}>
            <torusGeometry args={[0.48, 0.045, 8, 24]} />
            <meshStandardMaterial color={colors.selected} roughness={0.4} />
          </mesh>
          <mesh position={[0, 2.08, 0]}>
            <coneGeometry args={[0.55, 0.58, 9]} />
            <meshStandardMaterial color={color} roughness={0.66} />
          </mesh>
        </>
      );
    case "rules-library":
      return (
        <>
          <mesh position={[0, 0.38, 0]}>
            <boxGeometry args={[1.64, 0.76, 0.92]} />
            <meshStandardMaterial color={color} roughness={0.84} />
          </mesh>
          {[...Array(4)].map((_, index) => (
            <mesh key={index} position={[-0.58 + index * 0.38, 0.88, 0.5]}>
              <boxGeometry args={[0.22, 0.42, 0.08]} />
              <meshStandardMaterial color={colors.warning} roughness={0.7} />
            </mesh>
          ))}
          <mesh position={[0, 0.92, -0.28]} rotation={[Math.PI / 2, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.12, 0.12, 1.28, 12]} />
            <meshStandardMaterial color={colors.selected} roughness={0.7} />
          </mesh>
        </>
      );
    case "review-tower":
      return (
        <>
          <mesh position={[0, 0.8, 0]}>
            <cylinderGeometry args={[0.34, 0.5, 1.6, 6]} />
            <meshStandardMaterial color={color} roughness={0.72} />
          </mesh>
          <mesh position={[0, 1.72, 0]}>
            <boxGeometry args={[0.98, 0.34, 0.98]} />
            <meshStandardMaterial color={colors.selected} roughness={0.55} />
          </mesh>
          <mesh position={[0, 2.08, 0]}>
            <sphereGeometry args={[0.18, 12, 8]} />
            <meshStandardMaterial color={colors.warning} roughness={0.4} />
          </mesh>
        </>
      );
    case "docker-forge":
      return (
        <>
          <mesh position={[0, 0.44, 0]}>
            <boxGeometry args={[1.52, 0.88, 1.0]} />
            <meshStandardMaterial color={color} roughness={0.82} />
          </mesh>
          <mesh position={[0, 0.96, 0.38]}>
            <cylinderGeometry args={[0.22, 0.18, 0.86, 12]} />
            <meshStandardMaterial color={colors.warning} roughness={0.48} />
          </mesh>
          {[...Array(3)].map((_, index) => (
            <mesh key={index} position={[-0.42 + index * 0.42, 0.25, -0.72]}>
              <boxGeometry args={[0.34, 0.28, 0.34]} />
              <meshStandardMaterial color={colors.ridge} roughness={0.62} />
            </mesh>
          ))}
        </>
      );
    case "scout-tower":
      return (
        <>
          <mesh position={[0, 0.9, 0]}>
            <cylinderGeometry args={[0.18, 0.36, 1.8, 7]} />
            <meshStandardMaterial color={color} roughness={0.72} />
          </mesh>
          <mesh position={[0, 1.88, 0]}>
            <sphereGeometry args={[0.36, 14, 10]} />
            <meshStandardMaterial color={colors.selected} roughness={0.44} />
          </mesh>
          <mesh position={[0.35, 1.88, 0]}>
            <torusGeometry args={[0.18, 0.035, 8, 18]} />
            <meshStandardMaterial color={colors.warning} roughness={0.42} />
          </mesh>
        </>
      );
    case "workshop":
      return (
        <>
          <mesh position={[0, 0.34, 0]}>
            <boxGeometry args={[1.45, 0.68, 0.82]} />
            <meshStandardMaterial color={color} roughness={0.82} />
          </mesh>
          <mesh position={[0.52, 1.0, 0]}>
            <boxGeometry args={[0.12, 1.25, 0.12]} />
            <meshStandardMaterial color={colors.selected} roughness={0.58} />
          </mesh>
          <mesh position={[0.05, 1.56, 0]}>
            <boxGeometry args={[1.12, 0.12, 0.12]} />
            <meshStandardMaterial color={colors.selected} roughness={0.58} />
          </mesh>
          <mesh position={[-0.46, 0.88, 0.5]}>
            <torusGeometry args={[0.24, 0.04, 8, 18]} />
            <meshStandardMaterial color={colors.warning} roughness={0.46} />
          </mesh>
        </>
      );
  }
}

function ProjectCamps({ scene, colors, selectedWorkspaceId }: { scene: ReturnType<typeof buildRTSCommandScene>; colors: ThemeColors; selectedWorkspaceId?: string }) {
  return (
    <>
      {scene.projectCamps.map((camp) => {
        const selected = camp.workspaceId === selectedWorkspaceId;
        return (
          <group key={camp.id} position={[camp.position.x, 0, camp.position.z]}>
            <mesh position={[0, 0.2, 0]}>
              <coneGeometry args={[0.72, 0.4, 4]} />
              <meshStandardMaterial color={selected ? colors.selected : colors.camp} roughness={0.76} />
            </mesh>
            <mesh position={[0.72, 0.28, 0.32]}>
              <boxGeometry args={[0.34, 0.32, 0.42]} />
              <meshStandardMaterial color={colors.ridge} roughness={0.8} />
            </mesh>
            <mesh position={[-0.58, 0.55, -0.3]}>
              <boxGeometry args={[0.08, 0.9, 0.08]} />
              <meshStandardMaterial color={colors.selected} roughness={0.6} />
            </mesh>
          </group>
        );
      })}
    </>
  );
}

function Worksite({ scene, colors }: { scene: ReturnType<typeof buildRTSCommandScene>; colors: ThemeColors }) {
  return (
    <>
      {scene.worksites.map((worksite) => (
        <group key={worksite.id} position={[worksite.position.x, 0, worksite.position.z]}>
          {[...Array(5)].map((_, index) => (
            <group key={index} position={[(index % 3) * 0.55 - 0.55, 0, Math.floor(index / 3) * 0.55 - 0.28]}>
              <mesh position={[0, 0.42, 0]}>
                <cylinderGeometry args={[0.1, 0.13, 0.84, 8]} />
                <meshStandardMaterial color={colors.worksite} roughness={0.82} />
              </mesh>
              <mesh position={[0, 0.98, 0]}>
                <coneGeometry args={[0.34, 0.72, 8]} />
                <meshStandardMaterial color={colors.camp} roughness={0.78} />
              </mesh>
            </group>
          ))}
          <mesh position={[0.78, 0.16, -0.48]} rotation-z={Math.PI / 2}>
            <cylinderGeometry args={[0.12, 0.12, 0.9, 10]} />
            <meshStandardMaterial color={colors.warning} roughness={0.8} />
          </mesh>
        </group>
      ))}
    </>
  );
}

function RallyFlags({ scene, colors }: { scene: ReturnType<typeof buildRTSCommandScene>; colors: ThemeColors }) {
  return (
    <>
      {scene.rallyPoints.map((rally) => (
        <group key={rally.id} position={[rally.position.x, 0, rally.position.z]}>
          <mesh position={[0, 0.45, 0]}>
            <cylinderGeometry args={[0.04, 0.04, 0.9, 8]} />
            <meshStandardMaterial color={colors.selected} roughness={0.5} />
          </mesh>
          <mesh position={[0.18, 0.72, 0]}>
            <boxGeometry args={[0.36, 0.24, 0.04]} />
            <meshStandardMaterial color={colors.warning} roughness={0.55} />
          </mesh>
        </group>
      ))}
    </>
  );
}

function MovingAgent({
  agent,
  targetPositions,
  colors,
  selected,
  onSelect,
}: {
  agent: ReturnType<typeof buildRTSCommandScene>["agents"][number];
  targetPositions: Map<string, Vector3>;
  colors: ThemeColors;
  selected: boolean;
  onSelect(): void;
}) {
  const ref = useRef<Group>(null);
  const target = agent.order.targetEntityId ? targetPositions.get(agent.order.targetEntityId) : undefined;
  useFrame((_state, delta) => {
    if (!ref.current || !target) {
      return;
    }
    ref.current.position.lerp(target, Math.min(1, delta * 1.6));
  });

  return (
    <group
      ref={ref}
      position={[agent.position.x, 0.34, agent.position.z]}
      onClick={(event: ThreeEvent<MouseEvent>) => {
        event.stopPropagation();
        onSelect();
      }}
    >
      <mesh position={[0, 0.18, 0]}>
        <cylinderGeometry args={[0.22, 0.28, 0.36, 10]} />
        <meshStandardMaterial color={agent.runtime === "codex" ? colors.codex : colors.claude} roughness={0.58} />
      </mesh>
      <mesh position={[0, 0.55, 0]}>
        <coneGeometry args={[0.25, 0.42, 10]} />
        <meshStandardMaterial color={selected ? colors.selected : colors.ridge} roughness={0.54} metalness={0.12} />
      </mesh>
      {agent.order.type === "work" && (
        <mesh position={[0.32, 0.36, 0]} rotation-z={0.8}>
          <boxGeometry args={[0.08, 0.58, 0.08]} />
          <meshStandardMaterial color={colors.warning} roughness={0.5} />
        </mesh>
      )}
      {selected && (
        <mesh rotation-x={-Math.PI / 2} position={[0, -0.33, 0]}>
          <ringGeometry args={[0.48, 0.56, 32]} />
          <meshBasicMaterial color={colors.selected} />
        </mesh>
      )}
    </group>
  );
}

function buildingColor(type: BuildingType, colors: ThemeColors): string {
  switch (type) {
    case "town-hall":
      return colors.buildingTown;
    case "barracks":
      return colors.buildingBarracks;
    case "skills-hall":
      return colors.buildingSkills;
    case "rules-library":
      return colors.buildingRules;
    case "review-tower":
      return colors.buildingReview;
    case "docker-forge":
      return colors.buildingDocker;
    case "scout-tower":
      return colors.buildingScout;
    case "workshop":
      return colors.buildingWorkshop;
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
      terrain: read("--color-map-terrain"),
      ridge: read("--color-map-ridge"),
      codex: read("--color-agent-codex"),
      claude: read("--color-agent-claude"),
      selected: read("--color-accent-primary"),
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
