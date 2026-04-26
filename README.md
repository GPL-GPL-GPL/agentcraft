# AgentCraft

AgentCraft is a local-first, professional RTS-style desktop orchestrator for Codex and Claude Code sessions.

## What Works in V1

- Register a local Git workspace.
- Detect Codex CLI, Claude Code, Docker, and fallback state.
- Generate maintenance quests from workspace inspection.
- Spawn missions into dedicated Git worktrees and branches.
- Run Codex or Claude non-interactively against the mission worktree.
- Stream mission logs and status into the command center.
- Visualize workspace structure, buildings, and agent units on a Three.js command map.
- Inspect review bundles with changed files, diff summary, events, evidence placeholders, and collision status.
- Enforce design-token color usage with `npm run check:colors`.

## Commands

```powershell
npm install
npm run dev
npm run typecheck
npm run check:colors
npm test
npm run build
```

## Runtime Notes

Docker is requested by default for missions. AgentCraft builds `agentcraft-agent:latest` from `docker/agent-runner.Dockerfile`, mounts the mission worktree at `/workspace`, mounts `~/.codex`, `~/.claude`, and `~/.gitconfig` when present, then runs the selected runtime inside the container. If Docker is unavailable or the image cannot be built, AgentCraft falls back to native worktree execution and records that fallback in the mission event stream.

To prepare Docker manually:

```powershell
Start-Process 'C:\Program Files\Docker\Docker\Docker Desktop.exe'
docker build -f .\docker\agent-runner.Dockerfile -t agentcraft-agent:latest .
docker run --rm agentcraft-agent:latest codex --version
docker run --rm agentcraft-agent:latest claude --version
```

Codex and Claude must already be authenticated on the host machine:

```powershell
codex --version
claude --version
```

## Design Rules

Colors live only in `src/renderer/styles/tokens.css`. Components, CSS, Three.js materials, and Electron code must use semantic tokens or derived runtime values from those tokens.
