#include "galaxy/GalaxyScene.h"

#include "galaxy/GalaxyDesignTokens.h"
#include "galaxy/Telemetry.h"

#include <algorithm>
#include <array>
#include <cmath>

namespace agentcraft {
namespace {

PlanetNode planet(
    std::string id,
    PlanetType type,
    std::string name,
    Vec3 position,
    float radius,
    Color albedo,
    Color glow,
    std::vector<PlanetCommand> commands) {
  return PlanetNode{
      std::move(id),
      type,
      std::move(name),
      position,
      radius,
      PlanetStatus::Ready,
      {},
      std::move(commands),
      albedo,
      glow,
  };
}

PlanetCommand command(std::string id, std::string label, std::string description, bool enabled = true) {
  return PlanetCommand{std::move(id), std::move(label), std::move(description), enabled};
}

Vec3 orbitalOffset(float phase, float radius) {
  return Vec3{std::cos(phase) * radius, 0.35f + std::sin(phase * 0.7f) * 0.15f, std::sin(phase) * radius};
}

}  // namespace

GalaxySceneModel::GalaxySceneModel() {
  createDefaultGalaxy();
}

GalaxyScene& GalaxySceneModel::scene() {
  return scene_;
}

const GalaxyScene& GalaxySceneModel::scene() const {
  return scene_;
}

void GalaxySceneModel::update(float deltaSeconds) {
  for (auto& probe : scene_.probes) {
    if (probe.routeState == ProbeRouteState::InTransit) {
      probe.routeProgress = std::min(1.0f, probe.routeProgress + deltaSeconds * 0.42f);
      const float t = probe.routeProgress;
      const float ease = t * t * (3.0f - 2.0f * t);
      Vec3 p = lerp(probe.routeStart, probe.routeEnd, ease);
      p.y += std::sin(t * 3.14159265f) * 1.4f;
      probe.position = p;
      if (probe.routeProgress >= 1.0f) {
        probe.currentPlanetId = probe.targetPlanetId;
        probe.routeState = ProbeRouteState::Orbiting;
      }
      continue;
    }

    const PlanetNode* planet = findPlanet(probe.currentPlanetId);
    if (!planet) {
      continue;
    }
    const float phase = static_cast<float>(probe.id.length()) * 0.37f + deltaSeconds;
    const Vec3 offset = orbitalOffset(phase, planet->radius + 0.92f);
    probe.position = Vec3{planet->position.x + offset.x, planet->position.y + offset.y, planet->position.z + offset.z};
  }
}

void GalaxySceneModel::applyTelemetry(const AgentTelemetryEvent& event) {
  const std::string agentId = event.agentId.empty() ? "probe-native-runtime" : event.agentId;
  const std::string missionId = event.missionId.empty() ? "mission-native" : event.missionId;
  ensureProbe(agentId, AgentRuntime::Codex, AgentRole::Builder, missionId);
  OrbitalProbe* probe = findProbe(agentId);
  if (!probe) {
    return;
  }

  const std::string targetPlanetId = telemetryEventToPlanetId(event);
  std::string label = event.message.empty() ? event.event : event.message;
  if (!event.skill.empty()) {
    label = "Invoking " + event.skill;
    if (std::find(probe->invokedSkills.begin(), probe->invokedSkills.end(), event.skill) == probe->invokedSkills.end()) {
      probe->invokedSkills.push_back(event.skill);
    }
  }
  for (const auto& skill : event.skills) {
    if (std::find(probe->invokedSkills.begin(), probe->invokedSkills.end(), skill) == probe->invokedSkills.end()) {
      probe->invokedSkills.push_back(skill);
    }
  }
  if (!event.file.empty()) {
    label = "Touching " + event.file;
  }
  if (!event.ruleFile.empty()) {
    label = "Reading " + event.ruleFile;
  }

  routeProbe(*probe, targetPlanetId, label);
  if (PlanetNode* planet = findPlanet(targetPlanetId)) {
    planet->status = event.event == "blocker.raised" ? PlanetStatus::Blocked : PlanetStatus::Active;
    if (std::find(planet->activeMissionIds.begin(), planet->activeMissionIds.end(), missionId) == planet->activeMissionIds.end()) {
      planet->activeMissionIds.push_back(missionId);
    }
  }
}

void GalaxySceneModel::selectPlanet(const std::string& planetId) {
  scene_.selection = GalaxySelection{planetId, true, false};
}

void GalaxySceneModel::focusPlanet(const std::string& planetId) {
  selectPlanet(planetId);
}

void GalaxySceneModel::ensureProbe(
    const std::string& agentId,
    AgentRuntime runtime,
    AgentRole role,
    const std::string& missionId) {
  if (findProbe(agentId)) {
    return;
  }
  const PlanetNode* gate = findPlanet("planet-runtime-gate");
  OrbitalProbe probe;
  probe.id = agentId;
  probe.runtime = runtime;
  probe.role = role;
  probe.missionId = missionId;
  probe.status = MissionStatus::Running;
  probe.currentPlanetId = gate ? gate->id : "planet-command-core";
  probe.targetPlanetId = probe.currentPlanetId;
  probe.position = gate ? gate->position : Vec3{};
  probe.activitySummary = "Awaiting telemetry";
  scene_.probes.push_back(std::move(probe));
}

PlanetNode* GalaxySceneModel::findPlanet(const std::string& planetId) {
  auto it = std::find_if(scene_.planets.begin(), scene_.planets.end(), [&](const PlanetNode& planet) {
    return planet.id == planetId;
  });
  return it == scene_.planets.end() ? nullptr : &(*it);
}

const PlanetNode* GalaxySceneModel::findPlanet(const std::string& planetId) const {
  auto it = std::find_if(scene_.planets.begin(), scene_.planets.end(), [&](const PlanetNode& planet) {
    return planet.id == planetId;
  });
  return it == scene_.planets.end() ? nullptr : &(*it);
}

OrbitalProbe* GalaxySceneModel::findProbe(const std::string& agentId) {
  auto it = std::find_if(scene_.probes.begin(), scene_.probes.end(), [&](const OrbitalProbe& probe) {
    return probe.id == agentId;
  });
  return it == scene_.probes.end() ? nullptr : &(*it);
}

const PlanetNode* GalaxySceneModel::selectedPlanet() const {
  if (!scene_.selection || !scene_.selection->isPlanet) {
    return nullptr;
  }
  return findPlanet(scene_.selection->entityId);
}

void GalaxySceneModel::createDefaultGalaxy() {
  scene_.planets = {
      planet("planet-command-core", PlanetType::CommandCore, "Command Core", {0.0f, 0.0f, 0.0f}, 1.35f, tokens::kPlanetCommandCoreAlbedo, tokens::kPlanetCommandCoreGlow,
             {command("open-workspace", "Open", "Open or register a project workspace"), command("new-project", "New", "Create a new project")}),
      planet("planet-project", PlanetType::ProjectWorld, "Project World", {-5.8f, -0.2f, 1.2f}, 1.05f, tokens::kPlanetProjectAlbedo, tokens::kPlanetProjectGlow,
             {command("inspect-project", "Inspect", "Inspect selected workspace and files")}),
      planet("planet-runtime-gate", PlanetType::RuntimeGate, "Runtime Gate", {-3.0f, 0.4f, -4.2f}, 0.82f, tokens::kPlanetRuntimeAlbedo, tokens::kPlanetRuntimeGlow,
             {command("spawn-codex", "Codex", "Spawn a Codex orbital probe"), command("spawn-claude", "Claude", "Spawn a Claude orbital probe")}),
      planet("planet-skills", PlanetType::SkillsPlanet, "Skills Planet", {3.8f, 0.2f, -3.5f}, 0.94f, tokens::kPlanetSkillsAlbedo, tokens::kPlanetSkillsGlow,
             {command("inspect-skills", "Skills", "Inspect invoked skills")}),
      planet("planet-rules-archive", PlanetType::RulesArchive, "Rules Archive", {5.6f, -0.3f, 0.6f}, 0.88f, tokens::kPlanetRulesAlbedo, tokens::kPlanetRulesGlow,
             {command("inspect-rules", "Rules", "Inspect AGENTS.md and project rules")}),
      planet("planet-work", PlanetType::WorkPlanet, "Work Planet", {2.4f, -0.2f, 4.3f}, 1.18f, tokens::kPlanetWorkAlbedo, tokens::kPlanetWorkGlow,
             {command("inspect-work", "Work", "Inspect touched files and active work")}),
      planet("planet-review", PlanetType::ReviewPlanet, "Review Planet", {-1.7f, 0.1f, 5.5f}, 0.96f, tokens::kPlanetReviewAlbedo, tokens::kPlanetReviewGlow,
             {command("review-bundle", "Review", "Open review bundle and diff readiness")}),
      planet("planet-docker-foundry", PlanetType::DockerFoundry, "Docker Foundry", {5.2f, 0.6f, 3.7f}, 0.78f, tokens::kPlanetDockerAlbedo, tokens::kPlanetDockerGlow,
             {command("inspect-docker", "Docker", "Inspect Docker sandbox readiness")}),
      planet("planet-quest-observatory", PlanetType::QuestObservatory, "Quest Observatory", {-6.3f, 0.3f, -2.9f}, 0.72f, tokens::kPlanetQuestAlbedo, tokens::kPlanetQuestGlow,
             {command("scan-quests", "Scan", "Generate maintenance quests")}),
      planet("planet-blocker-relay", PlanetType::BlockerRelay, "Blocker Relay", {-4.6f, 0.1f, 4.5f}, 0.74f, tokens::kPlanetBlockerAlbedo, tokens::kPlanetBlockerGlow,
             {command("answer-blocker", "Answer", "Answer an agent blocker")}),
  };

  scene_.selection = GalaxySelection{"planet-command-core", true, false};
  createHyperlanes();

  ensureProbe("probe-preview-codex", AgentRuntime::Codex, AgentRole::Builder, "mission-preview");
}

void GalaxySceneModel::createHyperlanes() {
  scene_.hyperlanes.clear();
  const std::array<const char*, 8> spokes = {
      "planet-project",
      "planet-runtime-gate",
      "planet-skills",
      "planet-rules-archive",
      "planet-work",
      "planet-review",
      "planet-quest-observatory",
      "planet-blocker-relay",
  };
  for (const char* target : spokes) {
    scene_.hyperlanes.push_back(Hyperlane{
        std::string("lane-command-") + target,
        "planet-command-core",
        target,
        PlanetStatus::Ready,
        0.0f,
    });
  }
  scene_.hyperlanes.push_back({"lane-work-review", "planet-work", "planet-review", PlanetStatus::Ready, 0.0f});
  scene_.hyperlanes.push_back({"lane-project-work", "planet-project", "planet-work", PlanetStatus::Ready, 0.0f});
  scene_.hyperlanes.push_back({"lane-docker-runtime", "planet-docker-foundry", "planet-runtime-gate", PlanetStatus::Ready, 0.0f});
}

void GalaxySceneModel::routeProbe(OrbitalProbe& probe, const std::string& targetPlanetId, const std::string& label) {
  const PlanetNode* target = findPlanet(targetPlanetId);
  if (!target) {
    return;
  }

  probe.targetPlanetId = targetPlanetId;
  probe.routeState = ProbeRouteState::InTransit;
  probe.routeProgress = 0.0f;
  probe.routeStart = probe.position;
  probe.routeEnd = target->position;
  probe.activitySummary = label;

  for (auto& lane : scene_.hyperlanes) {
    if ((lane.fromPlanetId == probe.currentPlanetId && lane.toPlanetId == targetPlanetId) ||
        (lane.toPlanetId == probe.currentPlanetId && lane.fromPlanetId == targetPlanetId)) {
      lane.status = PlanetStatus::Active;
      lane.trafficLevel = 1.0f;
    }
  }
}

Vec3 lerp(const Vec3& a, const Vec3& b, float t) {
  return Vec3{
      a.x + (b.x - a.x) * t,
      a.y + (b.y - a.y) * t,
      a.z + (b.z - a.z) * t,
  };
}

float distanceSquared(const Vec3& a, const Vec3& b) {
  const float dx = a.x - b.x;
  const float dy = a.y - b.y;
  const float dz = a.z - b.z;
  return dx * dx + dy * dy + dz * dz;
}

const char* toString(PlanetType type) {
  switch (type) {
    case PlanetType::CommandCore:
      return "Command Core";
    case PlanetType::ProjectWorld:
      return "Project World";
    case PlanetType::RuntimeGate:
      return "Runtime Gate";
    case PlanetType::SkillsPlanet:
      return "Skills Planet";
    case PlanetType::RulesArchive:
      return "Rules Archive";
    case PlanetType::WorkPlanet:
      return "Work Planet";
    case PlanetType::ReviewPlanet:
      return "Review Planet";
    case PlanetType::DockerFoundry:
      return "Docker Foundry";
    case PlanetType::QuestObservatory:
      return "Quest Observatory";
    case PlanetType::BlockerRelay:
      return "Blocker Relay";
  }
  return "Unknown";
}

const char* toString(PlanetStatus status) {
  switch (status) {
    case PlanetStatus::Idle:
      return "idle";
    case PlanetStatus::Ready:
      return "ready";
    case PlanetStatus::Active:
      return "active";
    case PlanetStatus::Warning:
      return "warning";
    case PlanetStatus::Blocked:
      return "blocked";
  }
  return "unknown";
}

const char* toString(AgentRuntime runtime) {
  return runtime == AgentRuntime::Codex ? "codex" : "claude";
}

const char* toString(MissionStatus status) {
  switch (status) {
    case MissionStatus::Idle:
      return "idle";
    case MissionStatus::Preparing:
      return "preparing";
    case MissionStatus::Running:
      return "running";
    case MissionStatus::Blocked:
      return "blocked";
    case MissionStatus::Review:
      return "review";
    case MissionStatus::Completed:
      return "completed";
    case MissionStatus::Failed:
      return "failed";
    case MissionStatus::Stopped:
      return "stopped";
  }
  return "unknown";
}

}  // namespace agentcraft
