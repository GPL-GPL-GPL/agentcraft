#include "app/NativeGalaxyApp.h"

#include "galaxy/Telemetry.h"
#include "platform/GitWorktree.h"
#include "platform/ProcessRunner.h"

#include <windowsx.h>

#include <algorithm>
#include <cmath>
#include <iomanip>
#include <sstream>

namespace agentcraft {
namespace {

constexpr int kInitialWidth = 1600;
constexpr int kInitialHeight = 900;

std::string runtimeKey(AgentRuntime runtime) {
  return runtime == AgentRuntime::Codex ? "codex" : "claude";
}

std::string runtimeHotkey(AgentRuntime runtime) {
  return runtime == AgentRuntime::Codex ? "C" : "L";
}

AgentRole defaultRoleFor(AgentRuntime runtime) {
  return runtime == AgentRuntime::Codex ? AgentRole::Builder : AgentRole::Scout;
}

float clamp(float value, float minValue, float maxValue) {
  return std::max(minValue, std::min(value, maxValue));
}

Vec3 lerpVec3(const Vec3& a, const Vec3& b, float t) {
  return Vec3{
      a.x + (b.x - a.x) * t,
      a.y + (b.y - a.y) * t,
      a.z + (b.z - a.z) * t,
  };
}

float smoothFactor(float deltaSeconds, float speed) {
  return 1.0f - std::exp(-deltaSeconds * speed);
}

}  // namespace

int NativeGalaxyApp::run(HINSTANCE instance, int showCommand) {
  instance_ = instance;
  launchTime_ = std::chrono::steady_clock::now();
  if (!createMainWindow(showCommand)) {
    return 1;
  }
  initializeServices();
  mainLoop();
  return 0;
}

bool NativeGalaxyApp::createMainWindow(int showCommand) {
  WNDCLASSW windowClass{};
  windowClass.lpfnWndProc = NativeGalaxyApp::windowProc;
  windowClass.hInstance = instance_;
  windowClass.lpszClassName = L"AgentCraftNativeGalaxyWindow";
  windowClass.hCursor = LoadCursor(nullptr, IDC_ARROW);
  windowClass.hbrBackground = reinterpret_cast<HBRUSH>(GetStockObject(BLACK_BRUSH));

  RegisterClassW(&windowClass);

  RECT rect{0, 0, kInitialWidth, kInitialHeight};
  AdjustWindowRect(&rect, WS_OVERLAPPEDWINDOW, FALSE);
  hwnd_ = CreateWindowExW(
      0,
      windowClass.lpszClassName,
      L"AgentCraft Native Galaxy",
      WS_OVERLAPPEDWINDOW,
      CW_USEDEFAULT,
      CW_USEDEFAULT,
      rect.right - rect.left,
      rect.bottom - rect.top,
      nullptr,
      nullptr,
      instance_,
      this);
  if (!hwnd_) {
    return false;
  }

  ShowWindow(hwnd_, showCommand);
  UpdateWindow(hwnd_);

  std::string renderError;
  rendererReady_ = renderer_.initialize(hwnd_, kInitialWidth, kInitialHeight, &renderError);
  if (!rendererReady_) {
    MessageBoxA(hwnd_, renderError.c_str(), "AgentCraft renderer failed", MB_ICONERROR | MB_OK);
    return false;
  }

  lastFrame_ = std::chrono::high_resolution_clock::now();
  return true;
}

void NativeGalaxyApp::initializeServices() {
  std::string storeError;
  if (!store_.openDefault(&storeError) || !store_.initialize(&storeError)) {
    addLog("SQLite unavailable: " + storeError);
  } else {
    addLog("SQLite store ready.");
  }

  codexDetection_ = codex_.detect();
  claudeDetection_ = claude_.detect();
  dockerDetection_ = detectDocker();
  addLog(codexDetection_.detail);
  addLog(claudeDetection_.detail);
  addLog(dockerDetection_.detail);

  if (!dockerDetection_.available) {
    if (auto* docker = galaxy_.findPlanet("planet-docker-foundry")) {
      docker->status = PlanetStatus::Warning;
    }
  }
}

void NativeGalaxyApp::mainLoop() {
  MSG message{};
  while (running_) {
    while (PeekMessageW(&message, nullptr, 0, 0, PM_REMOVE)) {
      if (message.message == WM_QUIT) {
        running_ = false;
      }
      TranslateMessage(&message);
      DispatchMessageW(&message);
    }

    const auto now = std::chrono::high_resolution_clock::now();
    const float deltaSeconds = std::chrono::duration<float>(now - lastFrame_).count();
    lastFrame_ = now;
    tick(std::min(deltaSeconds, 0.1f));
    render(deltaSeconds * 1000.0f);
    Sleep(1);
  }
}

void NativeGalaxyApp::tick(float deltaSeconds) {
  galaxy_.update(deltaSeconds);
  updateCamera(deltaSeconds);
  pollRuntimes();
}

void NativeGalaxyApp::updateCamera(float deltaSeconds) {
  cameraIdlePhase_ += deltaSeconds;
  cameraInputCooldown_ = std::max(0.0f, cameraInputCooldown_ - deltaSeconds);

  if (rightDragging_ || middleDragging_) {
    cameraTargetYaw_ = camera_.yaw;
    cameraTargetPitch_ = camera_.pitch;
    cameraTargetFocus_ = camera_.focus;
    cameraTargetDistance_ = camera_.distance;
    return;
  }

  Vec3 focusGoal = cameraTargetFocus_;
  float yawGoal = cameraTargetYaw_;
  float pitchGoal = cameraTargetPitch_;
  float distanceGoal = cameraTargetDistance_;

  if (cameraInputCooldown_ <= 0.0f) {
    yawGoal += std::sin(cameraIdlePhase_ * 0.115f) * 0.075f + std::sin(cameraIdlePhase_ * 0.037f) * 0.035f;
    pitchGoal += std::sin(cameraIdlePhase_ * 0.091f) * 0.030f;
    focusGoal.x += std::sin(cameraIdlePhase_ * 0.071f) * 0.34f;
    focusGoal.y += std::sin(cameraIdlePhase_ * 0.047f) * 0.08f;
    focusGoal.z += std::cos(cameraIdlePhase_ * 0.063f) * 0.30f;
  }

  const float focusT = smoothFactor(deltaSeconds, 2.35f);
  const float angleT = smoothFactor(deltaSeconds, 1.85f);
  camera_.focus = lerpVec3(camera_.focus, focusGoal, focusT);
  camera_.yaw += (yawGoal - camera_.yaw) * angleT;
  camera_.pitch += (pitchGoal - camera_.pitch) * angleT;
  camera_.distance += (distanceGoal - camera_.distance) * smoothFactor(deltaSeconds, 2.1f);
}

void NativeGalaxyApp::render(float frameMs) {
  if (!rendererReady_) {
    return;
  }
  renderer_.render(galaxy_.scene(), camera_, hudState(frameMs));
}

void NativeGalaxyApp::pollRuntimes() {
  auto processEvents = [&](std::vector<AgentTelemetryEvent> events) {
    for (const auto& event : events) {
      galaxy_.applyTelemetry(event);
      std::string storeError;
      store_.recordTelemetryEvent(event, &storeError);
      addLog(event.agentId + " -> " + event.event + " / " + telemetryEventToPlanetId(event));
    }
  };

  processEvents(codex_.pollEvents());
  processEvents(claude_.pollEvents());
}

void NativeGalaxyApp::startMission(AgentRuntime runtime) {
  const RuntimeDetection detection = runtime == AgentRuntime::Codex ? codexDetection_ : claudeDetection_;
  if (!detection.available) {
    statusLine_ = detection.detail;
    addLog(detection.detail);
    return;
  }

  const std::string missionId = nextMissionId(runtime);
  const std::string agentId = "probe-" + runtimeKey(runtime) + "-" + missionId;
  GitWorktreeManager worktrees;
  const GitWorktreeResult worktree = worktrees.createForMission(currentWorkspacePath(), missionId);
  if (!worktree.created) {
    statusLine_ = worktree.message;
    addLog(worktree.message);
    if (auto* project = galaxy_.findPlanet("planet-project")) {
      project->status = PlanetStatus::Warning;
    }
    return;
  }
  addLog(worktree.message);

  MissionSession session;
  session.missionId = missionId;
  session.agentId = agentId;
  session.runtime = runtime;
  session.role = defaultRoleFor(runtime);
  session.workspacePath = worktree.worktreePath;
  session.preferDocker = dockerDetection_.available;
  session.prompt =
      "Inspect this AgentCraft workspace for the native galaxy migration. "
      "Do not make file edits in this smoke mission. Emit mission.started, project.entered, "
      "phase.planning, phase.working if you inspect files, and review.ready with a concise summary.";

  galaxy_.ensureProbe(agentId, runtime, session.role, missionId);
  RuntimeSpawnResult spawnResult = runtime == AgentRuntime::Codex ? codex_.spawn(session) : claude_.spawn(session);
  statusLine_ = spawnResult.message;
  addLog(runtimeKey(runtime) + " hotkey " + runtimeHotkey(runtime) + ": " + spawnResult.message);
}

void NativeGalaxyApp::focusSelected() {
  const PlanetNode* selected = galaxy_.selectedPlanet();
  if (!selected) {
    return;
  }
  cameraTargetFocus_ = selected->position;
  cameraTargetPitch_ = -0.72f;
  cameraTargetDistance_ = 12.8f;
  cameraInputCooldown_ = 1.0f;
  statusLine_ = "Focusing " + selected->name + ".";
}

void NativeGalaxyApp::addLog(std::string line) {
  if (line.empty()) {
    return;
  }
  if (line.size() > 116) {
    line = line.substr(0, 113) + "...";
  }
  logs_.push_back(std::move(line));
  if (logs_.size() > 64) {
    logs_.erase(logs_.begin(), logs_.begin() + static_cast<int>(logs_.size() - 64));
  }
}

std::wstring NativeGalaxyApp::currentWorkspacePath() const {
  DWORD required = GetCurrentDirectoryW(0, nullptr);
  if (required == 0) {
    return L".";
  }
  std::wstring path(required, L'\0');
  GetCurrentDirectoryW(required, path.data());
  while (!path.empty() && path.back() == L'\0') {
    path.pop_back();
  }
  return path.empty() ? L"." : path;
}

std::string NativeGalaxyApp::nextMissionId(AgentRuntime runtime) const {
  const auto elapsed = std::chrono::duration_cast<std::chrono::milliseconds>(std::chrono::steady_clock::now() - launchTime_).count();
  std::ostringstream out;
  out << runtimeKey(runtime) << "-" << elapsed;
  return out.str();
}

GalaxyHudState NativeGalaxyApp::hudState(float frameMs) const {
  GalaxyHudState hud;
  hud.statusLine = statusLine_;
  hud.logs = logs_;
  hud.runtimeLines = {
      std::string("[C] ") + codexDetection_.detail,
      std::string("[L] ") + claudeDetection_.detail,
      dockerDetection_.detail,
  };
  hud.stats.cpuFrameMs = frameMs;
  hud.stats.planetCount = static_cast<int>(galaxy_.scene().planets.size());
  hud.stats.probeCount = static_cast<int>(galaxy_.scene().probes.size());
  hud.stats.drawCalls = 0;
  hud.stats.triangleEstimate = hud.stats.planetCount * 96 + hud.stats.probeCount * 24;
  return hud;
}

LRESULT NativeGalaxyApp::handleMessage(HWND hwnd, UINT message, WPARAM wParam, LPARAM lParam) {
  switch (message) {
    case WM_SIZE: {
      const int width = LOWORD(lParam);
      const int height = HIWORD(lParam);
      renderer_.resize(width, height);
      return 0;
    }
    case WM_DESTROY:
      running_ = false;
      PostQuitMessage(0);
      return 0;
    case WM_LBUTTONDOWN: {
      const int x = GET_X_LPARAM(lParam);
      const int y = GET_Y_LPARAM(lParam);
      const auto selection = renderer_.pick(galaxy_.scene(), camera_, x, y);
      if (selection && selection->isPlanet) {
        galaxy_.selectPlanet(selection->entityId);
        focusSelected();
      } else if (selection && selection->isProbe) {
        galaxy_.scene().selection = *selection;
        statusLine_ = "Selected " + selection->entityId + ".";
      }
      return 0;
    }
    case WM_RBUTTONDOWN:
      rightDragging_ = true;
      lastMouse_ = POINT{GET_X_LPARAM(lParam), GET_Y_LPARAM(lParam)};
      SetCapture(hwnd);
      return 0;
    case WM_RBUTTONUP:
      rightDragging_ = false;
      ReleaseCapture();
      return 0;
    case WM_MBUTTONDOWN:
      middleDragging_ = true;
      lastMouse_ = POINT{GET_X_LPARAM(lParam), GET_Y_LPARAM(lParam)};
      SetCapture(hwnd);
      return 0;
    case WM_MBUTTONUP:
      middleDragging_ = false;
      ReleaseCapture();
      return 0;
    case WM_MOUSEMOVE: {
      const POINT mouse{GET_X_LPARAM(lParam), GET_Y_LPARAM(lParam)};
      const int dx = mouse.x - lastMouse_.x;
      const int dy = mouse.y - lastMouse_.y;
      if (rightDragging_) {
        camera_.yaw += static_cast<float>(dx) * 0.008f;
        camera_.pitch = clamp(camera_.pitch + static_cast<float>(dy) * 0.005f, -1.08f, 0.78f);
        cameraTargetYaw_ = camera_.yaw;
        cameraTargetPitch_ = camera_.pitch;
        cameraInputCooldown_ = 2.5f;
        statusLine_ = "Orbit camera active.";
      }
      if (middleDragging_) {
        const float panScale = camera_.distance * 0.0024f;
        camera_.focus.x -= static_cast<float>(dx) * panScale;
        camera_.focus.z += static_cast<float>(dy) * panScale;
        cameraTargetFocus_ = camera_.focus;
        cameraInputCooldown_ = 2.5f;
        statusLine_ = "Pan camera active.";
      }
      lastMouse_ = mouse;
      return 0;
    }
    case WM_MOUSEWHEEL: {
      const int delta = GET_WHEEL_DELTA_WPARAM(wParam);
      const float factor = delta > 0 ? 0.88f : 1.12f;
      cameraTargetDistance_ = clamp(cameraTargetDistance_ * factor, 6.0f, 34.0f);
      cameraInputCooldown_ = 2.0f;
      statusLine_ = "Zoom " + std::to_string(static_cast<int>(cameraTargetDistance_ * 10.0f) / 10) + ".";
      return 0;
    }
    case WM_KEYDOWN:
      if (wParam == VK_ESCAPE) {
        PostQuitMessage(0);
        return 0;
      }
      if (wParam == 'F') {
        focusSelected();
        return 0;
      }
      if (wParam == 'C') {
        startMission(AgentRuntime::Codex);
        return 0;
      }
      if (wParam == 'L') {
        startMission(AgentRuntime::Claude);
        return 0;
      }
      return 0;
  }

  return DefWindowProcW(hwnd, message, wParam, lParam);
}

LRESULT CALLBACK NativeGalaxyApp::windowProc(HWND hwnd, UINT message, WPARAM wParam, LPARAM lParam) {
  NativeGalaxyApp* app = nullptr;
  if (message == WM_NCCREATE) {
    const auto* create = reinterpret_cast<CREATESTRUCTW*>(lParam);
    app = reinterpret_cast<NativeGalaxyApp*>(create->lpCreateParams);
    SetWindowLongPtrW(hwnd, GWLP_USERDATA, reinterpret_cast<LONG_PTR>(app));
  } else {
    app = reinterpret_cast<NativeGalaxyApp*>(GetWindowLongPtrW(hwnd, GWLP_USERDATA));
  }

  if (app) {
    return app->handleMessage(hwnd, message, wParam, lParam);
  }
  return DefWindowProcW(hwnd, message, wParam, lParam);
}

}  // namespace agentcraft
