#pragma once

#include "galaxy/GalaxyScene.h"
#include "render/D3D11GalaxyRenderer.h"
#include "runtime/RuntimeAdapter.h"
#include "store/SQLiteStore.h"

#include <windows.h>

#include <chrono>
#include <memory>
#include <string>
#include <vector>

namespace agentcraft {

class NativeGalaxyApp {
 public:
  int run(HINSTANCE instance, int showCommand);

 private:
  HWND hwnd_ = nullptr;
  HINSTANCE instance_ = nullptr;
  bool running_ = true;
  bool rendererReady_ = false;
  bool rightDragging_ = false;
  bool middleDragging_ = false;
  POINT lastMouse_{};
  CameraState camera_;
  Vec3 cameraTargetFocus_{};
  float cameraTargetYaw_ = 0.92f;
  float cameraTargetPitch_ = -0.70f;
  float cameraTargetDistance_ = 13.8f;
  float cameraIdlePhase_ = 0.0f;
  float cameraInputCooldown_ = 0.0f;
  GalaxySceneModel galaxy_;
  D3D11GalaxyRenderer renderer_;
  SQLiteStore store_;
  CliRuntimeAdapter codex_{AgentRuntime::Codex};
  CliRuntimeAdapter claude_{AgentRuntime::Claude};
  RuntimeDetection codexDetection_;
  RuntimeDetection claudeDetection_;
  RuntimeDetection dockerDetection_;
  std::vector<std::string> logs_;
  std::string statusLine_ = "Left click planets. Right drag orbit. Wheel zoom. Press C for Codex, L for Claude.";
  std::chrono::high_resolution_clock::time_point lastFrame_;
  std::chrono::steady_clock::time_point launchTime_;

  bool createMainWindow(int showCommand);
  void initializeServices();
  void mainLoop();
  void tick(float deltaSeconds);
  void updateCamera(float deltaSeconds);
  void render(float frameMs);
  void pollRuntimes();
  void startMission(AgentRuntime runtime);
  void focusSelected();
  void addLog(std::string line);
  std::wstring currentWorkspacePath() const;
  std::string nextMissionId(AgentRuntime runtime) const;
  GalaxyHudState hudState(float frameMs) const;

  LRESULT handleMessage(HWND hwnd, UINT message, WPARAM wParam, LPARAM lParam);
  static LRESULT CALLBACK windowProc(HWND hwnd, UINT message, WPARAM wParam, LPARAM lParam);
};

}  // namespace agentcraft
