#include "runtime/RuntimeAdapter.h"

#include "galaxy/Telemetry.h"

#include <sstream>

namespace agentcraft {
namespace {

std::string runtimeLabel(AgentRuntime runtime) {
  return runtime == AgentRuntime::Codex ? "Codex" : "Claude";
}

std::string buildMissionPrompt(const MissionSession& session) {
  std::ostringstream prompt;
  prompt << telemetryInstructionBlock(session.missionId, session.agentId)
         << "\n\n"
         << "Mission request:\n"
         << session.prompt
         << "\n\n"
         << "For this native AgentCraft milestone, emit telemetry as you progress. "
         << "If you inspect files, emit file.touched only for files actually read or changed. "
         << "Finish with review.ready or mission.finished.";
  return prompt.str();
}

}  // namespace

CliRuntimeAdapter::CliRuntimeAdapter(AgentRuntime runtime) : runtime_(runtime) {}

RuntimeDetection CliRuntimeAdapter::detect() const {
  RuntimeDetection detection;
  detection.runtime = runtime_;
  const auto executable = ProcessRunner::findExecutable(commandName());
  detection.available = executable.has_value();
  if (executable) {
    detection.executablePath = *executable;
    detection.detail = runtimeLabel(runtime_) + " detected at " + narrow(*executable);
  } else {
    detection.detail = runtimeLabel(runtime_) + " executable not found on PATH.";
  }
  return detection;
}

RuntimeSpawnResult CliRuntimeAdapter::spawn(const MissionSession& session) {
  RuntimeSpawnResult result;
  const RuntimeDetection detection = detect();
  if (!detection.available) {
    result.message = detection.detail;
    return result;
  }

  MissionSession normalized = session;
  normalized.runtime = runtime_;
  if (normalized.agentId.empty()) {
    normalized.agentId = std::string("probe-") + toString(runtime_) + "-" + normalized.missionId;
  }

  ProcessStartInfo startInfo;
  startInfo.executablePath = detection.executablePath;
  startInfo.workingDirectory = normalized.workspacePath;
  startInfo.arguments = argumentsFor(normalized);

  std::wstring error;
  auto process = ProcessRunner::spawn(startInfo, &error);
  if (!process) {
    result.message = "Failed to start " + runtimeLabel(runtime_) + ": " + narrow(error);
    return result;
  }

  result.started = true;
  result.processId = process->processId();
  result.message = runtimeLabel(runtime_) + " mission started as process " + std::to_string(result.processId) + ".";

  RunningMission running;
  running.session = normalized;
  running.process = std::move(*process);
  running_[normalized.missionId] = std::move(running);
  return result;
}

bool CliRuntimeAdapter::sendPrompt(const std::string&, const std::string&) {
  return false;
}

void CliRuntimeAdapter::stop(const std::string& missionId) {
  auto it = running_.find(missionId);
  if (it == running_.end()) {
    return;
  }
  it->second.process.stop();
  running_.erase(it);
}

std::vector<AgentTelemetryEvent> CliRuntimeAdapter::pollEvents() {
  std::vector<AgentTelemetryEvent> events;
  for (auto it = running_.begin(); it != running_.end();) {
    RunningMission& running = it->second;
    const ProcessOutput output = running.process.pollOutput();
    const std::string combined = output.stdoutText + "\n" + output.stderrText;
    TelemetryParseResult parsed = parseTelemetryLines(combined);
    for (auto& event : parsed.events) {
      if (event.missionId.empty()) {
        event.missionId = running.session.missionId;
      }
      if (event.agentId.empty()) {
        event.agentId = running.session.agentId;
      }
      events.push_back(std::move(event));
    }

    if (!running.process.isRunning()) {
      const ProcessOutput tail = running.process.pollOutput();
      const std::string tailCombined = tail.stdoutText + "\n" + tail.stderrText;
      TelemetryParseResult tailParsed = parseTelemetryLines(tailCombined);
      for (auto& event : tailParsed.events) {
        if (event.missionId.empty()) {
          event.missionId = running.session.missionId;
        }
        if (event.agentId.empty()) {
          event.agentId = running.session.agentId;
        }
        events.push_back(std::move(event));
      }
      it = running_.erase(it);
      continue;
    }

    ++it;
  }
  return events;
}

AgentRuntime CliRuntimeAdapter::runtime() const {
  return runtime_;
}

std::wstring CliRuntimeAdapter::commandName() const {
  return runtime_ == AgentRuntime::Codex ? L"codex" : L"claude";
}

std::vector<std::wstring> CliRuntimeAdapter::argumentsFor(const MissionSession& session) const {
  const std::wstring prompt = widen(buildMissionPrompt(session));
  if (runtime_ == AgentRuntime::Codex) {
    return {
        L"exec",
        L"--cd",
        session.workspacePath,
        L"--sandbox",
        L"workspace-write",
        L"--ask-for-approval",
        L"never",
        prompt,
    };
  }

  return {
      L"--print",
      L"--output-format",
      L"stream-json",
      L"--permission-mode",
      L"acceptEdits",
      L"--add-dir",
      session.workspacePath,
      prompt,
  };
}

RuntimeDetection detectDocker() {
  RuntimeDetection detection;
  detection.runtime = AgentRuntime::Codex;
  const auto executable = ProcessRunner::findExecutable(L"docker");
  detection.available = executable.has_value();
  if (executable) {
    detection.executablePath = *executable;
    detection.detail = "Docker detected at " + narrow(*executable);
  } else {
    detection.detail = "Docker executable not found on PATH; missions will run native when started.";
  }
  return detection;
}

}  // namespace agentcraft
