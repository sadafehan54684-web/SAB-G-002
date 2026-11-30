import {
  MissionObjectiveDefinition,
  MissionObjectiveId,
  MissionObjectiveState,
} from './types';

export interface ObjectiveProgressEvents {
  helicopterDeployed: boolean;
  lzSecured: boolean;
  territoryAdvanced: boolean;
  forestDeployed: boolean;
  facilityReached: boolean;
  infiltrated: boolean;
  enemiesNeutralized: number;
  enemiesTotal: number;
  hostageLocated: boolean;
  escortsRescued: number;
  escortsTotal: number;
  hostageRescued: boolean;
  intelRoomReached: boolean;
  intelDownloadProgress: number;
  intelRecovered: boolean;
  extractionReached: boolean;
  extractionCompleted: boolean;
}

/**
 * Reusable sequential, event-driven MissionObjectiveManager.
 * Supports Mission 1 (Hostage Rescue), Mission 2 (Multi-Soldier Extraction),
 * and Mission 3 (Mountain Forest Intel Recovery).
 */
export class MissionObjectiveManager {
  private readonly definitions: readonly MissionObjectiveDefinition[];
  private readonly states: MissionObjectiveState[];
  private readonly locateBeforeEliminate: boolean;
  private readonly requiresEscorts: boolean;
  private activeIndex = 0;

  private readonly progress: ObjectiveProgressEvents = {
    helicopterDeployed: false,
    lzSecured: false,
    territoryAdvanced: false,
    forestDeployed: false,
    facilityReached: false,
    infiltrated: false,
    enemiesNeutralized: 0,
    enemiesTotal: 3,
    hostageLocated: false,
    escortsRescued: 0,
    escortsTotal: 1,
    hostageRescued: false,
    intelRoomReached: false,
    intelDownloadProgress: 0,
    intelRecovered: false,
    extractionReached: false,
    extractionCompleted: false,
  };

  constructor(
    definitions: readonly MissionObjectiveDefinition[],
    totalEnemies: number,
    totalEscorts = 1,
    locateBeforeEliminate = false,
    requiresEscorts = true
  ) {
    this.definitions = definitions;
    this.locateBeforeEliminate = locateBeforeEliminate;
    this.requiresEscorts = requiresEscorts;
    this.progress.enemiesTotal = totalEnemies;
    this.progress.escortsTotal = requiresEscorts ? Math.max(1, totalEscorts) : 0;
    this.states = definitions.map((def, idx) => ({
      id: def.id,
      stepNumber: def.stepNumber,
      title: def.title,
      description: def.description,
      completed: false,
      active: idx === 0,
      progressText: undefined,
    }));
    this.syncProgressLabels();
  }

  public reset(totalEnemies: number, totalEscorts = this.progress.escortsTotal): void {
    this.activeIndex = 0;
    this.progress.helicopterDeployed = false;
    this.progress.lzSecured = false;
    this.progress.territoryAdvanced = false;
    this.progress.forestDeployed = false;
    this.progress.facilityReached = false;
    this.progress.infiltrated = false;
    this.progress.enemiesNeutralized = 0;
    this.progress.enemiesTotal = totalEnemies;
    this.progress.hostageLocated = false;
    this.progress.escortsRescued = 0;
    this.progress.escortsTotal = this.requiresEscorts ? Math.max(1, totalEscorts) : 0;
    this.progress.hostageRescued = false;
    this.progress.intelRoomReached = false;
    this.progress.intelDownloadProgress = 0;
    this.progress.intelRecovered = false;
    this.progress.extractionReached = false;
    this.progress.extractionCompleted = false;

    for (let i = 0; i < this.states.length; i++) {
      this.states[i].completed = false;
      this.states[i].active = i === 0;
      this.states[i].progressText = undefined;
    }
    this.syncProgressLabels();
  }

  public getActiveObjectiveId(): MissionObjectiveId | null {
    return this.states[this.activeIndex]?.id ?? null;
  }

  public getActiveIndex(): number {
    return this.activeIndex;
  }

  public getObjectivesSnapshot(): MissionObjectiveState[] {
    return this.states.map((s) => ({ ...s }));
  }

  public isReadyForHostageRescue(): boolean {
    if (!this.requiresEscorts) return false;
    const activeId = this.getActiveObjectiveId();
    if (this.locateBeforeEliminate) {
      return activeId === MissionObjectiveId.RESCUE_HOSTAGE;
    }
    return (
      activeId === MissionObjectiveId.LOCATE_HOSTAGE ||
      activeId === MissionObjectiveId.RESCUE_HOSTAGE
    );
  }

  public isReadyForIntelRecovery(): boolean {
    if (this.requiresEscorts) return false;
    const activeId = this.getActiveObjectiveId();
    return activeId === MissionObjectiveId.RECOVER_INTEL;
  }

