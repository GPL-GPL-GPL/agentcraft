#pragma once

#include "galaxy/GalaxyTypes.h"

#include <string>
#include <vector>

namespace agentcraft {

struct TelemetryParseResult {
  std::vector<AgentTelemetryEvent> events;
  std::vector<std::string> errors;
};

TelemetryParseResult parseTelemetryLines(const std::string& text);
std::string telemetryInstructionBlock(const std::string& missionId, const std::string& agentId);
std::string telemetryEventToPlanetId(const AgentTelemetryEvent& event);

}  // namespace agentcraft
