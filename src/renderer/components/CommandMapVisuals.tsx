import { useMemo, useRef } from "react";
import { useFrame, useLoader } from "@react-three/fiber";
import type { ThreeEvent } from "@react-three/fiber";
import type { Group, Mesh, Object3D, Texture } from "three";
import { DoubleSide, RepeatWrapping, SRGBColorSpace, TextureLoader, Vector3 } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { AgentUnitEntity, BuildingEntity, BuildingType, RTSCommandScene } from "../../shared/contracts";

export interface ThemeColors {
  background: string;
  terrain: string;
  terrainTable: string;
  terrainPath: string;
  ridge: string;
  codex: string;
  claude: string;
  selected: string;
  hover: string;
  selectionGlow: string;
  outline: string;
  fog: string;
  stoneDark: string;
  stoneLight: string;
  woodDark: string;
  woodLight: string;
  metalDark: string;
  metalLight: string;
  roof: string;
  banner: string;
  parchment: string;
  glyph: string;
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

type Scene = RTSCommandScene;
type PbrSet = "ground" | "stone" | "wood";

const PBR_TEXTURES: Record<PbrSet, { color: string; normal: string; roughness: string }> = {
  ground: {
    color: new URL("../assets/pbr/ambientcg/Ground103/Ground103_1K-JPG_Color.jpg", import.meta.url).href,
    normal: new URL("../assets/pbr/ambientcg/Ground103/Ground103_1K-JPG_NormalGL.jpg", import.meta.url).href,
    roughness: new URL("../assets/pbr/ambientcg/Ground103/Ground103_1K-JPG_Roughness.jpg", import.meta.url).href,
  },
  stone: {
    color: new URL("../assets/pbr/ambientcg/PavingStones018/PavingStones018_1K-JPG_Color.jpg", import.meta.url).href,
    normal: new URL("../assets/pbr/ambientcg/PavingStones018/PavingStones018_1K-JPG_NormalGL.jpg", import.meta.url).href,
    roughness: new URL("../assets/pbr/ambientcg/PavingStones018/PavingStones018_1K-JPG_Roughness.jpg", import.meta.url).href,
  },
  wood: {
    color: new URL("../assets/pbr/ambientcg/WoodFloor051/WoodFloor051_1K-JPG_Color.jpg", import.meta.url).href,
    normal: new URL("../assets/pbr/ambientcg/WoodFloor051/WoodFloor051_1K-JPG_NormalGL.jpg", import.meta.url).href,
    roughness: new URL("../assets/pbr/ambientcg/WoodFloor051/WoodFloor051_1K-JPG_Roughness.jpg", import.meta.url).href,
  },
};

export function CommandTerrain({ colors }: { colors: ThemeColors }) {
  return (
    <>
      <color attach="background" args={[colors.background]} />
      <fog attach="fog" args={[colors.fog, 10, 25]} />
      <mesh receiveShadow rotation-x={-Math.PI / 2} position={[0, -0.08, 0]}>
        <planeGeometry args={[21, 15.5, 96, 72]} />
        <PbrMaterial set="ground" tint={colors.terrain} repeat={[6, 4]} roughness={0.95} metalness={0.02} />
      </mesh>
      <mesh receiveShadow position={[0, -0.24, 0]}>
        <boxGeometry args={[21.4, 0.32, 15.9]} />
        <meshStandardMaterial color={colors.terrainTable} roughness={0.82} metalness={0.12} />
      </mesh>
      <mesh receiveShadow position={[0, -0.45, 0]}>
        <boxGeometry args={[22.2, 0.28, 16.7]} />
        <meshStandardMaterial color={colors.woodDark} roughness={0.78} metalness={0.04} />
      </mesh>
      {COMMAND_PATHS.map((path) => (
        <mesh
          key={path.id}
          receiveShadow
          rotation-y={path.rotation}
          position={[path.x, 0.012, path.z]}
        >
          <boxGeometry args={[path.width, 0.045, path.length, 4, 1, 8]} />
          <PbrMaterial set="stone" tint={colors.terrainPath} repeat={[path.repeatX, path.repeatZ]} roughness={0.9} metalness={0.04} />
        </mesh>
      ))}
      <mesh rotation-x={-Math.PI / 2} position={[0, 0.018, 0]}>
        <ringGeometry args={[6.1, 6.18, 96]} />
        <meshBasicMaterial color={colors.ridge} transparent opacity={0.72} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position={[0, 0.02, 0]}>
        <ringGeometry args={[8.65, 8.72, 128]} />
        <meshBasicMaterial color={colors.outline} transparent opacity={0.4} />
      </mesh>
    </>
  );
}

export function HighFidelityBuilding({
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
  const accent = buildingColor(building.type, colors);
  const pulseRef = useRef<Group>(null);

  useFrame(({ clock }) => {
    if (!pulseRef.current) {
      return;
    }
    const scale = 1 + Math.sin(clock.elapsedTime * 2.4) * 0.03;
    pulseRef.current.scale.set(scale, scale, scale);
  });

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
      <mesh visible={false} position={[0, 1.05, 0]}>
        <boxGeometry args={[building.footprint[0] + 0.85, 2.7, building.footprint[1] + 0.85]} />
        <meshBasicMaterial transparent opacity={0} />
      </mesh>
      <mesh receiveShadow rotation-x={-Math.PI / 2} position={[0, 0.018, 0]}>
        <boxGeometry args={[building.footprint[0] + 0.35, building.footprint[1] + 0.35, 0.08]} />
        <PbrMaterial set="stone" tint={selected || hovered ? colors.hover : colors.ridge} repeat={[1.4, 1.1]} roughness={0.88} metalness={0.04} />
      </mesh>
      <BuildingStructure building={building} accent={accent} colors={colors} selected={selected} />
      {(selected || hovered) && (
        <group ref={pulseRef}>
          <SelectionRings colors={colors} radius={Math.max(building.footprint[0], building.footprint[1]) * 0.65} />
        </group>
      )}
    </group>
  );
}

export function ProjectCampsVisual({ scene, colors, selectedWorkspaceId }: { scene: Scene; colors: ThemeColors; selectedWorkspaceId?: string }) {
  return (
    <>
      {scene.projectCamps.map((camp) => {
        const selected = camp.workspaceId === selectedWorkspaceId;
        return (
          <group key={camp.id} position={[camp.position.x, 0, camp.position.z]}>
            <mesh receiveShadow rotation-x={-Math.PI / 2} position={[0, 0.015, 0]}>
              <circleGeometry args={[1.05, 48]} />
              <PbrMaterial set="ground" tint={selected ? colors.hover : colors.camp} repeat={[1.2, 1.2]} roughness={0.92} metalness={0.02} />
            </mesh>
            <Tent colors={colors} position={[-0.36, 0.22, 0]} rotation={0.1} selected={selected} />
            <Tent colors={colors} position={[0.45, 0.18, -0.32]} rotation={-0.35} selected={selected} small />
            <CrateStack colors={colors} position={[0.62, 0.17, 0.44]} />
            <BranchFlag colors={colors} active={camp.activeMissionIds.length > 0} position={[-0.85, 0, -0.42]} />
            {selected && <SelectionRings colors={colors} radius={1.18} />}
          </group>
        );
      })}
    </>
  );
}

export function WorksiteVisual({ scene, colors }: { scene: Scene; colors: ThemeColors }) {
  return (
    <>
      {scene.worksites.map((worksite) => (
        <group key={worksite.id} position={[worksite.position.x, 0, worksite.position.z]}>
          <mesh receiveShadow rotation-x={-Math.PI / 2} position={[0, 0.012, 0]}>
            <circleGeometry args={[1.55, 64]} />
            <PbrMaterial set="ground" tint={colors.worksite} repeat={[1.6, 1.6]} roughness={0.96} metalness={0.02} />
          </mesh>
          {TREE_POSITIONS.map((tree, index) => (
            <Tree key={index} colors={colors} position={[tree.x, 0, tree.z]} scale={tree.scale} />
          ))}
          <LogPile colors={colors} position={[0.72, 0.12, -0.52]} />
          <LogPile colors={colors} position={[-0.58, 0.12, 0.54]} rotation={0.72} />
          {worksite.activeMissionIds.length > 0 && <ChopBeacon colors={colors} />}
        </group>
      ))}
    </>
  );
}

export function RallyFlagsVisual({ scene, colors }: { scene: Scene; colors: ThemeColors }) {
  return (
    <>
      {scene.rallyPoints.map((rally) => (
        <group key={rally.id} position={[rally.position.x, 0, rally.position.z]}>
          <mesh castShadow position={[0, 0.55, 0]}>
            <cylinderGeometry args={[0.035, 0.05, 1.1, 16]} />
            <meshStandardMaterial color={colors.metalLight} roughness={0.42} metalness={0.38} />
          </mesh>
          <mesh castShadow position={[0.22, 0.86, 0]} rotation-y={0.15}>
            <boxGeometry args={[0.46, 0.26, 0.035]} />
            <meshStandardMaterial color={colors.banner} roughness={0.62} metalness={0.02} />
          </mesh>
          <mesh rotation-x={-Math.PI / 2} position={[0, 0.035, 0]}>
            <ringGeometry args={[0.38, 0.45, 36]} />
            <meshBasicMaterial color={colors.selected} transparent opacity={0.56} />
          </mesh>
        </group>
      ))}
    </>
  );
}

export function MovingAgentVisual({
  agent,
  targetPositions,
  colors,
  selected,
  onSelect,
}: {
  agent: AgentUnitEntity;
  targetPositions: Map<string, Vector3>;
  colors: ThemeColors;
  selected: boolean;
  onSelect(): void;
}) {
  const ref = useRef<Group>(null);
  const toolRef = useRef<Group>(null);
  const scratch = useMemo(() => new Vector3(), []);
  const target = agent.order.targetEntityId ? targetPositions.get(agent.order.targetEntityId) : undefined;
  const unitColor = agent.runtime === "codex" ? colors.codex : colors.claude;

  useFrame(({ clock }, delta) => {
    if (ref.current && target) {
      scratch.set(target.x, 0.38, target.z);
      ref.current.position.lerp(scratch, Math.min(1, delta * 1.7));
    }
    if (toolRef.current && agent.order.type === "work") {
      toolRef.current.rotation.z = 0.6 + Math.sin(clock.elapsedTime * 8) * 0.46;
    }
  });

  return (
    <group
      ref={ref}
      position={[agent.position.x, 0.38, agent.position.z]}
      onClick={(event: ThreeEvent<MouseEvent>) => {
        event.stopPropagation();
        onSelect();
      }}
    >
      <mesh visible={false} position={[0, 0.45, 0]}>
        <sphereGeometry args={[0.72, 16, 12]} />
        <meshBasicMaterial transparent opacity={0} />
      </mesh>
      <mesh castShadow receiveShadow position={[0, 0.1, 0]}>
        <cylinderGeometry args={[0.28, 0.34, 0.22, 28]} />
        <PbrMaterial set="stone" tint={selected ? colors.hover : colors.ridge} repeat={[0.6, 0.6]} roughness={0.74} metalness={0.2} />
      </mesh>
      <mesh castShadow position={[0, 0.42, 0]}>
        <capsuleGeometry args={[0.21, 0.32, 8, 18]} />
        <meshStandardMaterial color={unitColor} roughness={0.48} metalness={0.24} />
      </mesh>
      <mesh castShadow position={[0, 0.82, 0]}>
        <sphereGeometry args={[0.2, 28, 16]} />
        <meshStandardMaterial color={colors.metalLight} roughness={0.36} metalness={0.34} />
      </mesh>
      <mesh castShadow position={[0, 0.63, -0.18]} rotation-x={0.22}>
        <boxGeometry args={[0.52, 0.08, 0.13]} />
        <meshStandardMaterial color={colors.metalDark} roughness={0.44} metalness={0.5} />
      </mesh>
      <group ref={toolRef} position={[0.34, 0.48, 0]} rotation-z={0.75}>
        <mesh castShadow position={[0, 0.08, 0]}>
          <cylinderGeometry args={[0.025, 0.035, 0.62, 12]} />
          <meshStandardMaterial color={colors.woodLight} roughness={0.72} />
        </mesh>
        <mesh castShadow position={[0, 0.42, 0]} rotation-z={Math.PI / 2}>
          <boxGeometry args={[0.2, 0.08, 0.04]} />
          <meshStandardMaterial color={colors.metalLight} roughness={0.32} metalness={0.66} />
        </mesh>
      </group>
      {agent.invokedSkills.slice(0, 3).map((skill, index) => (
        <SkillPlaque key={skill} colors={colors} position={[-0.34 + index * 0.34, 1.24 + index * 0.04, 0]} />
      ))}
      {(selected || agent.order.type !== "idle") && <SelectionRings colors={colors} radius={0.58} compact />}
    </group>
  );
}

export function AssetModel({
  url,
  scale = 1,
  position = [0, 0, 0],
}: {
  url: string;
  scale?: number | [number, number, number];
  position?: [number, number, number];
}) {
  const gltf = useLoader(GLTFLoader, url);
  const scene = useMemo(() => {
    const cloned = gltf.scene.clone(true);
    cloned.traverse((object: Object3D) => {
      const mesh = object as Mesh;
      if (mesh.isMesh) {
        mesh.castShadow = true;
        mesh.receiveShadow = true;
      }
    });
    return cloned;
  }, [gltf.scene]);

  return <primitive object={scene} scale={scale} position={position} />;
}

function BuildingStructure({
  building,
  accent,
  colors,
  selected,
}: {
  building: BuildingEntity;
  accent: string;
  colors: ThemeColors;
  selected: boolean;
}) {
  switch (building.type) {
    case "town-hall":
      return <TownHall colors={colors} accent={accent} selected={selected} />;
    case "barracks":
      return <Barracks colors={colors} accent={accent} />;
    case "skills-hall":
      return <SkillsHall colors={colors} accent={accent} />;
    case "rules-library":
      return <RulesLibrary colors={colors} accent={accent} />;
    case "review-tower":
      return <ReviewTower colors={colors} accent={accent} />;
    case "docker-forge":
      return <DockerForge colors={colors} accent={accent} active={building.state === "ready"} />;
    case "scout-tower":
      return <ScoutTower colors={colors} accent={accent} />;
    case "workshop":
      return <Workshop colors={colors} accent={accent} />;
  }
}

function TownHall({ colors, accent, selected }: StructureProps & { selected: boolean }) {
  return (
    <>
      <mesh castShadow receiveShadow position={[0, 0.48, 0]}>
        <boxGeometry args={[1.55, 0.95, 1.28, 6, 4, 6]} />
        <PbrMaterial set="stone" tint={accent} repeat={[1.1, 0.9]} roughness={0.86} metalness={0.04} />
      </mesh>
      <mesh castShadow position={[0, 1.08, 0]}>
        <coneGeometry args={[1.04, 0.58, 16]} />
        <PbrMaterial set="wood" tint={colors.roof} repeat={[1.1, 0.65]} roughness={0.76} metalness={0.02} />
      </mesh>
      {CORNER_TOWERS.map((tower) => (
        <group key={tower.id} position={[tower.x, 0, tower.z]}>
          <mesh castShadow receiveShadow position={[0, 0.67, 0]}>
            <cylinderGeometry args={[0.22, 0.27, 1.22, 24]} />
            <PbrMaterial set="stone" tint={colors.stoneLight} repeat={[0.6, 1.1]} roughness={0.84} metalness={0.04} />
          </mesh>
          <mesh castShadow position={[0, 1.36, 0]}>
            <coneGeometry args={[0.31, 0.42, 18]} />
            <meshStandardMaterial color={colors.roof} roughness={0.66} metalness={0.03} />
          </mesh>
        </group>
      ))}
      <mesh position={[0, 0.76, 0.66]} rotation-x={-Math.PI / 2}>
        <circleGeometry args={[0.32, 40]} />
        <meshStandardMaterial color={selected ? colors.selected : colors.glyph} emissive={colors.selectionGlow} emissiveIntensity={0.55} roughness={0.38} />
      </mesh>
      <Banner colors={colors} position={[-0.72, 0.93, 0.7]} />
      <Banner colors={colors} position={[0.72, 0.93, 0.7]} mirrored />
    </>
  );
}

function Barracks({ colors, accent }: StructureProps) {
  return (
    <>
      <mesh castShadow receiveShadow position={[0, 0.34, 0]}>
        <boxGeometry args={[2.25, 0.68, 0.72, 8, 3, 3]} />
        <PbrMaterial set="wood" tint={accent} repeat={[1.8, 0.8]} roughness={0.82} metalness={0.02} />
      </mesh>
      <mesh castShadow position={[0, 0.8, 0]}>
        <coneGeometry args={[1.28, 0.46, 4]} />
        <meshStandardMaterial color={colors.roof} roughness={0.72} metalness={0.03} />
      </mesh>
      <SpawnGate colors={colors} position={[0.94, 0, 0.06]} />
      <WeaponRack colors={colors} position={[-0.92, 0, 0.56]} />
      <BranchFlag colors={colors} active position={[-1.2, 0, -0.42]} />
    </>
  );
}

function SkillsHall({ colors, accent }: StructureProps) {
  const ringRef = useRef<Group>(null);
  useFrame(({ clock }) => {
    if (ringRef.current) {
      ringRef.current.rotation.y = clock.elapsedTime * 0.9;
    }
  });

  return (
    <>
      <mesh castShadow receiveShadow position={[0, 0.8, 0]}>
        <cylinderGeometry args={[0.5, 0.7, 1.6, 32]} />
        <PbrMaterial set="stone" tint={accent} repeat={[0.9, 1.4]} roughness={0.74} metalness={0.08} />
      </mesh>
      <mesh castShadow position={[0, 1.78, 0]}>
        <coneGeometry args={[0.66, 0.64, 32]} />
        <meshStandardMaterial color={colors.roof} roughness={0.58} metalness={0.12} />
      </mesh>
      <group ref={ringRef} position={[0, 1.25, 0]}>
        <mesh>
          <torusGeometry args={[0.78, 0.025, 12, 72]} />
          <meshStandardMaterial color={colors.glyph} emissive={colors.selectionGlow} emissiveIntensity={0.48} roughness={0.32} metalness={0.32} />
        </mesh>
        {GLYPH_POSITIONS.map((glyph, index) => (
          <SkillPlaque key={index} colors={colors} position={[glyph.x, glyph.y, glyph.z]} />
        ))}
      </group>
    </>
  );
}

function RulesLibrary({ colors, accent }: StructureProps) {
  return (
    <>
      <mesh castShadow receiveShadow position={[0, 0.42, 0]}>
        <boxGeometry args={[1.72, 0.84, 0.98, 8, 4, 4]} />
        <PbrMaterial set="wood" tint={accent} repeat={[1.3, 0.8]} roughness={0.84} metalness={0.02} />
      </mesh>
      <mesh castShadow position={[0, 0.96, 0]}>
        <coneGeometry args={[1.02, 0.42, 4]} />
        <meshStandardMaterial color={colors.roof} roughness={0.7} metalness={0.03} />
      </mesh>
      {[0, 1, 2, 3].map((index) => (
        <ScrollRack key={index} colors={colors} position={[-0.58 + index * 0.38, 0.82, 0.52]} />
      ))}
      <ParchmentPanel colors={colors} position={[-0.44, 0.52, -0.55]} />
      <ParchmentPanel colors={colors} position={[0.42, 0.52, -0.55]} />
    </>
  );
}

function ReviewTower({ colors, accent }: StructureProps) {
  const beaconRef = useRef<Group>(null);
  useFrame(({ clock }) => {
    if (beaconRef.current) {
      const scale = 1 + Math.sin(clock.elapsedTime * 3.2) * 0.08;
      beaconRef.current.scale.set(scale, scale, scale);
    }
  });

  return (
    <>
      <mesh castShadow receiveShadow position={[0, 0.62, 0]}>
        <cylinderGeometry args={[0.36, 0.52, 1.24, 8]} />
        <PbrMaterial set="stone" tint={accent} repeat={[0.8, 1.2]} roughness={0.82} metalness={0.04} />
      </mesh>
      <mesh castShadow receiveShadow position={[0, 1.34, 0]}>
        <boxGeometry args={[1.04, 0.28, 1.04, 4, 2, 4]} />
        <PbrMaterial set="wood" tint={colors.woodLight} repeat={[0.9, 0.5]} roughness={0.76} metalness={0.02} />
      </mesh>
      <mesh castShadow position={[0, 1.66, 0]}>
        <coneGeometry args={[0.78, 0.42, 4]} />
        <meshStandardMaterial color={colors.roof} roughness={0.68} metalness={0.04} />
      </mesh>
      <group ref={beaconRef} position={[0, 1.98, 0]}>
        <mesh>
          <sphereGeometry args={[0.16, 32, 16]} />
          <meshStandardMaterial color={colors.warning} emissive={colors.warning} emissiveIntensity={0.82} roughness={0.28} />
        </mesh>
        <pointLight color={colors.warning} intensity={0.65} distance={3.2} />
      </group>
      <DiffRibbon colors={colors} position={[-0.48, 1.42, 0.58]} />
      <DiffRibbon colors={colors} position={[0.46, 1.28, 0.58]} />
    </>
  );
}

function DockerForge({ colors, accent, active }: StructureProps & { active: boolean }) {
  return (
    <>
      <mesh castShadow receiveShadow position={[0, 0.42, 0]}>
        <boxGeometry args={[1.48, 0.84, 1.06, 5, 4, 4]} />
        <PbrMaterial set="stone" tint={accent} repeat={[1.1, 0.9]} roughness={0.86} metalness={0.08} />
      </mesh>
      <mesh castShadow position={[0, 0.84, 0.28]}>
        <cylinderGeometry args={[0.32, 0.26, 0.78, 24]} />
        <meshStandardMaterial color={colors.metalDark} roughness={0.46} metalness={0.56} />
      </mesh>
      <mesh position={[0, 0.62, 0.66]}>
        <circleGeometry args={[0.25, 32]} />
        <meshStandardMaterial color={colors.warning} emissive={colors.warning} emissiveIntensity={active ? 0.92 : 0.25} roughness={0.3} side={DoubleSide} />
      </mesh>
      <SmokePlume colors={colors} position={[0.04, 1.34, 0.32]} />
      {[-0.44, 0, 0.44].map((x) => (
        <mesh key={x} castShadow receiveShadow position={[x, 0.2, -0.68]}>
          <boxGeometry args={[0.34, 0.28, 0.34, 2, 2, 2]} />
          <meshStandardMaterial color={active ? colors.metalLight : colors.ridge} roughness={0.52} metalness={0.42} />
        </mesh>
      ))}
    </>
  );
}

function ScoutTower({ colors, accent }: StructureProps) {
  const lensRef = useRef<Group>(null);
  useFrame(({ clock }) => {
    if (lensRef.current) {
      lensRef.current.rotation.y = Math.sin(clock.elapsedTime * 1.4) * 0.38;
    }
  });

  return (
    <>
      <mesh castShadow receiveShadow position={[0, 0.72, 0]}>
        <cylinderGeometry args={[0.18, 0.38, 1.44, 10]} />
        <PbrMaterial set="wood" tint={accent} repeat={[0.5, 1.4]} roughness={0.78} metalness={0.03} />
      </mesh>
      <mesh castShadow receiveShadow position={[0, 1.48, 0]}>
        <boxGeometry args={[0.82, 0.28, 0.82, 3, 2, 3]} />
        <PbrMaterial set="wood" tint={colors.woodLight} repeat={[0.8, 0.4]} roughness={0.74} metalness={0.02} />
      </mesh>
      <group ref={lensRef} position={[0.34, 1.54, 0.05]}>
        <mesh castShadow rotation-y={Math.PI / 2}>
          <torusGeometry args={[0.18, 0.035, 12, 32]} />
          <meshStandardMaterial color={colors.metalLight} roughness={0.28} metalness={0.72} />
        </mesh>
        <mesh rotation-y={Math.PI / 2}>
          <circleGeometry args={[0.13, 32]} />
          <meshStandardMaterial color={colors.glyph} emissive={colors.selectionGlow} emissiveIntensity={0.42} roughness={0.22} side={DoubleSide} />
        </mesh>
      </group>
      <BranchFlag colors={colors} active position={[-0.28, 0.9, 0.42]} small />
    </>
  );
}

function Workshop({ colors, accent }: StructureProps) {
  const gearRef = useRef<Group>(null);
  useFrame(({ clock }) => {
    if (gearRef.current) {
      gearRef.current.rotation.z = clock.elapsedTime * 0.9;
    }
  });

  return (
    <>
      <mesh castShadow receiveShadow position={[0, 0.34, 0]}>
        <boxGeometry args={[1.46, 0.68, 0.84, 6, 3, 4]} />
        <PbrMaterial set="wood" tint={accent} repeat={[1.2, 0.7]} roughness={0.82} metalness={0.02} />
      </mesh>
      <mesh castShadow position={[0.46, 0.98, 0]}>
        <boxGeometry args={[0.12, 1.22, 0.12]} />
        <meshStandardMaterial color={colors.metalDark} roughness={0.4} metalness={0.58} />
      </mesh>
      <mesh castShadow position={[0.02, 1.54, 0]}>
        <boxGeometry args={[1.08, 0.12, 0.12]} />
        <meshStandardMaterial color={colors.metalDark} roughness={0.4} metalness={0.58} />
      </mesh>
      <mesh castShadow position={[-0.42, 0.24, 0.52]}>
        <boxGeometry args={[0.72, 0.18, 0.34]} />
        <PbrMaterial set="wood" tint={colors.woodLight} repeat={[0.8, 0.35]} roughness={0.78} metalness={0.02} />
      </mesh>
      <group ref={gearRef} position={[-0.52, 0.84, 0.48]} rotation-y={Math.PI / 2}>
        <mesh castShadow>
          <torusGeometry args={[0.24, 0.045, 12, 28]} />
          <meshStandardMaterial color={colors.metalLight} roughness={0.32} metalness={0.72} />
        </mesh>
        {[0, 1, 2, 3, 4, 5].map((index) => (
          <mesh key={index} castShadow rotation-z={(Math.PI / 3) * index}>
            <boxGeometry args={[0.1, 0.34, 0.04]} />
            <meshStandardMaterial color={colors.metalLight} roughness={0.34} metalness={0.68} />
          </mesh>
        ))}
      </group>
      <CrateStack colors={colors} position={[0.62, 0.16, -0.48]} />
    </>
  );
}

function Tent({ colors, position, rotation, selected, small = false }: { colors: ThemeColors; position: [number, number, number]; rotation: number; selected: boolean; small?: boolean }) {
  const scale = small ? 0.72 : 1;
  return (
    <group position={position} rotation-y={rotation} scale={scale}>
      <mesh castShadow receiveShadow position={[0, 0.16, 0]}>
        <coneGeometry args={[0.52, 0.38, 4]} />
        <meshStandardMaterial color={selected ? colors.hover : colors.banner} roughness={0.78} metalness={0.02} />
      </mesh>
      <mesh castShadow position={[0, 0.21, 0.28]}>
        <boxGeometry args={[0.08, 0.24, 0.08]} />
        <meshStandardMaterial color={colors.woodLight} roughness={0.72} />
      </mesh>
    </group>
  );
}

function Tree({ colors, position, scale }: { colors: ThemeColors; position: [number, number, number]; scale: number }) {
  return (
    <group position={position} scale={scale}>
      <mesh castShadow receiveShadow position={[0, 0.42, 0]}>
        <cylinderGeometry args={[0.09, 0.13, 0.84, 18]} />
        <PbrMaterial set="wood" tint={colors.woodDark} repeat={[0.3, 0.8]} roughness={0.86} metalness={0.01} />
      </mesh>
      <mesh castShadow position={[0, 0.96, 0]}>
        <coneGeometry args={[0.36, 0.7, 18]} />
        <meshStandardMaterial color={colors.worksite} roughness={0.82} metalness={0.02} />
      </mesh>
      <mesh castShadow position={[0, 1.24, 0]}>
        <coneGeometry args={[0.28, 0.56, 18]} />
        <meshStandardMaterial color={colors.camp} roughness={0.84} metalness={0.02} />
      </mesh>
    </group>
  );
}

function SelectionRings({ colors, radius, compact = false }: { colors: ThemeColors; radius: number; compact?: boolean }) {
  return (
    <>
      <mesh rotation-x={-Math.PI / 2} position={[0, compact ? -0.34 : 0.046, 0]}>
        <ringGeometry args={[radius, radius + 0.065, 72]} />
        <meshBasicMaterial color={colors.selected} transparent opacity={0.92} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position={[0, compact ? -0.335 : 0.052, 0]}>
        <ringGeometry args={[radius + 0.12, radius + 0.17, 72]} />
        <meshBasicMaterial color={colors.selectionGlow} transparent opacity={0.38} />
      </mesh>
    </>
  );
}

function PbrMaterial({
  set,
  tint,
  repeat,
  roughness,
  metalness,
}: {
  set: PbrSet;
  tint: string;
  repeat: [number, number];
  roughness: number;
  metalness: number;
}) {
  const maps = usePbrMaps(set, repeat);
  return (
    <meshStandardMaterial
      color={tint}
      map={maps.color}
      normalMap={maps.normal}
      roughnessMap={maps.roughness}
      roughness={roughness}
      metalness={metalness}
    />
  );
}

function usePbrMaps(set: PbrSet, repeat: [number, number]) {
  const loaded = useLoader(TextureLoader, [PBR_TEXTURES[set].color, PBR_TEXTURES[set].normal, PBR_TEXTURES[set].roughness]);

  return useMemo(() => {
    const [color, normal, roughness] = loaded.map((texture) => configureTexture(texture, repeat));
    color.colorSpace = SRGBColorSpace;
    return { color, normal, roughness };
  }, [loaded, repeat]);
}

function configureTexture(texture: Texture, repeat: [number, number]): Texture {
  const cloned = texture.clone();
  cloned.wrapS = RepeatWrapping;
  cloned.wrapT = RepeatWrapping;
  cloned.repeat.set(repeat[0], repeat[1]);
  cloned.needsUpdate = true;
  return cloned;
}

function Banner({ colors, position, mirrored = false }: { colors: ThemeColors; position: [number, number, number]; mirrored?: boolean }) {
  return (
    <group position={position} rotation-y={mirrored ? -0.18 : 0.18}>
      <mesh castShadow position={[0, 0.12, 0]}>
        <cylinderGeometry args={[0.025, 0.032, 0.72, 12]} />
        <meshStandardMaterial color={colors.metalDark} roughness={0.42} metalness={0.44} />
      </mesh>
      <mesh castShadow position={[mirrored ? -0.16 : 0.16, 0.28, 0]}>
        <boxGeometry args={[0.28, 0.34, 0.035]} />
        <meshStandardMaterial color={colors.banner} roughness={0.68} metalness={0.02} />
      </mesh>
    </group>
  );
}

function BranchFlag({ colors, active, position, small = false }: { colors: ThemeColors; active: boolean; position: [number, number, number]; small?: boolean }) {
  const height = small ? 0.56 : 0.92;
  return (
    <group position={position}>
      <mesh castShadow position={[0, height * 0.5, 0]}>
        <cylinderGeometry args={[0.024, 0.034, height, 12]} />
        <meshStandardMaterial color={colors.metalLight} roughness={0.38} metalness={0.54} />
      </mesh>
      <mesh castShadow position={[0.18, height * 0.82, 0]}>
        <boxGeometry args={[small ? 0.26 : 0.36, small ? 0.16 : 0.23, 0.032]} />
        <meshStandardMaterial color={active ? colors.selected : colors.banner} roughness={0.62} metalness={0.02} />
      </mesh>
      {active && <pointLight color={colors.selected} intensity={0.28} distance={1.8} position={[0.18, height * 0.82, 0]} />}
    </group>
  );
}

function SpawnGate({ colors, position }: { colors: ThemeColors; position: [number, number, number] }) {
  return (
    <group position={position}>
      {[-0.18, 0.18].map((x) => (
        <mesh key={x} castShadow position={[x, 0.45, 0]}>
          <boxGeometry args={[0.12, 0.9, 0.16]} />
          <PbrMaterial set="wood" tint={colors.woodDark} repeat={[0.28, 0.8]} roughness={0.8} metalness={0.02} />
        </mesh>
      ))}
      <mesh castShadow position={[0, 0.86, 0]}>
        <boxGeometry args={[0.56, 0.12, 0.18]} />
        <meshStandardMaterial color={colors.metalDark} roughness={0.42} metalness={0.46} />
      </mesh>
      <mesh position={[0, 0.42, 0.09]}>
        <circleGeometry args={[0.18, 32]} />
        <meshStandardMaterial color={colors.selected} emissive={colors.selectionGlow} emissiveIntensity={0.48} roughness={0.3} side={DoubleSide} />
      </mesh>
    </group>
  );
}

function WeaponRack({ colors, position }: { colors: ThemeColors; position: [number, number, number] }) {
  return (
    <group position={position} rotation-y={-0.2}>
      <mesh castShadow position={[0, 0.22, 0]}>
        <boxGeometry args={[0.72, 0.1, 0.12]} />
        <meshStandardMaterial color={colors.woodDark} roughness={0.76} />
      </mesh>
      {[-0.24, 0, 0.24].map((x) => (
        <group key={x} position={[x, 0.44, 0]} rotation-z={0.12}>
          <mesh castShadow>
            <cylinderGeometry args={[0.015, 0.02, 0.82, 8]} />
            <meshStandardMaterial color={colors.woodLight} roughness={0.66} />
          </mesh>
          <mesh castShadow position={[0, 0.42, 0]}>
            <coneGeometry args={[0.06, 0.16, 12]} />
            <meshStandardMaterial color={colors.metalLight} roughness={0.32} metalness={0.64} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

function ScrollRack({ colors, position }: { colors: ThemeColors; position: [number, number, number] }) {
  return (
    <group position={position} rotation-x={Math.PI / 2}>
      <mesh castShadow>
        <cylinderGeometry args={[0.055, 0.055, 0.34, 16]} />
        <meshStandardMaterial color={colors.parchment} roughness={0.7} metalness={0.02} />
      </mesh>
      <mesh castShadow position={[0, 0.19, 0]}>
        <cylinderGeometry args={[0.025, 0.025, 0.04, 10]} />
        <meshStandardMaterial color={colors.woodDark} roughness={0.7} />
      </mesh>
    </group>
  );
}

function ParchmentPanel({ colors, position }: { colors: ThemeColors; position: [number, number, number] }) {
  return (
    <mesh castShadow position={position} rotation-x={-0.08}>
      <boxGeometry args={[0.48, 0.34, 0.035]} />
      <meshStandardMaterial color={colors.parchment} emissive={colors.glyph} emissiveIntensity={0.08} roughness={0.76} />
    </mesh>
  );
}

function SkillPlaque({ colors, position }: { colors: ThemeColors; position: [number, number, number] }) {
  return (
    <mesh castShadow position={position}>
      <boxGeometry args={[0.24, 0.14, 0.035]} />
      <meshStandardMaterial color={colors.glyph} emissive={colors.selectionGlow} emissiveIntensity={0.3} roughness={0.4} metalness={0.18} />
    </mesh>
  );
}

function DiffRibbon({ colors, position }: { colors: ThemeColors; position: [number, number, number] }) {
  return (
    <mesh castShadow position={position} rotation-z={0.22}>
      <boxGeometry args={[0.12, 0.58, 0.03]} />
      <meshStandardMaterial color={colors.selected} emissive={colors.selectionGlow} emissiveIntensity={0.16} roughness={0.62} />
    </mesh>
  );
}

function SmokePlume({ colors, position }: { colors: ThemeColors; position: [number, number, number] }) {
  return (
    <group position={position}>
      {[0, 1, 2].map((index) => (
        <mesh key={index} position={[index * 0.08, index * 0.22, index * -0.03]}>
          <sphereGeometry args={[0.15 + index * 0.04, 18, 12]} />
          <meshStandardMaterial color={colors.outline} transparent opacity={0.24 - index * 0.045} roughness={0.9} />
        </mesh>
      ))}
    </group>
  );
}

function CrateStack({ colors, position }: { colors: ThemeColors; position: [number, number, number] }) {
  return (
    <group position={position}>
      {[
        [-0.16, 0, 0],
        [0.16, 0, 0],
        [0, 0.26, -0.04],
      ].map(([x, y, z], index) => (
        <mesh key={index} castShadow receiveShadow position={[x, y, z]}>
          <boxGeometry args={[0.3, 0.28, 0.3, 2, 2, 2]} />
          <PbrMaterial set="wood" tint={colors.woodLight} repeat={[0.34, 0.34]} roughness={0.82} metalness={0.02} />
        </mesh>
      ))}
    </group>
  );
}

function LogPile({ colors, position, rotation = 0 }: { colors: ThemeColors; position: [number, number, number]; rotation?: number }) {
  return (
    <group position={position} rotation-y={rotation}>
      {[-0.14, 0.14, 0].map((x, index) => (
        <mesh key={index} castShadow position={[x, index === 2 ? 0.14 : 0, 0]} rotation-z={Math.PI / 2}>
          <cylinderGeometry args={[0.08, 0.08, 0.62, 20]} />
          <PbrMaterial set="wood" tint={colors.woodLight} repeat={[0.5, 0.18]} roughness={0.86} metalness={0.01} />
        </mesh>
      ))}
    </group>
  );
}

function ChopBeacon({ colors }: { colors: ThemeColors }) {
  const ref = useRef<Group>(null);
  useFrame(({ clock }) => {
    if (ref.current) {
      ref.current.rotation.y = clock.elapsedTime * 1.7;
    }
  });

  return (
    <group ref={ref} position={[0.2, 0.2, -0.12]}>
      {[0, 1, 2, 3].map((index) => (
        <mesh key={index} position={[Math.cos(index * Math.PI * 0.5) * 0.42, 0.32, Math.sin(index * Math.PI * 0.5) * 0.42]}>
          <sphereGeometry args={[0.05, 12, 8]} />
          <meshStandardMaterial color={colors.warning} emissive={colors.warning} emissiveIntensity={0.62} roughness={0.34} />
        </mesh>
      ))}
      <pointLight color={colors.warning} intensity={0.42} distance={2.2} />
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

interface StructureProps {
  colors: ThemeColors;
  accent: string;
}

const COMMAND_PATHS = [
  { id: "hall-barracks", x: -2.1, z: 0.55, width: 4.2, length: 0.28, rotation: -0.12, repeatX: 2.4, repeatZ: 0.35 },
  { id: "hall-skills", x: 1.95, z: 0.75, width: 4.0, length: 0.26, rotation: 0.18, repeatX: 2.2, repeatZ: 0.35 },
  { id: "hall-review", x: -0.62, z: -1.8, width: 3.8, length: 0.26, rotation: Math.PI / 2.55, repeatX: 2.1, repeatZ: 0.35 },
  { id: "forge-review", x: 0.2, z: -3.5, width: 3.1, length: 0.24, rotation: 0.02, repeatX: 1.7, repeatZ: 0.32 },
  { id: "barracks-rally", x: -3.5, z: 2.1, width: 1.8, length: 0.22, rotation: Math.PI / 2.7, repeatX: 1.2, repeatZ: 0.3 },
  { id: "project-road", x: -2.1, z: 3.4, width: 4.2, length: 0.24, rotation: 0.08, repeatX: 2.1, repeatZ: 0.3 },
];

const CORNER_TOWERS = [
  { id: "nw", x: -0.82, z: -0.66 },
  { id: "ne", x: 0.82, z: -0.66 },
  { id: "sw", x: -0.82, z: 0.66 },
  { id: "se", x: 0.82, z: 0.66 },
];

const TREE_POSITIONS = [
  { x: -0.72, z: -0.48, scale: 0.95 },
  { x: -0.22, z: -0.78, scale: 1.12 },
  { x: 0.42, z: -0.72, scale: 0.88 },
  { x: -0.94, z: 0.34, scale: 0.84 },
  { x: 0.04, z: 0.58, scale: 1.02 },
  { x: 0.78, z: 0.3, scale: 0.92 },
];

const GLYPH_POSITIONS = [
  { x: 0.78, y: 0.06, z: 0 },
  { x: -0.78, y: -0.02, z: 0 },
  { x: 0, y: 0.12, z: 0.78 },
  { x: 0, y: -0.05, z: -0.78 },
];
