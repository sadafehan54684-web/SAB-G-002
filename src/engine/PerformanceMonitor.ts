import * as THREE from 'three';
import { PerformanceSnapshot } from './types';

interface PerformanceWithMemory extends Performance {
  memory?: {
    usedJSHeapSize: number;
    totalJSHeapSize: number;
    jsHeapSizeLimit: number;
  };
}

const SAMPLE_WINDOW = 60;
const PUBLISH_INTERVAL_MS = 500;
const BYTES_PER_MB = 1024 * 1024;

/**
 * Lightweight performance monitor.
 * Records frame timings into a pre-allocated Float32Array and only computes
 * summary metrics + emits UI snapshots every 500ms to avoid per-frame overhead.
 */
export class PerformanceMonitor {
  private readonly frameSamples = new Float32Array(SAMPLE_WINDOW);
  private sampleIndex = 0;
  private sampleCount = 0;
  private lastPublishTime = 0;

  private isSoftwareRenderer = false;
  private effectivePixelRatio = 1;
  private resolutionScale = 1;
  private renderWidth = 0;
  private renderHeight = 0;
  private contextAntialias = false;
  private shadowsActive = false;
  private environmentActive = false;

  private readonly snapshot: PerformanceSnapshot = {
    fps: 0,
    avgFps: 0,
    minFps: 0,
    frameTimeMs: 0,
    drawCalls: 0,
    triangles: 0,
    geometries: 0,
    textures: 0,
    programs: 0,
    memoryUsedMB: null,
    memoryLimitMB: null,
    memorySupported: false,
    renderWidth: 0,
    renderHeight: 0,
    effectivePixelRatio: 1,
    resolutionScale: 1,
    isSoftwareRenderer: false,
    contextAntialias: false,
    shadowsActive: false,
    environmentActive: false,
  };

  public setRendererMetadata(
    isSoftwareRenderer: boolean,
    effectivePixelRatio: number,
    resolutionScale: number,
    renderWidth: number,
    renderHeight: number,
    contextAntialias: boolean,
    shadowsActive: boolean,
    environmentActive: boolean
  ): void {
    this.isSoftwareRenderer = isSoftwareRenderer;
    this.effectivePixelRatio = effectivePixelRatio;
    this.resolutionScale = resolutionScale;
    this.renderWidth = renderWidth;
    this.renderHeight = renderHeight;
    this.contextAntialias = contextAntialias;
    this.shadowsActive = shadowsActive;
    this.environmentActive = environmentActive;
  }

  public reset(): void {
    this.frameSamples.fill(0);
    this.sampleIndex = 0;
    this.sampleCount = 0;
    this.lastPublishTime = 0;
  }

  /**
   * Call once per rendered frame. Returns a snapshot copy ONLY when the
   * publish interval has elapsed; otherwise returns null to avoid UI churn.
   */
  public recordFrame(
    deltaMs: number,
    nowMs: number,
    renderer: THREE.WebGLRenderer
  ): PerformanceSnapshot | null {
    const clampedMs = deltaMs > 0 && deltaMs < 1000 ? deltaMs : 16.67;
    this.frameSamples[this.sampleIndex] = clampedMs;
    this.sampleIndex = (this.sampleIndex + 1) % SAMPLE_WINDOW;
    if (this.sampleCount < SAMPLE_WINDOW) {
      this.sampleCount++;
    }

    if (this.lastPublishTime !== 0 && nowMs - this.lastPublishTime < PUBLISH_INTERVAL_MS) {
      return null;
    }
    this.lastPublishTime = nowMs;

    let sumMs = 0;
    let maxFrameMs = 0;
    for (let i = 0; i < this.sampleCount; i++) {
      const sample = this.frameSamples[i];
      sumMs += sample;
      if (sample > maxFrameMs) {
        maxFrameMs = sample;
      }
    }

    const avgFrameMs = this.sampleCount > 0 ? sumMs / this.sampleCount : clampedMs;
    const instantFps = clampedMs > 0 ? Math.round(1000 / clampedMs) : 0;
    const avgFps = avgFrameMs > 0 ? Math.round(1000 / avgFrameMs) : 0;
    const minFps = maxFrameMs > 0 ? Math.round(1000 / maxFrameMs) : 0;

    const info = renderer.info;
    const perf = performance as PerformanceWithMemory;
    const mem = perf.memory;

    this.snapshot.fps = instantFps;
    this.snapshot.avgFps = avgFps;
    this.snapshot.minFps = minFps;
    this.snapshot.frameTimeMs = Number(avgFrameMs.toFixed(1));
    this.snapshot.drawCalls = info.render.calls;
    this.snapshot.triangles = info.render.triangles;
    this.snapshot.geometries = info.memory.geometries;
    this.snapshot.textures = info.memory.textures;
    this.snapshot.programs = info.programs ? info.programs.length : 0;
    this.snapshot.memorySupported = Boolean(mem);
    this.snapshot.memoryUsedMB = mem ? Math.round(mem.usedJSHeapSize / BYTES_PER_MB) : null;
    this.snapshot.memoryLimitMB = mem ? Math.round(mem.jsHeapSizeLimit / BYTES_PER_MB) : null;
    this.snapshot.renderWidth = this.renderWidth;
    this.snapshot.renderHeight = this.renderHeight;
    this.snapshot.effectivePixelRatio = this.effectivePixelRatio;
    this.snapshot.resolutionScale = this.resolutionScale;
    this.snapshot.isSoftwareRenderer = this.isSoftwareRenderer;
    this.snapshot.contextAntialias = this.contextAntialias;
    this.snapshot.shadowsActive = this.shadowsActive;
    this.snapshot.environmentActive = this.environmentActive;

    return { ...this.snapshot };
  }
}
