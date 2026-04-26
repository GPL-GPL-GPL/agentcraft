import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type {
  AgentRole,
  AgentUnit,
  Mission,
  MissionEvent,
  MissionStatus,
  SandboxMode,
  Workspace,
} from "@shared/contracts";

interface MissionRow {
  id: string;
  workspace_id: string;
  runtime: "codex" | "claude";
  role: AgentRole;
  prompt: string;
  status: MissionStatus;
  branch_name: string;
  worktree_path: string;
  sandbox_mode: SandboxMode;
  requested_sandbox_mode: SandboxMode;
  assigned_agent_id: string;
  created_at: string;
  updated_at: string;
  summary: string | null;
  error: string | null;
}

interface UnitRow {
  id: string;
  runtime: "codex" | "claude";
  role: AgentRole;
  display_name: string;
  status: MissionStatus | "idle";
  current_mission_id: string | null;
  position_x: number;
  position_y: number;
  position_z: number;
  activity_summary: string;
}

interface EventRow {
  id: string;
  mission_id: string;
  type: MissionEvent["type"];
  level: MissionEvent["level"];
  message: string;
  created_at: string;
  metadata: string | null;
}

export class LocalDatabase {
  private readonly db: DatabaseSync;

  constructor(dbPath: string) {
    mkdirSync(dirname(dbPath), { recursive: true });
    this.db = new DatabaseSync(dbPath);
    this.db.exec("PRAGMA journal_mode = WAL;");
    this.migrate();
  }

  close(): void {
    this.db.close();
  }

  addWorkspace(workspace: Workspace): Workspace {
    this.db
      .prepare(
        `
        INSERT INTO workspaces (id, name, root_path, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(root_path) DO UPDATE SET
          name = excluded.name,
          updated_at = excluded.updated_at
        `,
      )
      .run(workspace.id, workspace.name, workspace.rootPath, workspace.createdAt, workspace.updatedAt);
    return this.getWorkspaceByPath(workspace.rootPath) ?? workspace;
  }

