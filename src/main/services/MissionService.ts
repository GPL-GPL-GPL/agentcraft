import { EventEmitter } from "node:events";
import { access, mkdir, stat, writeFile } from "node:fs/promises";
import { basename, join, resolve } from "node:path";
import type {
  AddWorkspaceInput,
  AgentCraftSnapshot,
  AgentUnit,
  CreateMissionInput,
  CreateProjectRequest,
  Mission,
  MissionEvent,
  ProjectTemplate,
  ReviewBundle,
  SandboxMode,
  Workspace,
} from "@shared/contracts";
import type { AgentProcess } from "../adapters/AgentRuntimeAdapter";
import type { RuntimeSession } from "../adapters/AgentRuntimeAdapter";
import { RuntimeRegistry } from "../adapters/RuntimeRegistry";
import { CommandRunner } from "./CommandRunner";
import { CollisionService } from "./CollisionService";
import { DockerService } from "./DockerService";
import { FileMapService } from "./FileMapService";
import { GitService } from "./GitService";
import { newId, nowIso } from "./Ids";
import { LocalDatabase } from "./LocalDatabase";
import { QuestService } from "./QuestService";
import { parseTelemetryLines, telemetryInstructionBlock } from "../../shared/telemetry";

interface GitGateway {
  ensureRepository(rootPath: string): Promise<void>;
  createMissionWorktree(rootPath: string, missionId: string, prompt: string): Promise<{ branchName: string; worktreePath: string }>;
  changedFiles(worktreePath: string): Promise<Awaited<ReturnType<GitService["changedFiles"]>>>;
  diffSummary(worktreePath: string): Promise<string>;
}

interface DockerGateway {
  status(): Promise<Awaited<ReturnType<DockerService["status"]>>>;
  ensureAgentImage(onOutput?: (chunk: string) => void): Promise<boolean>;
  verifyRuntime(command: string): Promise<boolean>;
  spawnRuntime(session: Parameters<DockerService["spawnRuntime"]>[0]): ReturnType<DockerService["spawnRuntime"]>;
}

interface RuntimeGateway {
  get(runtime: CreateMissionInput["runtime"]): ReturnType<RuntimeRegistry["get"]>;
  detectAll(): ReturnType<RuntimeRegistry["detectAll"]>;
}

export class MissionService extends EventEmitter {
  private readonly processes = new Map<string, AgentProcess>();
  private readonly fileMap = new FileMapService();
  private readonly questService = new QuestService();
  private readonly collisionService = new CollisionService();
  private readonly projectRunner = new CommandRunner();

  constructor(
    private readonly db: LocalDatabase,
    private readonly git: GitGateway,
    private readonly docker: DockerGateway,
    private readonly registry: RuntimeGateway,
  ) {
    super();
  }

  async snapshot(): Promise<AgentCraftSnapshot> {
    const [runtimes, dockerStatus] = await Promise.all([
      this.registry.detectAll(),
      this.docker.status(),
    ]);
    return {
      runtimes,
      workspaces: this.db.listWorkspaces(),
      missions: this.db.listMissions(),
      units: this.db.listUnits(),
      dockerAvailable: dockerStatus.daemonAvailable,
      defaultProjectParentPath: "",
    };
  }

  async addWorkspace(input: AddWorkspaceInput): Promise<Workspace> {
    const rootPath = resolve(input.rootPath);
    const info = await stat(rootPath);
    if (!info.isDirectory()) {
      throw new Error("Workspace path must be a directory.");
    }
    await this.git.ensureRepository(rootPath);
    const createdAt = nowIso();
    return this.db.addWorkspace({
      id: newId("wrk"),
      name: input.name?.trim() || basename(rootPath),
      rootPath,
      createdAt,
      updatedAt: createdAt,
    });
  }

  listWorkspaces(): Workspace[] {
    return this.db.listWorkspaces();
  }

