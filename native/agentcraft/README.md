# AgentCraft Native Galaxy

This is the Windows-first native C++ rewrite of AgentCraft. The Electron app remains a prototype/reference; this app owns the production direction.

## Current Milestone

- C++20 / Win32 / Direct3D 11 native executable.
- Shader-backed galaxy scene where workflow systems are planets, with nebulae, pixel stars, pulsing hyperlanes, and GPU-rendered planet/probe impostors.
- Orbital probes represent agents.
- Real `AGENTCRAFT_EVENT` telemetry is parsed and routed to planets.
- Native runtime detection/spawn plumbing for Codex and Claude.
- Dedicated Git branch/worktree creation before a real runtime is spawned.
- Native WinSQLite store for schema migration and event persistence.
- DirectWrite HUD and planet console.

## Build

Visual Studio 18 is installed locally with bundled CMake:

```powershell
$cmake = "C:\Program Files\Microsoft Visual Studio\18\Community\Common7\IDE\CommonExtensions\Microsoft\CMake\CMake\bin\cmake.exe"
& $cmake -S native\agentcraft -B native\agentcraft\build -G "Visual Studio 18 2026" -A x64
& $cmake --build native\agentcraft\build --config Release
& "C:\Program Files\Microsoft Visual Studio\18\Community\Common7\IDE\CommonExtensions\Microsoft\CMake\CMake\bin\ctest.exe" --test-dir native\agentcraft\build -C Release --output-on-failure
```

## Controls

- Left click: select/focus a planet.
- Right drag: orbit camera.
- Middle drag: pan camera.
- Mouse wheel: zoom.
- `F`: focus selected planet.
- `C`: start a real Codex telemetry mission if `codex` is on PATH.
- `L`: start a real Claude telemetry mission if `claude` is on PATH.
- `Esc`: quit.

Runtime spawning is intentionally explicit. The app detects runtimes on launch, but will not start a real agent process until the user presses the runtime hotkey. When a mission starts, AgentCraft creates `agentcraft/<mission-id>` and a worktree under `.agentcraft/worktrees/<mission-id>` before spawning the runtime.
