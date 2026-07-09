#pragma once

#include "galaxy/GalaxyTypes.h"

#include <optional>
#include <string>

namespace agentcraft {

class GalaxySceneModel {
 public:
  GalaxySceneModel();

  GalaxyScene& scene();
  const GalaxyScene& scene() const;

  void update(float deltaSeconds);
  void applyTelemetry(const AgentTelemetryEvent& event);
  void selectPlanet(const std::string& planetId);
  void focusPlanet(const std::string& planetId);
  void ensureProbe(const std::string& agentId, AgentRuntime runtime, AgentRole role, const std::string& missionId);

  PlanetNode* findPlanet(const std::string& planetId);
  const PlanetNode* findPlanet(const std::string& planetId) const;
  OrbitalProbe* findProbe(const std::string& agentId);
  const PlanetNode* selectedPlanet() const;

 private:
  GalaxyScene scene_;

  void createDefaultGalaxy();
  void createHyperlanes();
  void routeProbe(OrbitalProbe& probe, const std::string& targetPlanetId, const std::string& label);
};

Vec3 lerp(const Vec3& a, const Vec3& b, float t);
float distanceSquared(const Vec3& a, const Vec3& b);

}  // namespace agentcraft