  public isReadyForExtraction(): boolean {
    const activeId = this.getActiveObjectiveId();
    return (
      activeId === MissionObjectiveId.REACH_EXTRACTION ||
      activeId === MissionObjectiveId.DEFEND_EXTRACTION ||
      activeId === MissionObjectiveId.OPERATION_COMPLETE
    );
  }

  public isAllComplete(): boolean {
    return this.progress.extractionCompleted;
  }

  /**
   * Processes discrete mission facts and returns true if any objective state or
   * progress text changed (enabling strictly event-driven HUD updates).
   */
  public applyFacts(facts: Partial<ObjectiveProgressEvents>): boolean {
    let dirty = false;

    if (
      facts.helicopterDeployed !== undefined &&
      facts.helicopterDeployed !== this.progress.helicopterDeployed
    ) {
      this.progress.helicopterDeployed = facts.helicopterDeployed;
      dirty = true;
    }
    if (
      facts.lzSecured !== undefined &&
      facts.lzSecured !== this.progress.lzSecured
    ) {
      this.progress.lzSecured = facts.lzSecured;
      dirty = true;
    }
    if (
      facts.territoryAdvanced !== undefined &&
      facts.territoryAdvanced !== this.progress.territoryAdvanced
    ) {
      this.progress.territoryAdvanced = facts.territoryAdvanced;
      dirty = true;
    }
    if (facts.forestDeployed !== undefined && facts.forestDeployed !== this.progress.forestDeployed) {
      this.progress.forestDeployed = facts.forestDeployed;
      dirty = true;
    }
    if (facts.facilityReached !== undefined && facts.facilityReached !== this.progress.facilityReached) {
      this.progress.facilityReached = facts.facilityReached;
      dirty = true;
    }
    if (facts.infiltrated !== undefined && facts.infiltrated !== this.progress.infiltrated) {
      this.progress.infiltrated = facts.infiltrated;
      dirty = true;
    }
    if (
      facts.enemiesNeutralized !== undefined &&
      facts.enemiesNeutralized !== this.progress.enemiesNeutralized
    ) {
      this.progress.enemiesNeutralized = facts.enemiesNeutralized;
      dirty = true;
    }

    if (facts.hostageLocated !== undefined && facts.hostageLocated && !this.progress.hostageLocated) {
      const hasDeployOrInfil =
        this.progress.infiltrated || this.progress.territoryAdvanced;
      const canLocate = this.locateBeforeEliminate
        ? hasDeployOrInfil
        : hasDeployOrInfil &&
          this.progress.enemiesNeutralized >= this.progress.enemiesTotal;
      if (canLocate) {
        this.progress.hostageLocated = true;
        dirty = true;
      }
    }

    if (
      this.requiresEscorts &&
      facts.escortsRescued !== undefined &&
      facts.escortsRescued > this.progress.escortsRescued
    ) {
      const canRescue =
        (this.progress.infiltrated || this.progress.territoryAdvanced) &&
        this.progress.hostageLocated &&
        this.progress.enemiesNeutralized >= this.progress.enemiesTotal;
      if (canRescue) {
        this.progress.escortsRescued = Math.min(
          this.progress.escortsTotal,
          facts.escortsRescued
        );
        if (this.progress.escortsRescued >= this.progress.escortsTotal) {
          this.progress.hostageRescued = true;
        }
        dirty = true;
      }
    }

    if (
      this.requiresEscorts &&
      facts.hostageRescued !== undefined &&
      facts.hostageRescued &&
      !this.progress.hostageRescued
    ) {
      if (
        (this.progress.infiltrated || this.progress.territoryAdvanced) &&
        this.progress.enemiesNeutralized >= this.progress.enemiesTotal &&
        this.progress.hostageLocated
      ) {
        this.progress.escortsRescued = this.progress.escortsTotal;
        this.progress.hostageRescued = true;
        dirty = true;
      }
    }

    if (
      facts.intelRoomReached !== undefined &&
      facts.intelRoomReached &&
      !this.progress.intelRoomReached
    ) {
      if (
        this.progress.infiltrated &&
        this.progress.enemiesNeutralized >= this.progress.enemiesTotal
      ) {
        this.progress.intelRoomReached = true;
        dirty = true;
      }
    }

    if (facts.intelDownloadProgress !== undefined) {
      const prevPct = Math.round(this.progress.intelDownloadProgress * 100);
      const nextPct = Math.round(facts.intelDownloadProgress * 100);
      if (prevPct !== nextPct) {
        this.progress.intelDownloadProgress = facts.intelDownloadProgress;
        dirty = true;
      }
    }

    if (
      facts.intelRecovered !== undefined &&
      facts.intelRecovered &&
      !this.progress.intelRecovered
    ) {
      if (this.progress.intelRoomReached) {
        this.progress.intelDownloadProgress = 1;
        this.progress.intelRecovered = true;
        dirty = true;
      }
    }

    const coreGoalComplete = this.requiresEscorts
      ? this.progress.hostageRescued
      : this.progress.intelRecovered;

    if (
      facts.extractionReached !== undefined &&
      facts.extractionReached &&
      !this.progress.extractionReached
    ) {
      if (coreGoalComplete) {
        this.progress.extractionReached = true;
        dirty = true;
      }
    }

    if (
      facts.extractionCompleted !== undefined &&
      facts.extractionCompleted &&
      !this.progress.extractionCompleted
    ) {
      if (coreGoalComplete) {
        this.progress.extractionReached = true;
        this.progress.extractionCompleted = true;
        dirty = true;
      }
    }

    if (!dirty) return false;

    // Advance sequentially, never allowing out-of-order completion
    while (this.activeIndex < this.states.length) {
      const current = this.states[this.activeIndex];
      const satisfied = this.isObjectiveSatisfied(current.id);
      if (!satisfied) break;

      current.completed = true;
      current.active = false;
      this.activeIndex++;
    }

    if (this.activeIndex < this.states.length) {
      this.states[this.activeIndex].active = true;
    }

    this.syncProgressLabels();
    return true;
  }