  async createProject(input: CreateProjectRequest): Promise<Workspace> {
    const parentPath = resolve(input.parentPath);
    const projectName = normalizeProjectName(input.name);
    const rootPath = join(parentPath, projectName);

    try {
      await access(rootPath);
      throw new Error(`A project named "${projectName}" already exists in the selected folder.`);
    } catch (error) {
      if (error instanceof Error && !("code" in error)) {
        throw error;
      }
    }

    await mkdir(rootPath, { recursive: false });
    await this.writeProjectTemplate(rootPath, projectName, input.template);

    await this.runProjectCommand(rootPath, "git", ["init"]);
    await this.runProjectCommand(rootPath, "git", ["config", "user.name", "AgentCraft"]);
    await this.runProjectCommand(rootPath, "git", ["config", "user.email", "agentcraft@example.local"]);
    await this.runProjectCommand(rootPath, "git", ["add", "."]);
    await this.runProjectCommand(rootPath, "git", ["commit", "-m", "Initial AgentCraft scaffold"]);

    const createdAt = nowIso();
    return this.db.addWorkspace({
      id: newId("wrk"),
      name: projectName,
      rootPath,
      createdAt,
      updatedAt: createdAt,
    });
  }

  async workspaceMap(workspaceId: string) {
    const workspace = this.requireWorkspace(workspaceId);
    return this.fileMap.build(workspace.rootPath);
  }

  async generateQuests(workspaceId: string) {
    const workspace = this.requireWorkspace(workspaceId);
    return this.questService.generate(workspace.rootPath);
  }

  listMissions(workspaceId?: string): Mission[] {
    return this.db.listMissions(workspaceId);
  }

  async createMission(input: CreateMissionInput): Promise<Mission> {
    const workspace = this.requireWorkspace(input.workspaceId);
    const adapter = this.registry.get(input.runtime);

    const missionId = newId("mis");
    const createdAt = nowIso();
    const assignedAgentId = `unit_${input.runtime}_${missionId.slice(-6)}`;
    const unit = this.makeUnit(assignedAgentId, input.runtime, input.role, "preparing", missionId, "Preparing worktree");
    this.db.saveUnit(unit);

    let mission: Mission = {
      id: missionId,
      workspaceId: workspace.id,
      runtime: input.runtime,
      role: input.role,
      prompt: input.prompt,
      status: "preparing",
      branchName: `agentcraft/pending-${missionId.slice(-8)}`,
      worktreePath: "",
      sandboxMode: "native",
      requestedSandboxMode: input.requestedSandboxMode,
      assignedAgentId,
      createdAt,
      updatedAt: createdAt,
      summary: "Preparing isolated mission worktree.",
    };
    this.db.saveMission(mission);
    this.emitMissionChanged(mission);
    this.log(mission.id, "system", "info", "Mission accepted. Creating isolated Git worktree.");

    try {
      const worktree = await this.git.createMissionWorktree(workspace.rootPath, mission.id, input.prompt);
      const sandboxMode = await this.resolveSandboxMode(input.requestedSandboxMode, mission.id, adapter.command);
      if (sandboxMode === "native") {
        const detection = await adapter.detect();
        if (detection.status !== "available") {
          throw new Error(detection.detail || `${detection.displayName} is not available for native execution.`);
        }
      }
      mission = {
        ...mission,
        branchName: worktree.branchName,
        worktreePath: worktree.worktreePath,
        sandboxMode,
        status: "running",
        updatedAt: nowIso(),
        summary: `Running ${input.runtime} in ${sandboxMode} worktree mode.`,
      };
      this.db.saveMission(mission);
      this.db.saveUnit(this.makeUnit(assignedAgentId, input.runtime, input.role, "running", mission.id, "Executing mission"));
      this.emitMissionChanged(mission);
      this.log(mission.id, "status", "info", `Worktree ready: ${worktree.worktreePath}`);
      this.log(mission.id, "status", "info", `Branch ready: ${worktree.branchName}`);

      const runtimeSession: RuntimeSession = {
        missionId: mission.id,
        prompt: this.wrapPrompt(input.prompt, mission),
        worktreePath: mission.sandboxMode === "docker" ? "/workspace" : mission.worktreePath,
        sandboxed: mission.sandboxMode === "docker",
        onStdout: (chunk) => this.handleRuntimeOutput(mission.id, chunk),
        onStderr: (chunk) => this.log(mission.id, "stderr", "warning", chunk.trim()),
        onExit: (code) => void this.finishMission(mission.id, code),
        onError: (error) => void this.failMission(mission.id, error),
      };
      const processHandle =
        mission.sandboxMode === "docker"
          ? this.docker.spawnRuntime({
              missionId: mission.id,
              runtimeCommand: adapter.command,
              runtimeArgs: adapter.buildArgs(runtimeSession),
              worktreePath: mission.worktreePath,
              onStdout: runtimeSession.onStdout,
              onStderr: runtimeSession.onStderr,
              onExit: runtimeSession.onExit,
              onError: runtimeSession.onError,
            })
          : await adapter.spawn(runtimeSession);
      this.processes.set(mission.id, processHandle);
      return mission;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const failed = this.db.updateMissionStatus(mission.id, "failed", nowIso(), { error: message, summary: "Mission failed during setup." });
      this.db.saveUnit(this.makeUnit(assignedAgentId, input.runtime, input.role, "failed", mission.id, message));
      this.log(mission.id, "system", "error", message);
      if (failed) {
        this.emitMissionChanged(failed);
        return failed;
      }
      throw error;
    }
  }

