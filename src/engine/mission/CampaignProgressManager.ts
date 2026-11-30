import { MissionConfig } from './types';

const CAMPAIGN_STORAGE_KEY = 'sabg_campaign_progress_v1';

export interface CampaignProgressSnapshot {
  completedMissionIds: readonly string[];
  unlockedMissionIds: readonly string[];
}

interface StoredCampaignData {
  version: number;
  completedMissionIds: string[];
}

/**
 * Sequential Campaign Progression Manager:
 * - Mission 1 (index 0) is unlocked by default.
 * - Mission N (index > 0) unlocks ONLY when Mission N-1 has been completed.
 * - Persists completed missions in localStorage; replaying completed missions
 *   never resets progress, and failed missions never unlock subsequent missions.
 */
export class CampaignProgressManager {
  private completedIds: Set<string>;
  private readonly listeners = new Set<(snapshot: CampaignProgressSnapshot) => void>();
  private readonly missions: readonly MissionConfig[];

  constructor(missions: readonly MissionConfig[]) {
    this.missions = missions;
    this.completedIds = this.loadCompletedIds();
  }

  private loadCompletedIds(): Set<string> {
    const validIds = new Set(this.missions.map((m) => m.id));
    const result = new Set<string>();
    try {
      const raw = window.localStorage.getItem(CAMPAIGN_STORAGE_KEY);
      if (!raw) return result;
      const parsed = JSON.parse(raw) as Partial<StoredCampaignData>;
      if (Array.isArray(parsed.completedMissionIds)) {
        for (let i = 0; i < parsed.completedMissionIds.length; i++) {
          const id = parsed.completedMissionIds[i];
          if (typeof id === 'string' && validIds.has(id)) {
            result.add(id);
          }
        }
      }
    } catch {
      // Ignore storage read errors in restricted browsers
    }
    return result;
  }

  private persist(): void {
    try {
      const payload: StoredCampaignData = {
        version: 1,
        completedMissionIds: Array.from(this.completedIds),
      };
      window.localStorage.setItem(CAMPAIGN_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage write errors in private/restricted browsers
    }
  }

  public isMissionCompleted(missionId: string): boolean {
    return this.completedIds.has(missionId);
  }

  public isMissionUnlocked(missionId: string): boolean {
    const index = this.missions.findIndex((m) => m.id === missionId);
    if (index === -1) return false;
    if (index === 0) return true;
    const prevMission = this.missions[index - 1];
    return this.completedIds.has(prevMission.id);
  }

  public getUnlockRequirement(missionId: string): string | null {
    const index = this.missions.findIndex((m) => m.id === missionId);
    if (index <= 0) return null;
    if (this.isMissionUnlocked(missionId)) return null;
    const prevMission = this.missions[index - 1];
    return `Complete Mission ${prevMission.briefing.missionNumber}: ${prevMission.briefing.missionName} to unlock`;
  }

  public getHighestUnlockedMissionId(): string {
    let highest = this.missions[0]?.id ?? '';
    for (let i = 0; i < this.missions.length; i++) {
      if (this.isMissionUnlocked(this.missions[i].id)) {
        highest = this.missions[i].id;
      } else {
        break;
      }
    }
    return highest;
  }

  public resolveSelectableMissionId(requestedId: string): string {
    if (this.isMissionUnlocked(requestedId)) {
      return requestedId;
    }
    return this.getHighestUnlockedMissionId();
  }

  /**
   * Monotonically marks a mission as completed. Replaying an already completed
   * mission does not erase prior completions or later unlocks.
   */
  public markMissionCompleted(missionId: string): boolean {
    const exists = this.missions.some((m) => m.id === missionId);
    if (!exists) return false;
    if (this.completedIds.has(missionId)) {
      return false;
    }
    this.completedIds.add(missionId);
    this.persist();
    this.notify();
    return true;
  }

  public getSnapshot(): CampaignProgressSnapshot {
    const completedMissionIds: string[] = [];
    const unlockedMissionIds: string[] = [];
    for (let i = 0; i < this.missions.length; i++) {
      const id = this.missions[i].id;
      if (this.completedIds.has(id)) {
        completedMissionIds.push(id);
      }
      if (this.isMissionUnlocked(id)) {
        unlockedMissionIds.push(id);
      }
    }
    return {
      completedMissionIds,
      unlockedMissionIds,
    };
  }

  public subscribe(listener: (snapshot: CampaignProgressSnapshot) => void): () => void {
    this.listeners.add(listener);
    listener(this.getSnapshot());
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify(): void {
    const snap = this.getSnapshot();
    this.listeners.forEach((cb) => cb(snap));
  }
}
