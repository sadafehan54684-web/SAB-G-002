import {
  EnemyMemoryState,
  PerceptionStimulusKind,
  TeammateMemorySlot,
} from './types';

const MAX_TRACKED_TEAMMATES = 4;
const LAST_KNOWN_EXPIRY_SEC = 18.0;
const GUNFIRE_EXPIRY_SEC = 12.0;

/**
 * Zero-allocation per-enemy tactical memory tracking:
 * - Player's last known position and time elapsed since direct visual contact
 * - Whether the player disappeared behind solid cover
 * - Last detected gunfire / suspicious sound origin and age
 * - Last known positions & alive/dead state of nearby teammates
 * - Under-fire pressure and teammate support callout cooldown
 */
export class EnemyMemorySystem {
  private readonly teammatePool: TeammateMemorySlot[] = [];
  private readonly state: EnemyMemoryState;
  private wasVisibleLastCheck = false;

  constructor() {
    for (let i = 0; i < MAX_TRACKED_TEAMMATES; i++) {
      this.teammatePool.push({
        id: '',
        x: 0,
        y: 0,
        z: 0,
        alive: true,
        lastObservedSecAgo: 0,
        knownDead: false,
        active: false,
      });
    }

    this.state = {
      hasLastKnownPlayer: false,
      lastKnownX: 0,
      lastKnownY: 0,
      lastKnownZ: 0,
      lastSeenElapsedSec: 999,
      disappearedBehindCover: false,
      hasGunfireLocation: false,
      lastGunfireX: 0,
      lastGunfireY: 0,
      lastGunfireZ: 0,
      lastGunfireElapsedSec: 999,
      lastStimulusKind: 'visual',
      suspicionLevel: 0,
      underFireTimer: 0,
      supportCooldownTimer: 0,
      lastSupportCallElapsedSec: 999,
      teammates: this.teammatePool,
    };
  }

  public reset(spawnX = 0, spawnY = 0, spawnZ = 0): void {
    this.wasVisibleLastCheck = false;
    this.state.hasLastKnownPlayer = false;
    this.state.lastKnownX = spawnX;
    this.state.lastKnownY = spawnY;
    this.state.lastKnownZ = spawnZ;
    this.state.lastSeenElapsedSec = 999;
    this.state.disappearedBehindCover = false;
    this.state.hasGunfireLocation = false;
    this.state.lastGunfireX = spawnX;
    this.state.lastGunfireY = spawnY;
    this.state.lastGunfireZ = spawnZ;
    this.state.lastGunfireElapsedSec = 999;
    this.state.lastStimulusKind = 'visual';
    this.state.suspicionLevel = 0;
    this.state.underFireTimer = 0;
    this.state.supportCooldownTimer = 0;
    this.state.lastSupportCallElapsedSec = 999;

    for (let i = 0; i < this.teammatePool.length; i++) {
      const slot = this.teammatePool[i];
      slot.id = '';
      slot.x = 0;
      slot.y = 0;
      slot.z = 0;
      slot.alive = true;
      slot.lastObservedSecAgo = 0;
      slot.knownDead = false;
      slot.active = false;
    }
  }

  public getState(): Readonly<EnemyMemoryState> {
    return this.state;
  }

  public tick(dt: number): void {
    if (this.state.hasLastKnownPlayer) {
      this.state.lastSeenElapsedSec += dt;
      if (this.state.lastSeenElapsedSec > LAST_KNOWN_EXPIRY_SEC) {
        this.state.hasLastKnownPlayer = false;
        this.state.disappearedBehindCover = false;
      }
    }

    if (this.state.hasGunfireLocation) {
      this.state.lastGunfireElapsedSec += dt;
      if (this.state.lastGunfireElapsedSec > GUNFIRE_EXPIRY_SEC) {
        this.state.hasGunfireLocation = false;
      }
    }

    if (this.state.underFireTimer > 0) {
      this.state.underFireTimer = Math.max(0, this.state.underFireTimer - dt);
    }
    if (this.state.supportCooldownTimer > 0) {
      this.state.supportCooldownTimer = Math.max(0, this.state.supportCooldownTimer - dt);
    }
    this.state.lastSupportCallElapsedSec += dt;

    // Gentle suspicion decay when no fresh stimuli occur
    if (!this.wasVisibleLastCheck && this.state.suspicionLevel > 0) {
      this.state.suspicionLevel = Math.max(0, this.state.suspicionLevel - dt * 0.08);
    }

    for (let i = 0; i < this.teammatePool.length; i++) {
      if (this.teammatePool[i].active) {
        this.teammatePool[i].lastObservedSecAgo += dt;
      }
    }
  }

  public recordVisualContact(x: number, y: number, z: number): void {
    this.wasVisibleLastCheck = true;
    this.state.hasLastKnownPlayer = true;
    this.state.lastKnownX = x;
    this.state.lastKnownY = y;
    this.state.lastKnownZ = z;
    this.state.lastSeenElapsedSec = 0;
    this.state.disappearedBehindCover = false;
    this.state.lastStimulusKind = 'visual';
    this.state.suspicionLevel = 1.0;
  }

