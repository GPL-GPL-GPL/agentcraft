#pragma once

#include "galaxy/GalaxyTypes.h"
#include "platform/ProcessRunner.h"

#include <map>
#include <memory>
#include <string>
#include <vector>

namespace agentcraft {

struct RuntimeDetection {
  AgentRuntime runtime = AgentRuntime::Codex;
  bool available = false;
  std::wstring executablePath;
  std::string detail;
};

struct MissionSession {
  std::string missionId;
  std::string agentId;
  AgentRuntime runtime = AgentRuntime::Codex;
  AgentRole role = AgentRole::Builder;
  std::wstring workspacePath;
  std::string prompt;
  bool preferDocker = false;
};

struct RuntimeSpawnResult {
  bool started = false;
  DWORD processId = 0;
  std::string message;
};

class AgentRuntimeAdapter {
 public:
  virtual ~AgentRuntimeAdapter() = default;
  virtual RuntimeDetection detect() const = 0;
  virtual RuntimeSpawnResult spawn(const MissionSession& session) = 0;
  virtual bool sendPrompt(const std::string& missionId, const std::string& text) = 0;
  virtual void stop(const std::string& missionId) = 0;
  virtual std::vector<AgentTelemetryEvent> pollEvents() = 0;
  virtual AgentRuntime runtime() const = 0;
};

class CliRuntimeAdapter final : public AgentRuntimeAdapter {
 public:
  explicit CliRuntimeAdapter(AgentRuntime runtime);

  RuntimeDetection detect() const override;
  RuntimeSpawnResult spawn(const MissionSession& session) override;
  bool sendPrompt(const std::string& missionId, const std::string& text) override;
  void stop(const std::string& missionId) override;
  std::vector<AgentTelemetryEvent> pollEvents() override;
  AgentRuntime runtime() const override;

 private:
  struct RunningMission {
    MissionSession session;
    ChildProcess process;
    bool exitLogged = false;
  };

  AgentRuntime runtime_;
  std::map<std::string, RunningMission> running_;

  std::wstring commandName() const;
  std::vector<std::wstring> argumentsFor(const MissionSession& session) const;
};

RuntimeDetection detectDocker();

}  // namespace agentcraft