  private isObjectiveSatisfied(id: MissionObjectiveId): boolean {
    switch (id) {
      case MissionObjectiveId.DEPLOY_HELICOPTER:
        return this.progress.helicopterDeployed;
      case MissionObjectiveId.SECURE_LZ:
        return this.progress.lzSecured;
      case MissionObjectiveId.ADVANCE_TERRITORY:
        return this.progress.territoryAdvanced;
      case MissionObjectiveId.DEPLOY_FOREST:
        return this.progress.forestDeployed;
      case MissionObjectiveId.REACH_FACILITY:
        return this.progress.facilityReached;
      case MissionObjectiveId.INFILTRATE:
        return this.progress.infiltrated;
      case MissionObjectiveId.ELIMINATE_THREAT:
        return this.progress.enemiesNeutralized >= this.progress.enemiesTotal;
      case MissionObjectiveId.LOCATE_HOSTAGE:
        return this.progress.hostageLocated;
      case MissionObjectiveId.RESCUE_HOSTAGE:
        return this.progress.hostageRescued;
      case MissionObjectiveId.REACH_INTEL_ROOM:
        return this.progress.intelRoomReached;
      case MissionObjectiveId.RECOVER_INTEL:
        return this.progress.intelRecovered;
      case MissionObjectiveId.REACH_EXTRACTION:
        return this.progress.extractionReached || this.progress.extractionCompleted;
      case MissionObjectiveId.DEFEND_EXTRACTION:
        return (
          this.progress.extractionReached &&
          (this.progress.extractionCompleted ||
            this.states.some((s) => s.id === MissionObjectiveId.OPERATION_COMPLETE))
            ? this.progress.extractionCompleted || this.activeIndex > this.states.findIndex((s) => s.id === MissionObjectiveId.DEFEND_EXTRACTION)
            : this.progress.extractionCompleted
        );
      case MissionObjectiveId.OPERATION_COMPLETE:
        return this.progress.extractionCompleted;
      default:
        return false;
    }
  }

  public advancePastDefendForBoarding(): boolean {
    const active = this.getActiveObjectiveId();
    if (active !== MissionObjectiveId.DEFEND_EXTRACTION) return false;
    const current = this.states[this.activeIndex];
    if (!current) return false;
    current.completed = true;
    current.active = false;
    this.activeIndex++;
    if (this.activeIndex < this.states.length) {
      this.states[this.activeIndex].active = true;
    }
    this.syncProgressLabels();
    return true;
  }

  private syncProgressLabels(): void {
    for (let i = 0; i < this.states.length; i++) {
      const item = this.states[i];
      if (item.id === MissionObjectiveId.SECURE_LZ) {
        const lzKilled = Math.min(4, this.progress.enemiesNeutralized);
        item.progressText = item.completed ? 'Done' : `${lzKilled}/4`;
      } else if (item.id === MissionObjectiveId.ELIMINATE_THREAT) {
        item.progressText = `${this.progress.enemiesNeutralized}/${this.progress.enemiesTotal}`;
      } else if (item.id === MissionObjectiveId.RESCUE_HOSTAGE && this.progress.escortsTotal > 1) {
        item.progressText = `${this.progress.escortsRescued}/${this.progress.escortsTotal}`;
      } else if (
        item.id === MissionObjectiveId.RECOVER_INTEL &&
        !item.completed &&
        this.progress.intelDownloadProgress > 0.01
      ) {
        item.progressText = `${Math.round(this.progress.intelDownloadProgress * 100)}%`;
      } else if (item.completed) {
        item.progressText = 'Done';
      } else {
        item.progressText = undefined;
      }
    }
  }

  public getDefinitions(): readonly MissionObjectiveDefinition[] {
    return this.definitions;
  }
}
