#include "galaxy/Telemetry.h"

#include <algorithm>
#include <array>
#include <sstream>

namespace agentcraft {
namespace {

constexpr const char* kPrefix = "AGENTCRAFT_EVENT";

bool knownEvent(const std::string& event) {
  static const std::array<const char*, 10> events = {
      "mission.started",
      "rules.read",
      "skill.invoked",
      "project.entered",
      "phase.planning",
      "phase.working",
      "file.touched",
      "blocker.raised",
      "review.ready",
      "mission.finished",
  };
  return std::any_of(events.begin(), events.end(), [&](const char* candidate) {
    return event == candidate;
  });
}

std::string trim(std::string value) {
  const auto first = value.find_first_not_of(" \t\r\n:");
  if (first == std::string::npos) {
    return {};
  }
  const auto last = value.find_last_not_of(" \t\r\n");
  return value.substr(first, last - first + 1);
}

std::string jsonStringValue(const std::string& json, const std::string& key) {
  const std::string needle = "\"" + key + "\"";
  auto keyPos = json.find(needle);
  if (keyPos == std::string::npos) {
    return {};
  }
  auto colon = json.find(':', keyPos + needle.size());
  if (colon == std::string::npos) {
    return {};
  }
  auto open = json.find('"', colon + 1);
  if (open == std::string::npos) {
    return {};
  }
  std::string out;
  bool escaped = false;
  for (size_t i = open + 1; i < json.size(); ++i) {
    const char ch = json[i];
    if (escaped) {
      out.push_back(ch);
      escaped = false;
      continue;
    }
    if (ch == '\\') {
      escaped = true;
      continue;
    }
    if (ch == '"') {
      return out;
    }
    out.push_back(ch);
  }
  return {};
}

std::vector<std::string> jsonStringArrayValue(const std::string& json, const std::string& key) {
  std::vector<std::string> values;
  const std::string needle = "\"" + key + "\"";
  auto keyPos = json.find(needle);
  if (keyPos == std::string::npos) {
    return values;
  }
  auto colon = json.find(':', keyPos + needle.size());
  auto open = json.find('[', colon);
  auto close = json.find(']', open);
  if (colon == std::string::npos || open == std::string::npos || close == std::string::npos) {
    return values;
  }
  std::string inner = json.substr(open + 1, close - open - 1);
  size_t cursor = 0;
  while (cursor < inner.size()) {
    auto quote = inner.find('"', cursor);
    if (quote == std::string::npos) {
      break;
    }
    auto end = inner.find('"', quote + 1);
    if (end == std::string::npos) {
      break;
    }
    values.push_back(inner.substr(quote + 1, end - quote - 1));
    cursor = end + 1;
  }
  return values;
}

}  // namespace

TelemetryParseResult parseTelemetryLines(const std::string& text) {
  TelemetryParseResult result;
  std::istringstream stream(text);
  std::string line;

  while (std::getline(stream, line)) {
    const auto prefix = line.find(kPrefix);
    if (prefix == std::string::npos) {
      continue;
    }

    const std::string payload = trim(line.substr(prefix + std::char_traits<char>::length(kPrefix)));
    if (payload.empty()) {
      result.errors.push_back("Telemetry marker found without JSON payload.");
      continue;
    }
    if (payload.front() != '{' || payload.back() != '}') {
      result.errors.push_back("Telemetry payload is not a JSON object.");
      continue;
    }

    AgentTelemetryEvent event;
    event.event = jsonStringValue(payload, "event");
    if (!knownEvent(event.event)) {
      result.errors.push_back("Unknown telemetry event: " + event.event);
      continue;
    }

    event.missionId = jsonStringValue(payload, "missionId");
    event.agentId = jsonStringValue(payload, "agentId");
    event.skill = jsonStringValue(payload, "skill");
    event.skills = jsonStringArrayValue(payload, "skills");
    event.file = jsonStringValue(payload, "file");
    event.ruleFile = jsonStringValue(payload, "ruleFile");
    event.message = jsonStringValue(payload, "message");
    result.events.push_back(std::move(event));
  }

  return result;
}

std::string telemetryInstructionBlock(const std::string& missionId, const std::string& agentId) {
  std::ostringstream out;
  out << "AgentCraft telemetry protocol:\n"
      << "Emit machine-readable progress as a single-line JSON event prefixed by AGENTCRAFT_EVENT.\n"
      << "Do not wrap telemetry in Markdown fences.\n"
      << "Always include missionId \"" << missionId << "\" and agentId \"" << agentId << "\" when possible.\n"
      << "Allowed event names: mission.started, rules.read, skill.invoked, project.entered, phase.planning, phase.working, file.touched, blocker.raised, review.ready, mission.finished.\n"
      << "Example: AGENTCRAFT_EVENT {\"event\":\"mission.started\",\"missionId\":\"" << missionId << "\",\"agentId\":\"" << agentId << "\",\"message\":\"Starting\"}";
  return out.str();
}

std::string telemetryEventToPlanetId(const AgentTelemetryEvent& event) {
  if (event.event == "mission.started") {
    return "planet-runtime-gate";
  }
  if (event.event == "rules.read") {
    return "planet-rules-archive";
  }
  if (event.event == "skill.invoked") {
    return "planet-skills";
  }
  if (event.event == "project.entered") {
    return "planet-project";
  }
  if (event.event == "phase.planning") {
    return "planet-command-core";
  }
  if (event.event == "phase.working" || event.event == "file.touched") {
    return "planet-work";
  }
  if (event.event == "blocker.raised") {
    return "planet-blocker-relay";
  }
  if (event.event == "review.ready" || event.event == "mission.finished") {
    return "planet-review";
  }
  return "planet-command-core";
}

}  // namespace agentcraft