  async stopMission(missionId: string): Promise<Mission | undefined> {
    const processHandle = this.processes.get(missionId);
    processHandle?.stop();
    this.processes.delete(missionId);
    const mission = this.db.updateMissionStatus(missionId, "stopped", nowIso(), {
      summary: "Mission stopped by operator.",
    });
    if (mission) {
      this.db.saveUnit(this.makeUnit(mission.assignedAgentId, mission.runtime, mission.role, "stopped", mission.id, "Stopped"));
      this.log(mission.id, "status", "warning", "Mission stopped by operator.");
      this.emitMissionChanged(mission);
    }
    return mission;
  }

  sendPrompt(missionId: string, prompt: string): void {
    const processHandle = this.processes.get(missionId);
    if (!processHandle) {
      this.log(missionId, "blocker", "warning", "No live process is attached to this mission.");
      return;
    }
    processHandle.sendPrompt(prompt);
    this.log(missionId, "system", "info", `Operator prompt sent: ${prompt}`);
  }

  async reviewBundle(missionId: string): Promise<ReviewBundle> {
    const mission = this.requireMission(missionId);
    const changedFiles = mission.worktreePath ? await this.git.changedFiles(mission.worktreePath) : [];
    const diffSummary = mission.worktreePath ? await this.git.diffSummary(mission.worktreePath) : "No worktree was created.";
    const active = this.db.listMissions(mission.workspaceId);
    const changesByMission = new Map<string, Awaited<ReturnType<GitService["changedFiles"]>>>();
    for (const activeMission of active) {
      if (activeMission.worktreePath) {
        changesByMission.set(activeMission.id, await this.git.changedFiles(activeMission.worktreePath));
      }
    }
    const collisions = this.collisionService.detect(active, changesByMission).filter((collision) =>
      collision.missionIds.includes(missionId),
    );
    const logs = this.db.listEvents(missionId);
    return {
      missionId,
      diffSummary,
      changedFiles,
      collisions,
      logs,
      evidence: [
        {
          type: "log",
          label: "Mission event stream",
          capturedAt: nowIso(),
        },
      ],
      recommendedAction:
        collisions.length > 0
          ? "resolve-collisions"
          : changedFiles.length > 0
            ? "review"
            : mission.status === "failed"
              ? "rerun"
              : "merge-ready",
    };
  }

  private async resolveSandboxMode(
    requested: SandboxMode,
    missionId: string,
    runtimeCommand: string,
  ): Promise<SandboxMode> {
    if (requested !== "docker") {
      return "native";
    }
    const status = await this.docker.status();
    if (!status.daemonAvailable) {
      this.log(missionId, "status", "warning", `Docker requested, but unavailable: ${status.detail}. Falling back to native worktree execution.`);
      return "native";
    }

    const imageReady = await this.docker.ensureAgentImage((chunk) => {
      if (chunk) {
        this.log(missionId, "status", "info", chunk);
      }
    });
    if (!imageReady) {
      this.log(missionId, "status", "warning", "Docker agent image could not be built. Falling back to native worktree execution.");
      return "native";
    }

    const runtimeReady = await this.docker.verifyRuntime(runtimeCommand);
    if (!runtimeReady) {
      this.log(missionId, "status", "warning", `${runtimeCommand} is not available inside the AgentCraft Docker image. Falling back to native worktree execution.`);
      return "native";
    }

    this.log(missionId, "status", "info", "Docker sandbox ready. Runtime will execute inside the AgentCraft container.");
    return "docker";
  }

