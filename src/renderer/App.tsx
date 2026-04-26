import { useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { Activity, Database, Layers3, Radar } from "lucide-react";
import { CommandBar } from "./components/CommandBar";
import { CommandMap } from "./components/CommandMap";
import { LeftPanel } from "./components/LeftPanel";
import { RightPanel } from "./components/RightPanel";
import { useAgentCraftStore } from "./state/useAgentCraftStore";
import type { AgentRole, AgentRuntime, AgentUnitEntity, BuildingEntity } from "@shared/contracts";

export function App() {
  const [prompt, setPrompt] = useState("");
  const [selectedBuilding, setSelectedBuilding] = useState<BuildingEntity>();
  const [selectedAgent, setSelectedAgent] = useState<AgentUnitEntity>();
  const store = useAgentCraftStore();
  const selectedMission = useMemo(
    () => store.missions.find((mission) => mission.id === store.selectedMissionId),
    [store.missions, store.selectedMissionId],
  );
  const selectedWorkspaceName = useMemo(
    () => store.workspaces.find((workspace) => workspace.id === store.selectedWorkspaceId)?.name,
    [store.selectedWorkspaceId, store.workspaces],
  );

  useEffect(() => {
    void store.load();
    return store.attachLiveEvents();
  }, []);

  async function createMission(missionPrompt: string, role: AgentRole = "builder", runtime: AgentRuntime = store.selectedRuntime) {
    await store.createMission(missionPrompt, role, runtime);
    setPrompt("");
  }

  return (
    <main className="app-shell">
      <header className="top-bar">
        <div className="brand">
          <Layers3 size={22} />
          <div>
            <strong>AgentCraft</strong>
            <span>Local command center</span>
          </div>
        </div>
        <div className="hud-strip">
          <HudItem icon={<Activity size={15} />} label="Missions" value={String(store.missions.length)} />
          <HudItem icon={<Radar size={15} />} label="Docker" value={store.dockerAvailable ? "ready" : "fallback"} />
          <HudItem icon={<Database size={15} />} label="Workspaces" value={String(store.workspaces.length)} />
        </div>
      </header>

      {store.error && <div className="error-banner">{store.error}</div>}

      <div className="main-grid">
        <LeftPanel
          runtimes={store.runtimes}
          workspaces={store.workspaces}
          quests={store.quests}
          selectedWorkspaceId={store.selectedWorkspaceId}
          defaultProjectParentPath={store.defaultProjectParentPath}
          onPickWorkspace={store.pickWorkspace}
          onCreateProject={store.createProject}
          onSelectWorkspace={store.selectWorkspace}
          onUseQuest={setPrompt}
          onRefreshQuests={store.generateQuests}
        />
        <section className="center-stage">
          <CommandMap
            workspaces={store.workspaces}
            units={store.units}
            missions={store.missions}
            telemetryEvents={store.telemetryEvents}
            dockerAvailable={store.dockerAvailable}
            selectedMissionId={store.selectedMissionId}
            selectedWorkspaceId={store.selectedWorkspaceId}
            selectedBuildingId={selectedBuilding?.id}
            selectedAgentId={selectedAgent?.id}
            onSelectMission={(missionId) => void store.selectMission(missionId)}
            onSelectBuilding={(building) => {
              setSelectedBuilding(building);
              setSelectedAgent(undefined);
            }}
            onSelectAgent={(agent) => {
              setSelectedAgent(agent);
              setSelectedBuilding(undefined);
            }}
          />
          <div className="mission-rail">
            {store.missions.map((mission) => (
              <button
                key={mission.id}
                className={mission.id === store.selectedMissionId ? "mission-tab active" : "mission-tab"}
                onClick={() => void store.selectMission(mission.id)}
              >
                <span className={`status-dot ${mission.status}`} />
                <strong>{mission.runtime}</strong>
                <span>{mission.status}</span>
              </button>
            ))}
          </div>
        </section>
        <RightPanel
          selectedMission={selectedMission}
          events={store.missionEvents}
          reviewBundle={store.reviewBundle}
          onStopMission={store.stopMission}
        />
      </div>

      <CommandBar
        disabled={!store.selectedWorkspaceId || store.loading}
        prompt={prompt}
        runtimes={store.runtimes}
        selectedRuntime={store.selectedRuntime}
        requestedSandboxMode={store.requestedSandboxMode}
        selectedMission={selectedMission}
        selectedBuilding={selectedBuilding}
        selectedAgent={selectedAgent}
        selectedWorkspaceName={selectedWorkspaceName}
        onPromptChange={setPrompt}
        onRuntimeChange={store.setRuntime}
        onSandboxChange={store.setSandboxMode}
        onCreateMission={createMission}
        onSendPrompt={store.sendPrompt}
        onPickWorkspace={store.pickWorkspace}
        onCreateProject={store.createProject}
        onRefreshQuests={store.generateQuests}
        onClearSelection={() => {
          setSelectedBuilding(undefined);
          setSelectedAgent(undefined);
        }}
      />
    </main>
  );
}

function HudItem({ icon, label, value }: { icon: ReactNode; label: string; value: string }) {
  return (
    <div className="hud-item">
      {icon}
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}