  listWorkspaces(): Workspace[] {
    const rows = this.db
      .prepare("SELECT id, name, root_path, created_at, updated_at FROM workspaces ORDER BY updated_at DESC")
      .all() as Array<Record<string, string>>;
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      rootPath: row.root_path,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    }));
  }

  getWorkspace(id: string): Workspace | undefined {
    const row = this.db
      .prepare("SELECT id, name, root_path, created_at, updated_at FROM workspaces WHERE id = ?")
      .get(id) as Record<string, string> | undefined;
    if (!row) {
      return undefined;
    }
    return {
      id: row.id,
      name: row.name,
      rootPath: row.root_path,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  getWorkspaceByPath(rootPath: string): Workspace | undefined {
    const row = this.db
      .prepare("SELECT id, name, root_path, created_at, updated_at FROM workspaces WHERE root_path = ?")
      .get(rootPath) as Record<string, string> | undefined;
    if (!row) {
      return undefined;
    }
    return {
      id: row.id,
      name: row.name,
      rootPath: row.root_path,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  saveMission(mission: Mission): Mission {
    this.db
      .prepare(
        `
        INSERT INTO missions (
          id, workspace_id, runtime, role, prompt, status, branch_name, worktree_path,
          sandbox_mode, requested_sandbox_mode, assigned_agent_id, created_at,
          updated_at, summary, error
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          role = excluded.role,
          prompt = excluded.prompt,
          status = excluded.status,
          branch_name = excluded.branch_name,
          worktree_path = excluded.worktree_path,
          sandbox_mode = excluded.sandbox_mode,
          requested_sandbox_mode = excluded.requested_sandbox_mode,
          assigned_agent_id = excluded.assigned_agent_id,
          updated_at = excluded.updated_at,
          summary = excluded.summary,
          error = excluded.error
        `,
      )
      .run(
        mission.id,
        mission.workspaceId,
        mission.runtime,
        mission.role,
        mission.prompt,
        mission.status,
        mission.branchName,
        mission.worktreePath,
        mission.sandboxMode,
        mission.requestedSandboxMode,
        mission.assignedAgentId,
        mission.createdAt,
        mission.updatedAt,
        mission.summary ?? null,
        mission.error ?? null,
      );
    return mission;
  }

  listMissions(workspaceId?: string): Mission[] {
    const rows = (
      workspaceId
        ? this.db
            .prepare("SELECT * FROM missions WHERE workspace_id = ? ORDER BY created_at DESC")
            .all(workspaceId)
        : this.db.prepare("SELECT * FROM missions ORDER BY created_at DESC").all()
    ) as unknown as MissionRow[];
    return rows.map(toMission);
  }

  getMission(missionId: string): Mission | undefined {
    const row = this.db.prepare("SELECT * FROM missions WHERE id = ?").get(missionId) as MissionRow | undefined;
    return row ? toMission(row) : undefined;
  }

  updateMissionStatus(
    missionId: string,
    status: MissionStatus,
    updatedAt: string,
    extras: Pick<Partial<Mission>, "summary" | "error" | "sandboxMode"> = {},
  ): Mission | undefined {
    const existing = this.getMission(missionId);
    if (!existing) {
      return undefined;
    }
    const next: Mission = {
      ...existing,
      status,
      updatedAt,
      summary: extras.summary ?? existing.summary,
      error: extras.error ?? existing.error,
      sandboxMode: extras.sandboxMode ?? existing.sandboxMode,
    };
    return this.saveMission(next);
  }

  saveUnit(unit: AgentUnit): AgentUnit {
    this.db
      .prepare(
        `
        INSERT INTO agent_units (
          id, runtime, display_name, status, current_mission_id,
          role, position_x, position_y, position_z, activity_summary
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          runtime = excluded.runtime,
          role = excluded.role,
          display_name = excluded.display_name,
          status = excluded.status,
          current_mission_id = excluded.current_mission_id,
          position_x = excluded.position_x,
          position_y = excluded.position_y,
          position_z = excluded.position_z,
          activity_summary = excluded.activity_summary
        `,
      )
      .run(
        unit.id,
        unit.runtime,
        unit.displayName,
        unit.status,
        unit.currentMissionId ?? null,
        unit.role,
        unit.position.x,
        unit.position.y,
        unit.position.z,
        unit.activitySummary,
      );
    return unit;
  }

  listUnits(): AgentUnit[] {
    const rows = this.db.prepare("SELECT * FROM agent_units ORDER BY id").all() as unknown as UnitRow[];
    return rows.map((row) => ({
      id: row.id,
      runtime: row.runtime,
      role: row.role ?? "builder",
      displayName: row.display_name,
      status: row.status,
      currentMissionId: row.current_mission_id ?? undefined,
      position: {
        x: row.position_x,
        y: row.position_y,
        z: row.position_z,
      },
      activitySummary: row.activity_summary,
    }));
  }

  addEvent(event: MissionEvent): MissionEvent {
    this.db
      .prepare(
        `
        INSERT INTO mission_events (id, mission_id, type, level, message, created_at, metadata)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        `,
      )
      .run(
        event.id,
        event.missionId,
        event.type,
        event.level,
        event.message,
        event.createdAt,
        event.metadata ? JSON.stringify(event.metadata) : null,
      );
    return event;
  }

  listEvents(missionId: string, limit = 250): MissionEvent[] {
    const rows = this.db
      .prepare(
        `
        SELECT * FROM mission_events
        WHERE mission_id = ?
        ORDER BY created_at DESC
        LIMIT ?
        `,
      )
      .all(missionId, limit) as unknown as EventRow[];
    return rows.reverse().map((row) => ({
      id: row.id,
      missionId: row.mission_id,
      type: row.type,
      level: row.level,
      message: row.message,
      createdAt: row.created_at,
      metadata: row.metadata ? (JSON.parse(row.metadata) as Record<string, unknown>) : undefined,
    }));
  }

  private migrate(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS workspaces (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        root_path TEXT NOT NULL UNIQUE,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS missions (
        id TEXT PRIMARY KEY,
        workspace_id TEXT NOT NULL,
        runtime TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'builder',
        prompt TEXT NOT NULL,
        status TEXT NOT NULL,
        branch_name TEXT NOT NULL,
        worktree_path TEXT NOT NULL,
        sandbox_mode TEXT NOT NULL,
        requested_sandbox_mode TEXT NOT NULL,
        assigned_agent_id TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        summary TEXT,
        error TEXT,
        FOREIGN KEY(workspace_id) REFERENCES workspaces(id)
      );

      CREATE TABLE IF NOT EXISTS agent_units (
        id TEXT PRIMARY KEY,
        runtime TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'builder',
        display_name TEXT NOT NULL,
        status TEXT NOT NULL,
        current_mission_id TEXT,
        position_x REAL NOT NULL,
        position_y REAL NOT NULL,
        position_z REAL NOT NULL,
        activity_summary TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS mission_events (
        id TEXT PRIMARY KEY,
        mission_id TEXT NOT NULL,
        type TEXT NOT NULL,
        level TEXT NOT NULL,
        message TEXT NOT NULL,
        created_at TEXT NOT NULL,
        metadata TEXT,
        FOREIGN KEY(mission_id) REFERENCES missions(id)
      );
    `);
    this.ensureColumn("missions", "role", "TEXT NOT NULL DEFAULT 'builder'");
    this.ensureColumn("agent_units", "role", "TEXT NOT NULL DEFAULT 'builder'");
  }

  private ensureColumn(tableName: string, columnName: string, definition: string): void {
    const columns = this.db.prepare(`PRAGMA table_info(${tableName})`).all() as Array<{ name: string }>;
    if (!columns.some((column) => column.name === columnName)) {
      this.db.exec(`ALTER TABLE ${tableName} ADD COLUMN ${columnName} ${definition};`);
    }
  }
}

function toMission(row: MissionRow): Mission {
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    runtime: row.runtime,
    role: row.role ?? "builder",
    prompt: row.prompt,
    status: row.status,
    branchName: row.branch_name,
    worktreePath: row.worktree_path,
    sandboxMode: row.sandbox_mode,
    requestedSandboxMode: row.requested_sandbox_mode,
    assignedAgentId: row.assigned_agent_id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    summary: row.summary ?? undefined,
    error: row.error ?? undefined,
  };
}