  public recordVisualLost(blockedByObstacle: boolean): void {
    if (this.wasVisibleLastCheck && blockedByObstacle && this.state.hasLastKnownPlayer) {
      this.state.disappearedBehindCover = true;
    }
    this.wasVisibleLastCheck = false;
  }

  public recordGunfire(x: number, y: number, z: number, intensity = 0.85): void {
    this.state.hasGunfireLocation = true;
    this.state.lastGunfireX = x;
    this.state.lastGunfireY = y;
    this.state.lastGunfireZ = z;
    this.state.lastGunfireElapsedSec = 0;
    this.state.suspicionLevel = Math.min(1, Math.max(this.state.suspicionLevel, intensity));

    // Only overwrite lastKnownPlayer if we don't have very recent direct eye contact
    if (!this.wasVisibleLastCheck && this.state.lastSeenElapsedSec > 0.6) {
      this.state.hasLastKnownPlayer = true;
      this.state.lastKnownX = x;
      this.state.lastKnownY = y;
      this.state.lastKnownZ = z;
      this.state.lastStimulusKind = 'gunshot';
    }
  }

  public recordSuspiciousSound(
    kind: 'footstep' | 'ally_down' | 'ally_callout',
    x: number,
    y: number,
    z: number,
    suspicionBoost: number
  ): void {
    this.state.suspicionLevel = Math.min(
      1,
      Math.max(this.state.suspicionLevel, suspicionBoost)
    );

    if (!this.wasVisibleLastCheck && this.state.lastSeenElapsedSec > 0.75) {
      this.state.hasLastKnownPlayer = true;
      this.state.lastKnownX = x;
      this.state.lastKnownY = y;
      this.state.lastKnownZ = z;
      this.state.lastStimulusKind = kind;
      if (kind === 'ally_down') {
        this.state.disappearedBehindCover = false;
      }
    }
  }

  public recordIncomingDamage(
    approxThreatX: number,
    approxThreatY: number,
    approxThreatZ: number
  ): void {
    this.state.underFireTimer = 2.8;
    this.state.suspicionLevel = 1.0;
    if (!this.wasVisibleLastCheck && this.state.lastSeenElapsedSec > 0.45) {
      this.state.hasLastKnownPlayer = true;
      this.state.lastKnownX = approxThreatX;
      this.state.lastKnownY = approxThreatY;
      this.state.lastKnownZ = approxThreatZ;
      this.state.lastStimulusKind = 'damage';
    }
  }

  public recordSupportCallSent(cooldownSec = 9.0): void {
    this.state.supportCooldownTimer = cooldownSec;
    this.state.lastSupportCallElapsedSec = 0;
  }

  /**
   * Updates observed teammate memory slot.
   * Returns true ONLY on the transition where this teammate is newly spotted dead.
   */
  public recordTeammateObservation(
    allyId: string,
    x: number,
    y: number,
    z: number,
    alive: boolean
  ): boolean {
    let slot: TeammateMemorySlot | null = null;
    for (let i = 0; i < this.teammatePool.length; i++) {
      if (this.teammatePool[i].active && this.teammatePool[i].id === allyId) {
        slot = this.teammatePool[i];
        break;
      }
    }
    if (!slot) {
      for (let i = 0; i < this.teammatePool.length; i++) {
        if (!this.teammatePool[i].active) {
          slot = this.teammatePool[i];
          slot.active = true;
          slot.id = allyId;
          slot.knownDead = false;
          break;
        }
      }
    }
    if (!slot) return false;

    slot.x = x;
    slot.y = y;
    slot.z = z;
    slot.alive = alive;
    slot.lastObservedSecAgo = 0;

    if (!alive && !slot.knownDead) {
      slot.knownDead = true;
      return true;
    }
    if (alive) {
      slot.knownDead = false;
    }
    return false;
  }

  public clearPlayerMemory(): void {
    this.wasVisibleLastCheck = false;
    this.state.hasLastKnownPlayer = false;
    this.state.disappearedBehindCover = false;
    this.state.hasGunfireLocation = false;
    this.state.suspicionLevel = 0;
    this.state.underFireTimer = 0;
    this.state.lastStimulusKind = 'visual';
  }

  public getPrimaryInvestigationTarget(out: {
    x: number;
    y: number;
    z: number;
    kind: PerceptionStimulusKind;
  }): boolean {
    if (this.state.hasLastKnownPlayer) {
      out.x = this.state.lastKnownX;
      out.y = this.state.lastKnownY;
      out.z = this.state.lastKnownZ;
      out.kind = this.state.lastStimulusKind;
      return true;
    }
    if (this.state.hasGunfireLocation) {
      out.x = this.state.lastGunfireX;
      out.y = this.state.lastGunfireY;
      out.z = this.state.lastGunfireZ;
      out.kind = 'gunshot';
      return true;
    }
    return false;
  }
}
