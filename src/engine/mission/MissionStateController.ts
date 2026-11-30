import { MissionLifecycleState } from './types';

/**
 * Authoritative mission lifecycle & timer state controller.
 * Manages BRIEFING -> ACTIVE <-> PAUSED -> COMPLETED | FAILED transitions
 * cleanly and freezes elapsed timers whenever gameplay is paused or ended.
 */
export class MissionStateController {
  private state: MissionLifecycleState = MissionLifecycleState.BRIEFING;
  private prePauseState: MissionLifecycleState = MissionLifecycleState.ACTIVE;
  private elapsedSec = 0;
  private failureReason: string | null = null;

  public getState(): MissionLifecycleState {
    return this.state;
  }

  public getElapsedSec(): number {
    return this.elapsedSec;
  }

  public getFailureReason(): string | null {
    return this.failureReason;
  }

  public isCombatAndAiAllowed(): boolean {
    return this.state === MissionLifecycleState.ACTIVE;
  }

  public resetToBriefing(): void {
    this.state = MissionLifecycleState.BRIEFING;
    this.prePauseState = MissionLifecycleState.ACTIVE;
    this.elapsedSec = 0;
    this.failureReason = null;
  }

  public startMission(): void {
    this.state = MissionLifecycleState.ACTIVE;
    this.prePauseState = MissionLifecycleState.ACTIVE;
    this.elapsedSec = 0;
    this.failureReason = null;
  }

  public pause(): void {
    if (this.state === MissionLifecycleState.ACTIVE) {
      this.prePauseState = this.state;
      this.state = MissionLifecycleState.PAUSED;
    }
  }

  public resume(): void {
    if (this.state === MissionLifecycleState.PAUSED) {
      this.state = this.prePauseState;
    }
  }

  public complete(): boolean {
    if (
      this.state === MissionLifecycleState.COMPLETED ||
      this.state === MissionLifecycleState.FAILED
    ) {
      return false;
    }
    this.state = MissionLifecycleState.COMPLETED;
    return true;
  }

  public fail(reason: string): boolean {
    if (
      this.state === MissionLifecycleState.COMPLETED ||
      this.state === MissionLifecycleState.FAILED
    ) {
      return false;
    }
    this.state = MissionLifecycleState.FAILED;
    this.failureReason = reason;
    return true;
  }

  public advanceTimer(dt: number): void {
    if (this.state === MissionLifecycleState.ACTIVE) {
      this.elapsedSec += dt;
    }
  }
}