  private async finishMission(missionId: string, code: number | null): Promise<void> {
    this.processes.delete(missionId);
    const mission = this.db.getMission(missionId);
    if (!mission) {
      return;
    }
    const hasChanges = mission.worktreePath ? (await this.git.changedFiles(mission.worktreePath)).length > 0 : false;
    const status = code === 0 ? (hasChanges ? "review" : "completed") : "failed";
    const summary = code === 0 ? "Agent process completed." : `Agent process exited with code ${code ?? "unknown"}.`;
    const next = this.db.updateMissionStatus(missionId, status, nowIso(), {
      summary,
      error: code === 0 ? undefined : summary,
    });
    this.db.saveUnit(this.makeUnit(mission.assignedAgentId, mission.runtime, mission.role, status, mission.id, summary));
    this.log(missionId, "status", code === 0 ? "info" : "error", summary);
    if (next) {
      this.emitMissionChanged(next);
    }
  }

  private async failMission(missionId: string, error: Error): Promise<void> {
    this.processes.delete(missionId);
    const mission = this.db.getMission(missionId);
    const next = this.db.updateMissionStatus(missionId, "failed", nowIso(), {
      summary: "Agent process failed.",
      error: error.message,
    });
    if (mission) {
      this.db.saveUnit(this.makeUnit(mission.assignedAgentId, mission.runtime, mission.role, "failed", mission.id, error.message));
    }
    this.log(missionId, "status", "error", error.message);
    if (next) {
      this.emitMissionChanged(next);
    }
  }

  private log(
    missionId: string,
    type: MissionEvent["type"],
    level: MissionEvent["level"],
    message: string,
    metadata?: Record<string, unknown>,
  ): MissionEvent {
    const event = this.db.addEvent({
      id: newId("evt"),
      missionId,
      type,
      level,
      message: message || "(empty output)",
      createdAt: nowIso(),
      metadata,
    });
    this.emit("mission-event", event);
    return event;
  }

  private handleRuntimeOutput(missionId: string, chunk: string): void {
    const message = chunk.trim();
    this.log(missionId, "stdout", "info", message);
    const parsed = parseTelemetryLines(message);
    for (const telemetry of parsed.events) {
      this.log(
        missionId,
        "telemetry",
        "info",
        telemetry.message ?? telemetry.event,
        { telemetry: { ...telemetry, missionId: telemetry.missionId ?? missionId } },
      );
    }
    for (const error of parsed.errors) {
      this.log(missionId, "telemetry", "warning", `Malformed AgentCraft telemetry: ${error}`);
    }
  }

  private emitMissionChanged(mission: Mission): void {
    this.emit("mission-changed", mission);
  }

  private requireWorkspace(workspaceId: string): Workspace {
    const workspace = this.db.getWorkspace(workspaceId);
    if (!workspace) {
      throw new Error("Workspace not found.");
    }
    return workspace;
  }

  private requireMission(missionId: string): Mission {
    const mission = this.db.getMission(missionId);
    if (!mission) {
      throw new Error("Mission not found.");
    }
    return mission;
  }

  private makeUnit(
    id: string,
    runtime: AgentUnit["runtime"],
    role: AgentUnit["role"],
    status: AgentUnit["status"],
    missionId: string | undefined,
    activitySummary: string,
  ): AgentUnit {
    const hash = [...id].reduce((sum, char) => sum + char.charCodeAt(0), 0);
    return {
      id,
      runtime,
      role,
      displayName: `${roleLabel(role)} / ${runtime === "codex" ? "Codex" : "Claude"}`,
      status,
      currentMissionId: missionId,
      position: {
        x: (hash % 9) - 4,
        y: 0,
        z: (Math.floor(hash / 9) % 7) - 3,
      },
      activitySummary,
    };
  }

  private wrapPrompt(prompt: string, mission: Mission): string {
    return [
      "You are running inside AgentCraft, a local RTS-style agent orchestrator.",
      "Work only inside the assigned mission worktree.",
      "Keep changes focused, explain verification, and avoid touching unrelated files.",
      `Agent role: ${mission.role}.`,
      `Mission branch: ${mission.branchName}`,
      `Mission worktree: ${mission.worktreePath}`,
      telemetryInstructionBlock(mission.id, mission.assignedAgentId),
      "",
      prompt,
    ].join("\n");
  }

