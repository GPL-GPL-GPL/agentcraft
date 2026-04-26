import { app, BrowserWindow, dialog, ipcMain } from "electron";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  AGENTCRAFT_CHANNELS,
  type AddWorkspaceInput,
  type CreateMissionInput,
  type CreateProjectInput,
} from "@shared/contracts";
import { RuntimeRegistry } from "./adapters/RuntimeRegistry";
import { DockerService } from "./services/DockerService";
import { GitService } from "./services/GitService";
import { LocalDatabase } from "./services/LocalDatabase";
import { MissionService } from "./services/MissionService";

const __dirname = fileURLToPath(new URL(".", import.meta.url));
let mainWindow: BrowserWindow | undefined;
let missionService: MissionService | undefined;

function createMissionService(): MissionService {
  const userData = app.getPath("userData");
  const db = new LocalDatabase(join(userData, "agentcraft.sqlite"));
  const git = new GitService(join(userData, "worktrees"));
  const docker = new DockerService(undefined, app.getAppPath());
  const registry = new RuntimeRegistry();
  return new MissionService(db, git, docker, registry);
}

function registerIpc(service: MissionService): void {
  ipcMain.handle(AGENTCRAFT_CHANNELS.snapshot, async () => ({
    ...(await service.snapshot()),
    defaultProjectParentPath: defaultProjectParentPath(),
  }));
  ipcMain.handle(AGENTCRAFT_CHANNELS.runtimeDetect, () => service.snapshot().then((snapshot) => snapshot.runtimes));
  ipcMain.handle(AGENTCRAFT_CHANNELS.workspaceList, () => service.listWorkspaces());
  ipcMain.handle(AGENTCRAFT_CHANNELS.workspaceAdd, (_event, input: AddWorkspaceInput) => service.addWorkspace(input));
  ipcMain.handle(AGENTCRAFT_CHANNELS.workspacePick, async () => {
    const result = await dialog.showOpenDialog(mainWindow!, {
      title: "Select Git Workspace",
      defaultPath: defaultProjectParentPath(),
      properties: ["openDirectory"],
      buttonLabel: "Open Workspace",
    });
    if (result.canceled || result.filePaths.length === 0) {
      return undefined;
    }
    return service.addWorkspace({ rootPath: result.filePaths[0] });
  });
  ipcMain.handle(AGENTCRAFT_CHANNELS.projectCreate, async (_event, input: CreateProjectInput) => {
    let parentPath = defaultProjectParentPath();
    if (input.locationMode === "choose") {
      const result = await dialog.showOpenDialog(mainWindow!, {
        title: "Choose Project Location",
        defaultPath: parentPath,
        properties: ["openDirectory", "createDirectory"],
        buttonLabel: "Create Here",
      });
      if (result.canceled || result.filePaths.length === 0) {
        return undefined;
      }
      parentPath = result.filePaths[0];
    }
    return service.createProject({ ...input, parentPath });
  });
  ipcMain.handle(AGENTCRAFT_CHANNELS.workspaceMap, (_event, workspaceId: string) => service.workspaceMap(workspaceId));
  ipcMain.handle(AGENTCRAFT_CHANNELS.questGenerate, (_event, workspaceId: string) => service.generateQuests(workspaceId));
  ipcMain.handle(AGENTCRAFT_CHANNELS.missionCreate, (_event, input: CreateMissionInput) => service.createMission(input));
  ipcMain.handle(AGENTCRAFT_CHANNELS.missionList, (_event, workspaceId?: string) => service.listMissions(workspaceId));
  ipcMain.handle(AGENTCRAFT_CHANNELS.missionStop, (_event, missionId: string) => service.stopMission(missionId));
  ipcMain.handle(AGENTCRAFT_CHANNELS.missionSendPrompt, (_event, missionId: string, prompt: string) => {
    service.sendPrompt(missionId, prompt);
  });
  ipcMain.handle(AGENTCRAFT_CHANNELS.reviewBundle, (_event, missionId: string) => service.reviewBundle(missionId));

  service.on("mission-event", (event) => {
    mainWindow?.webContents.send(AGENTCRAFT_CHANNELS.missionEvent, event);
  });
  service.on("mission-changed", (mission) => {
    mainWindow?.webContents.send(AGENTCRAFT_CHANNELS.missionChanged, mission);
  });
}

function defaultProjectParentPath(): string {
  const siblingProjects = dirname(app.getAppPath());
  if (existsSync(siblingProjects) && siblingProjects.toLowerCase().endsWith("projects")) {
    return siblingProjects;
  }

  const homeProjects = join(app.getPath("home"), "projects");
  if (existsSync(homeProjects)) {
    return homeProjects;
  }

  return app.getPath("documents");
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 1120,
    minHeight: 760,
    title: "AgentCraft",
    webPreferences: {
      preload: join(__dirname, "../preload/index.js"),
      sandbox: false,
      nodeIntegration: false,
      contextIsolation: true,
    },
  });

  if (process.env.ELECTRON_RENDERER_URL) {
    void mainWindow.loadURL(process.env.ELECTRON_RENDERER_URL);
  } else {
    void mainWindow.loadFile(join(__dirname, "../renderer/index.html"));
  }
}

app.whenReady().then(() => {
  missionService = createMissionService();
  registerIpc(missionService);
  createWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});
