/**
 * Ultra-lightweight Web Audio API SFX manager for weapon, mission cues, and footsteps.
 * Synthesizes short PCM AudioBuffers once on first user interaction (<160 KB RAM),
 * avoiding external audio fetch failures and per-shot DSP node overhead.
 */
export class WeaponAudioSystem {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private rifleShotBuffer: AudioBuffer | null = null;
  private suppressedShotBuffer: AudioBuffer | null = null;
  private emptyClickBuffer: AudioBuffer | null = null;
  private reloadBuffer: AudioBuffer | null = null;
  private cueToneBuffer: AudioBuffer | null = null;
  private footstepBuffer: AudioBuffer | null = null;
  private gestureAttached = false;
  private muted = false;

  public attachGestureUnlock(): void {
    if (typeof window === 'undefined' || this.gestureAttached) return;
    this.gestureAttached = true;
    window.addEventListener('pointerdown', this.handleFirstGesture, { passive: true });
    window.addEventListener('keydown', this.handleFirstGesture, { passive: true });
    window.addEventListener('touchstart', this.handleFirstGesture, { passive: true });
  }

  private detachGestureUnlock(): void {
    if (typeof window === 'undefined' || !this.gestureAttached) return;
    this.gestureAttached = false;
    window.removeEventListener('pointerdown', this.handleFirstGesture);
    window.removeEventListener('keydown', this.handleFirstGesture);
    window.removeEventListener('touchstart', this.handleFirstGesture);
  }

  private readonly handleFirstGesture = (): void => {
    this.unlock();
    if (this.ctx && this.ctx.state === 'running') {
      this.detachGestureUnlock();
    }
  };

  public unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return;