  private async writeProjectTemplate(
    rootPath: string,
    projectName: string,
    template: ProjectTemplate,
  ): Promise<void> {
    const commonFiles: Record<string, string> = {
      "README.md": `# ${projectName}\n\nCreated by AgentCraft.\n\n## Development\n\nUse AgentCraft missions to plan, implement, review, and verify changes in isolated worktrees.\n`,
      "AGENTS.md": [
        "# Agent Instructions",
        "",
        "Build with clear object boundaries, small cohesive modules, and explicit verification.",
        "Use design tokens for all visual values in UI work.",
        "Keep mission changes scoped to the assigned worktree.",
        "",
      ].join("\n"),
      ".gitignore": ["node_modules/", "dist/", "out/", ".env", "*.log", ""].join("\n"),
    };

    const templateFiles = projectTemplateFiles(projectName, template);
    for (const [filePath, contents] of Object.entries({ ...commonFiles, ...templateFiles })) {
      const absolutePath = join(rootPath, filePath);
      await mkdir(join(absolutePath, ".."), { recursive: true });
      await writeFile(absolutePath, contents, "utf-8");
    }
  }

  private async runProjectCommand(rootPath: string, command: string, args: string[]): Promise<void> {
    const result = await this.projectRunner.run(command, args, { cwd: rootPath, timeoutMs: 30_000 });
    if (result.code !== 0) {
      throw new Error(result.stderr.trim() || `${command} ${args.join(" ")} failed.`);
    }
  }
}

function roleLabel(role: AgentUnit["role"]): string {
  switch (role) {
    case "scout":
      return "Scout";
    case "reviewer":
      return "Reviewer";
    case "scribe":
      return "Scribe";
    case "tester":
      return "Tester";
    case "builder":
    default:
      return "Builder";
  }
}

function normalizeProjectName(name: string): string {
  const normalized = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
  if (normalized.length < 2) {
    throw new Error("Project name must contain at least two letters or numbers.");
  }
  return normalized;
}

function projectTemplateFiles(projectName: string, template: ProjectTemplate): Record<string, string> {
  if (template === "blank") {
    return {
      ".agentcraft/project.json": JSON.stringify({ name: projectName, template }, null, 2),
    };
  }

  if (template === "agentcraft-plugin") {
    return {
      ".agentcraft/project.json": JSON.stringify({ name: projectName, template }, null, 2),
      "src/index.ts": [
        "export interface AgentCraftPlugin {",
        "  readonly name: string;",
        "  run(): Promise<void>;",
        "}",
        "",
        "export class WorkspacePlugin implements AgentCraftPlugin {",
        `  readonly name = "${projectName}";`,
        "",
        "  async run(): Promise<void> {",
        "    return undefined;",
        "  }",
        "}",
        "",
      ].join("\n"),
      "package.json": JSON.stringify(
        {
          name: projectName,
          version: "0.1.0",
          private: true,
          type: "module",
          scripts: {
            typecheck: "tsc --noEmit",
          },
          devDependencies: {
            typescript: "^6.0.3",
          },
        },
        null,
        2,
      ),
      "tsconfig.json": JSON.stringify(
        {
          compilerOptions: {
            target: "ES2022",
            module: "ESNext",
            moduleResolution: "Bundler",
            strict: true,
            skipLibCheck: true,
            noEmit: true,
          },
          include: ["src/**/*.ts"],
        },
        null,
        2,
      ),
    };
  }

  return {
    ".agentcraft/project.json": JSON.stringify({ name: projectName, template }, null, 2),
    "src/index.ts": [
      "export class Application {",
      "  async run(): Promise<string> {",
      `    return "${projectName} ready";`,
      "  }",
      "}",
      "",
      "if (import.meta.url === `file://${process.argv[1]}`) {",
      "  const app = new Application();",
      "  app.run().then((message) => console.log(message));",
      "}",
      "",
    ].join("\n"),
    "package.json": JSON.stringify(
      {
        name: projectName,
        version: "0.1.0",
        private: true,
        type: "module",
        scripts: {
          typecheck: "tsc --noEmit",
          build: "tsc",
        },
        devDependencies: {
          typescript: "^6.0.3",
        },
      },
      null,
      2,
    ),
    "tsconfig.json": JSON.stringify(
      {
        compilerOptions: {
          target: "ES2022",
          module: "ESNext",
          moduleResolution: "Bundler",
          strict: true,
          skipLibCheck: true,
          outDir: "dist",
          rootDir: "src",
        },
        include: ["src/**/*.ts"],
      },
      null,
      2,
    ),
  };
}
