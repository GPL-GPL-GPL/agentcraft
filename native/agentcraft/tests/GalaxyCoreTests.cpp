#include "galaxy/GalaxyScene.h"
#include "galaxy/Telemetry.h"
#include "platform/GitWorktree.h"
#include "platform/ProcessRunner.h"
#include "runtime/RuntimeAdapter.h"
#include "store/SQLiteStore.h"

#include <windows.h>

#include <cstdlib>
#include <filesystem>
#include <fstream>
#include <iostream>
#include <string>

namespace {

int failures = 0;

void expect(bool condition, const std::string& message) {
  if (!condition) {
    ++failures;
    std::cerr << "FAIL: " << message << "\n";
  }
}

std::wstring tempDatabasePath() {
  wchar_t tempPath[MAX_PATH] = {};
  GetTempPathW(MAX_PATH, tempPath);
  wchar_t tempFile[MAX_PATH] = {};
  GetTempFileNameW(tempPath, L"acn", 0, tempFile);
  DeleteFileW(tempFile);
  return tempFile;
}

void testTelemetryParser() {
  const std::string input =
      "noise\n"
      "AGENTCRAFT_EVENT {\"event\":\"mission.started\",\"missionId\":\"m1\",\"agentId\":\"a1\",\"message\":\"start\"}\n"
      "AGENTCRAFT_EVENT nope\n"
      "AGENTCRAFT_EVENT {\"event\":\"skill.invoked\",\"missionId\":\"m1\",\"agentId\":\"a1\",\"skill\":\"imagegen\",\"skills\":[\"one\",\"two\"]}\n";
  const agentcraft::TelemetryParseResult parsed = agentcraft::parseTelemetryLines(input);
  expect(parsed.events.size() == 2, "parser extracts valid events and skips malformed payloads");
  expect(!parsed.errors.empty(), "parser records malformed telemetry errors");
  expect(parsed.events[0].event == "mission.started", "parser reads event name");
  expect(parsed.events[1].skill == "imagegen", "parser reads skill");
  expect(parsed.events[1].skills.size() == 2, "parser reads skill arrays");
}

void testTelemetryRouting() {
  agentcraft::AgentTelemetryEvent event;
  event.event = "rules.read";
  expect(agentcraft::telemetryEventToPlanetId(event) == "planet-rules-archive", "rules route to archive");
  event.event = "file.touched";
  expect(agentcraft::telemetryEventToPlanetId(event) == "planet-work", "file touches route to work planet");
  event.event = "blocker.raised";
  expect(agentcraft::telemetryEventToPlanetId(event) == "planet-blocker-relay", "blockers route to relay");
  event.event = "mission.finished";
  expect(agentcraft::telemetryEventToPlanetId(event) == "planet-review", "finished route to review");
}

void testGalaxySceneRouting() {
  agentcraft::GalaxySceneModel model;
  agentcraft::AgentTelemetryEvent event;
  event.event = "skill.invoked";
  event.missionId = "mission-test";
  event.agentId = "probe-test";
  event.skill = "browser";
  model.applyTelemetry(event);
  agentcraft::OrbitalProbe* probe = model.findProbe("probe-test");
  expect(probe != nullptr, "telemetry creates a probe");
  expect(probe && probe->targetPlanetId == "planet-skills", "skill telemetry targets skills planet");
  expect(probe && !probe->invokedSkills.empty() && probe->invokedSkills[0] == "browser", "probe records invoked skill");
  const agentcraft::PlanetNode* planet = model.findPlanet("planet-skills");
  expect(planet && planet->status == agentcraft::PlanetStatus::Active, "target planet becomes active");
}

void testSQLiteStore() {
  const std::wstring path = tempDatabasePath();
  agentcraft::SQLiteStore store;
  std::string error;
  expect(store.open(path, &error), "sqlite opens temp database: " + error);
  expect(store.initialize(&error), "sqlite migrations initialize: " + error);
  agentcraft::AgentTelemetryEvent event;
  event.event = "mission.started";
  event.missionId = "mission-sqlite";
  event.agentId = "probe-sqlite";
  expect(store.recordTelemetryEvent(event, &error), "sqlite records telemetry: " + error);
  expect(store.eventCount() == 1, "sqlite event count increments");
  store.close();
  DeleteFileW(path.c_str());
}

void testRuntimeDetectionDoesNotThrow() {
  agentcraft::CliRuntimeAdapter codex(agentcraft::AgentRuntime::Codex);
  agentcraft::CliRuntimeAdapter claude(agentcraft::AgentRuntime::Claude);
  const auto codexDetection = codex.detect();
  const auto claudeDetection = claude.detect();
  expect(!codexDetection.detail.empty(), "codex detection returns detail");
  expect(!claudeDetection.detail.empty(), "claude detection returns detail");
}

void testGitWorktreeLifecycleWhenGitIsAvailable() {
  const auto git = agentcraft::ProcessRunner::findExecutable(L"git");
  if (!git) {
    std::cout << "Skipping Git worktree integration test; git is not on PATH.\n";
    return;
  }

  wchar_t tempPath[MAX_PATH] = {};
  GetTempPathW(MAX_PATH, tempPath);
  const std::filesystem::path root = std::filesystem::path(tempPath) / (std::wstring(L"agentcraft-native-git-") + std::to_wstring(GetTickCount64()));
  std::filesystem::create_directories(root);
  {
    std::ofstream readme(root / "README.md");
    readme << "agentcraft native git test\n";
  }

  auto runGit = [&](std::vector<std::wstring> args) {
    agentcraft::ProcessStartInfo info;
    info.executablePath = *git;
    info.arguments = std::move(args);
    info.workingDirectory = root.wstring();
    std::wstring error;
    return agentcraft::ProcessRunner::runAndWait(info, 60000, &error);
  };

  expect(runGit({L"init"}).exitCode == 0, "git init succeeds");
  expect(runGit({L"add", L"README.md"}).exitCode == 0, "git add succeeds");
  expect(runGit({L"-c", L"user.email=agentcraft@example.invalid", L"-c", L"user.name=AgentCraft", L"commit", L"-m", L"init"}).exitCode == 0, "git commit succeeds");

  agentcraft::GitWorktreeManager manager;
  const auto result = manager.createForMission(root.wstring(), "test-mission");
  expect(result.created, "git worktree is created: " + result.message);
  expect(std::filesystem::exists(result.worktreePath), "git worktree path exists");

  if (result.created) {
    runGit({L"worktree", L"remove", L"--force", result.worktreePath});
  }
  std::error_code ignored;
  std::filesystem::remove_all(root, ignored);
}

}  // namespace

int main() {
  testTelemetryParser();
  testTelemetryRouting();
  testGalaxySceneRouting();
  testSQLiteStore();
  testRuntimeDetectionDoesNotThrow();
  testGitWorktreeLifecycleWhenGitIsAvailable();

  if (failures > 0) {
    std::cerr << failures << " native AgentCraft test(s) failed.\n";
    return EXIT_FAILURE;
  }

  std::cout << "AgentCraft native core tests passed.\n";
  return EXIT_SUCCESS;
}