      try {
        this.ctx = new AudioCtx();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = 0.42;
        this.masterGain.connect(this.ctx.destination);
        this.bakeSoundBuffers();
      } catch {
        this.ctx = null;
      }
    }

    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx
        .resume()
        .then(() => {
          if (this.ctx?.state === 'running') {
            this.detachGestureUnlock();
          }
        })
        .catch(() => {});
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
  }

  public playFire(suppressed = false): void {
    this.unlock();
    const buf = suppressed ? this.suppressedShotBuffer : this.rifleShotBuffer;
    // Slight natural pitch variation without creating filter nodes
    this.playBuffer(buf, suppressed ? 0.55 : 0.85, 0.96 + Math.random() * 0.08);
  }

  public playEmptyClick(): void {
    this.unlock();
    this.playBuffer(this.emptyClickBuffer, 0.6, 1.0);
  }

  public playReload(): void {
    this.unlock();
    this.playBuffer(this.reloadBuffer, 0.65, 1.0);
  }

  public playFootstep(
    isSprinting: boolean,
    isCrouching: boolean,
    isInsideBuilding: boolean
  ): void {
    if (this.muted || !this.ctx || !this.masterGain || !this.footstepBuffer) return;
    if (this.ctx.state !== 'running') return;
    const baseVol = isCrouching ? 0.09 : isSprinting ? 0.22 : 0.16;
    const surfaceRate = isInsideBuilding ? 1.12 : 0.92;
    this.playBuffer(
      this.footstepBuffer,
      baseVol,
      surfaceRate + (Math.random() - 0.5) * 0.12
    );
  }

  public playEnemyFire(distanceMeters: number): void {
    if (this.muted || !this.ctx || !this.masterGain || this.ctx.state !== 'running') {
      return;
    }
    if (distanceMeters > 42) return;
    const attenuation = Math.max(0.08, 1 - distanceMeters / 42);
    this.playBuffer(
      this.rifleShotBuffer,
      0.52 * attenuation,
      0.89 + Math.random() * 0.08
    );
  }

  public playMissionBriefingCue(): void {
    this.unlock();
    this.playToneSequence([660, 880], [0.06, 0.09], 0.16);
  }

  public playObjectiveUpdateCue(): void {
    this.playToneSequence([740, 988], [0.055, 0.08], 0.15);
  }

  public playHostageRescuedCue(): void {
    this.playToneSequence([587, 784, 988], [0.06, 0.07, 0.11], 0.18);
  }

  public playExtractionConfirmedCue(): void {
    this.playToneSequence([659, 880, 1175], [0.07, 0.08, 0.13], 0.19);
  }

  public playMissionSuccessCue(): void {
    this.playToneSequence([523, 659, 784, 1046], [0.08, 0.08, 0.09, 0.18], 0.2);
  }

  public playMissionFailedCue(): void {
    this.playToneSequence([370, 294, 220], [0.1, 0.12, 0.22], 0.2);
  }

  public playHealUse(): void {
    this.unlock();
    this.playToneSequence([523, 659], [0.07, 0.11], 0.16);
  }

  public playHealComplete(): void {
    this.playToneSequence([659, 880, 1046], [0.06, 0.07, 0.12], 0.17);
  }

  public playPickupCue(): void {
    this.playToneSequence([784, 1046], [0.05, 0.09], 0.15);
  }

  public playEnemyHealCue(distanceMeters: number): void {
    if (distanceMeters > 30) return;
    const attenuation = Math.max(0.05, 1 - distanceMeters / 30);
    this.playToneSequence([440, 392], [0.08, 0.1], 0.12 * attenuation);
  }

  private playToneSequence(
    freqs: number[],
    durations: number[],
    volume: number
  ): void {
    if (this.muted || !this.ctx || !this.masterGain || !this.cueToneBuffer) return;

    const trigger = () => {
      if (this.muted || !this.ctx || !this.masterGain || !this.cueToneBuffer) return;
      if (this.ctx.state !== 'running') return;

      let offset = this.ctx.currentTime + 0.01;
      for (let i = 0; i < freqs.length; i++) {
        const dur = durations[i] ?? 0.08;
        const src = this.ctx.createBufferSource();
        src.buffer = this.cueToneBuffer;
        src.playbackRate.value = freqs[i] / 440;

        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(0.001, offset);
        gain.gain.linearRampToValueAtTime(volume, offset + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.001, offset + dur);

        src.connect(gain);
        gain.connect(this.masterGain);
        src.start(offset);
        src.stop(offset + dur + 0.02);
        offset += dur * 0.92;
      }
    };

    if (this.ctx.state === 'running') {
      trigger();
    } else if (this.ctx.state === 'suspended') {
      void this.ctx.resume().then(trigger).catch(() => {});
    }
  }

  private playBuffer(
    buffer: AudioBuffer | null,
    volume: number,
    playbackRate: number
  ): void {
    if (this.muted || !this.ctx || !this.masterGain || !buffer) return;

    const dispatch = () => {
      if (this.muted || !this.ctx || !this.masterGain) return;
      if (this.ctx.state !== 'running') return;

      const src = this.ctx.createBufferSource();
      src.buffer = buffer;
      src.playbackRate.value = playbackRate;

      if (Math.abs(volume - 1) > 0.02) {
        const gain = this.ctx.createGain();
        gain.gain.value = volume;
        src.connect(gain);
        gain.connect(this.masterGain);
      } else {
        src.connect(this.masterGain);
      }

      src.start();
    };

    if (this.ctx.state === 'running') {
      dispatch();
    } else if (this.ctx.state === 'suspended') {
      void this.ctx.resume().then(dispatch).catch(() => {});
    }
  }

  private bakeSoundBuffers(): void {
    if (!this.ctx) return;
    const sr = Math.min(this.ctx.sampleRate, 22050);

    // 1. Assault Rifle Crack (0.14s): sharp transient punch + filtered noise tail
    const shotLen = Math.floor(sr * 0.14);
    const shotBuf = this.ctx.createBuffer(1, shotLen, sr);
    const shotData = shotBuf.getChannelData(0);
    let lp = 0;
    for (let i = 0; i < shotLen; i++) {
      const t = i / sr;
      const punch = Math.sin(2 * Math.PI * (185 - t * 900) * t) * Math.exp(-t * 48);
      const noise = (Math.random() * 2 - 1) * Math.exp(-t * 28);
      lp = lp * 0.55 + noise * 0.45;
      const crack = i < sr * 0.014 ? (Math.random() * 2 - 1) * 0.8 : 0;
      shotData[i] = Math.max(-0.95, Math.min(0.95, punch * 0.75 + lp * 0.65 + crack));
    }
    this.rifleShotBuffer = shotBuf;

    // 2. Optional Suppressed Profile (0.10s): damped low thump + air puff
    const supLen = Math.floor(sr * 0.1);
    const supBuf = this.ctx.createBuffer(1, supLen, sr);
    const supData = supBuf.getChannelData(0);
    lp = 0;
    for (let i = 0; i < supLen; i++) {
      const t = i / sr;
      const thump = Math.sin(2 * Math.PI * (140 - t * 700) * t) * Math.exp(-t * 55);
      const air = (Math.random() * 2 - 1) * Math.exp(-t * 42);
      lp = lp * 0.8 + air * 0.2;
      supData[i] = Math.max(-0.8, Math.min(0.8, thump * 0.55 + lp * 0.4));
    }
    this.suppressedShotBuffer = supBuf;

    // 3. Empty Magazine Metallic Click (0.045s)
    const clickLen = Math.floor(sr * 0.045);
    const clickBuf = this.ctx.createBuffer(1, clickLen, sr);
    const clickData = clickBuf.getChannelData(0);
    for (let i = 0; i < clickLen; i++) {
      const t = i / sr;
      const ping =
        Math.sin(2 * Math.PI * 1950 * t) * 0.45 +
        Math.sin(2 * Math.PI * 3100 * t) * 0.3;
      clickData[i] = ping * Math.exp(-t * 115);
    }
    this.emptyClickBuffer = clickBuf;

    // 4. Tactical Magazine Click & Latch Cue (0.32s)
    const relLen = Math.floor(sr * 0.32);
    const relBuf = this.ctx.createBuffer(1, relLen, sr);
    const relData = relBuf.getChannelData(0);
    for (let i = 0; i < relLen; i++) {
      const t = i / sr;
      let sample = 0;
      // Initial mag release click (0.00 - 0.05s)
      if (t < 0.05) {
        sample +=
          (Math.sin(2 * Math.PI * 1250 * t) * 0.5 + (Math.random() * 2 - 1) * 0.25) *
          Math.exp(-t * 90);
      }
      // Mechanical slide/latch snap (0.17 - 0.25s)
      if (t >= 0.17) {
        const dt2 = t - 0.17;
        sample +=
          (Math.sin(2 * Math.PI * 920 * dt2) * 0.55 + (Math.random() * 2 - 1) * 0.3) *
          Math.exp(-dt2 * 70);
      }
      relData[i] = Math.max(-0.85, Math.min(0.85, sample));
    }
    this.reloadBuffer = relBuf;

    // 5. Base 440Hz Tactical Cue Carrier (0.28s) pitch-shifted per cue
    const cueLen = Math.floor(sr * 0.28);
    const cueBuf = this.ctx.createBuffer(1, cueLen, sr);
    const cueData = cueBuf.getChannelData(0);
    for (let i = 0; i < cueLen; i++) {
      const t = i / sr;
      cueData[i] =
        Math.sin(2 * Math.PI * 440 * t) * 0.72 +
        Math.sin(2 * Math.PI * 880 * t) * 0.18;
    }
    this.cueToneBuffer = cueBuf;

    // 6. Tactical Boot Footstep Thud + Grit Scuff (0.065s, ~2.8KB RAM)
    const stepLen = Math.floor(sr * 0.065);
    const stepBuf = this.ctx.createBuffer(1, stepLen, sr);
    const stepData = stepBuf.getChannelData(0);
    lp = 0;
    for (let i = 0; i < stepLen; i++) {
      const t = i / sr;
      const heel = Math.sin(2 * Math.PI * (96 - t * 380) * t) * Math.exp(-t * 58);
      const grit = (Math.random() * 2 - 1) * Math.exp(-t * 48);
      lp = lp * 0.72 + grit * 0.28;
      stepData[i] = Math.max(-0.8, Math.min(0.8, heel * 0.72 + lp * 0.42));
    }
    this.footstepBuffer = stepBuf;
  }

  public dispose(): void {
    this.detachGestureUnlock();
    this.rifleShotBuffer = null;
    this.suppressedShotBuffer = null;
    this.emptyClickBuffer = null;
    this.reloadBuffer = null;
    this.cueToneBuffer = null;
    this.footstepBuffer = null;
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    this.masterGain = null;
  }
}
