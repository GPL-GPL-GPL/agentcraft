import { contextBridge, ipcRenderer } from "electron";
import { AGENTCRAFT_CHANNELS } from "@shared/contracts";
import type { AgentCraftApi } from "@shared/preload";

const api: AgentCraftApi = {
  getSnapshot: () => ipcRenderer.invoke(AGENTCRAFT_CHANNELS.snapshot),
  detectRuntimes: () => ipcRenderer.invoke(AGENTCRAFT_CHANNELS.runtimeDetect),
  listWorkspaces: () => ipcRenderer.invoke(AGENTCRAFT_CHANNELS.workspaceList),
  addWorkspace: (input) => ipcRenderer.invoke(AGENTCRAFT_CHANNELS.workspaceAdd, input),
  pickWorkspace: () => ipcRenderer.invoke(AGENTCRAFT_CHANNELS.workspacePick),
  createProject: (input) => ipcRenderer.invoke(AGENTCRAFT_CHANNELS.projectCreate, input),
  getWorkspaceMap: (workspaceId) => ipcRenderer.invoke(AGENTCRAFT_CHANNELS.workspaceMap, workspaceId),
  generateQuests: (workspaceId) => ipcRenderer.invoke(AGENTCRAFT_CHANNELS.questGenerate, workspaceId),
  createMission: (input) => ipcRenderer.invoke(AGENTCRAFT_CHANNELS.missionCreate, input),
  listMissions: (workspaceId) => ipcRenderer.invoke(AGENTCRAFT_CHANNELS.missionList, workspaceId),
  stopMission: (missionId) => ipcRenderer.invoke(AGENTCRAFT_CHANNELS.missionStop, missionId),
  sendPrompt: (missionId, prompt) => ipcRenderer.invoke(AGENTCRAFT_CHANNELS.missionSendPrompt, missionId, prompt),
  getReviewBundle: (missionId) => ipcRenderer.invoke(AGENTCRAFT_CHANNELS.reviewBundle, missionId),
  onMissionEvent: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, payload: Parameters<typeof callback>[0]) => callback(payload);
    ipcRenderer.on(AGENTCRAFT_CHANNELS.missionEvent, listener);
    return () => ipcRenderer.removeListener(AGENTCRAFT_CHANNELS.missionEvent, listener);
  },
  onMissionChanged: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, payload: Parameters<typeof callback>[0]) => callback(payload);
    ipcRenderer.on(AGENTCRAFT_CHANNELS.missionChanged, listener);
    return () => ipcRenderer.removeListener(AGENTCRAFT_CHANNELS.missionChanged, listener);
  },
};

contextBridge.exposeInMainWorld("agentcraft", api);
