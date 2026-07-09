#pragma once

#include <array>
#include <chrono>
#include <optional>
#include <string>
#include <vector>

namespace agentcraft {

struct Vec2 {
  float x = 0.0f;
  float y = 0.0f;
};

struct Vec3 {
  float x = 0.0f;
  float y = 0.0f;
  float z = 0.0f;
};

struct Color {
  float r = 1.0f;
  float g = 1.0f;
  float b = 1.0f;
  float a = 1.0f;
};

enum class AgentRuntime {
  Codex,
  Claude,
};

enum class AgentRole {
  Scout,
  Builder,
  Reviewer,
  Scribe,
  Tester,
};

enum class MissionStatus {
  Idle,
  Preparing,
  Running,
  Blocked,
  Review,
  Completed,
  Failed,
  Stopped,
};

enum class PlanetType {
  CommandCore,
  ProjectWorld,
  RuntimeGate,
  SkillsPlanet,
  RulesArchive,
  WorkPlanet,
  ReviewPlanet,
  DockerFoundry,
  QuestObservatory,
  BlockerRelay,
};

enum class PlanetStatus {
  Idle,
  Ready,
  Active,
  Warning,
  Blocked,
};

enum class ProbeRouteState {
  Orbiting,
  InTransit,
};

struct PlanetCommand {
  std::string id;
  std::string label;
  std::string description;
  bool enabled = true;
};

struct PlanetNode {
  std::string id;
  PlanetType type = PlanetType::CommandCore;
  std::string name;
  Vec3 position;
  float radius = 1.0f;
  PlanetStatus status = PlanetStatus::Idle;
  std::vector<std::string> activeMissionIds;
  std::vector<PlanetCommand> commands;
  Color albedo;
  Color glow;
};

struct Hyperlane {
  std::string id;
  std::string fromPlanetId;
  std::string toPlanetId;
  PlanetStatus status = PlanetStatus::Idle;
  float trafficLevel = 0.0f;
};

struct ProbeOrder {
  std::string targetPlanetId;
  std::string label;
};

struct OrbitalProbe {
  std::string id;
  AgentRuntime runtime = AgentRuntime::Codex;
  AgentRole role = AgentRole::Builder;
  std::string missionId;
  MissionStatus status = MissionStatus::Idle;
  std::string currentPlanetId;
  std::string targetPlanetId;
  std::vector<std::string> invokedSkills;
  ProbeRouteState routeState = ProbeRouteState::Orbiting;
  Vec3 position;
  Vec3 routeStart;
  Vec3 routeEnd;
  float routeProgress = 0.0f;
  std::string activitySummary;
};

struct GalaxySelection {
  std::string entityId;
  bool isPlanet = false;
  bool isProbe = false;
};

struct AgentTelemetryEvent {
  std::string event;
  std::string missionId;
  std::string agentId;
  std::string skill;
  std::vector<std::string> skills;
  std::string file;
  std::string ruleFile;
  std::string message;
};

struct GalaxyScene {
  std::vector<PlanetNode> planets;
  std::vector<Hyperlane> hyperlanes;
  std::vector<OrbitalProbe> probes;
  std::optional<GalaxySelection> selection;
};

const char* toString(PlanetType type);
const char* toString(PlanetStatus status);
const char* toString(AgentRuntime runtime);
const char* toString(MissionStatus status);

}  // namespace agentcraft
