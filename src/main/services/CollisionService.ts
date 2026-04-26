import type { Collision, FileChange, Mission } from "@shared/contracts";

export class CollisionService {
  detect(activeMissions: Mission[], changesByMission: Map<string, FileChange[]>): Collision[] {
    const owners = new Map<string, string[]>();
    const activeIds = new Set(
      activeMissions
        .filter((mission) => ["preparing", "running", "blocked", "review"].includes(mission.status))
        .map((mission) => mission.id),
    );

    for (const [missionId, changes] of changesByMission.entries()) {
      if (!activeIds.has(missionId)) {
        continue;
      }
      for (const change of changes) {
        const list = owners.get(change.path) ?? [];
        list.push(missionId);
        owners.set(change.path, list);
      }
    }

    return [...owners.entries()]
      .filter(([, missionIds]) => missionIds.length > 1)
      .map(([path, missionIds]) => ({
        path,
        missionIds,
        severity: missionIds.length > 2 ? "conflict" : "watch",
      }));
  }
}
