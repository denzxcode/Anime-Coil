/**
 * Anime Coil 2.0 — Bespoke Kinetic Typography Loading Experience.
 *
 * Pure native Canvas 2D + SVG/DOM vector motion graphics tied directly to
 * real asset readiness. Zero generated illustrations, zero artificial holds,
 * full reduced-motion support, and deterministic disposal on exit.
 */

export interface LoadingStageState {
  readonly progress: number;
  readonly label: string;
  readonly detail: string;
}

export interface KineticLoaderOptions {
  reducedMotion?: boolean;
  onCue?: (stage: 'step' | 'ready') => void;
}

const RIBBON_ACCENTS = ['#ff8838', '#38ccff', '#ff5c7c', '#a87dff'] as const;

export function clampProgress(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

export class KineticLoadingScreen {
  readonly root: HTMLElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D | null;
  private readonly percentNode: HTMLElement;
  private readonly barFill: HTMLElement;
  private readonly stageLabel: HTMLElement;
  private readonly stageDetail: HTMLElement;
  private readonly reduced: boolean;
  private readonly onCue?: (stage: 'step' | 'ready') => void;

  private targetProgress = 0.04;
  private displayProgress = 0.04;
  private rafId = 0;
  private startTime = 0;
  private lastTick = 0;
  private width = 0;
  private height = 0;
  private dpr = 1;
  private auraGradient: CanvasGradient | null = null;
  private exiting = false;
  private disposed = false;
  private lastCueBucket = 0;

  constructor(parent: HTMLElement = document.body, options: KineticLoaderOptions = {}) {
    this.reduced = Boolean(options.reducedMotion);
    this.onCue = options.onCue;

    const root = document.createElement('section');
    root.id = 'coil-loader';
    root.className = this.reduced ? 'coil-loader reduced' : 'coil-loader';
    root.setAttribute('aria-label', 'Loading Anime Coil');

    root.innerHTML = `
      <canvas class="coil-loader-canvas" aria-hidden="true"></canvas>
      <div class="coil-loader-grid" aria-hidden="true"></div>
      <div class="coil-loader-frame">
        <div class="coil-loader-meta">
          <span class="coil-loader-kicker">SHIBUYA // 2.0</span>
          <span class="coil-loader-jp" lang="ja">アニメコイル・起動</span>
        </div>
        <div class="coil-loader-center">
          <div class="coil-loader-emblem" aria-hidden="true">
            <svg viewBox="0 0 64 64" fill="none">
              <path class="emblem-track" d="M47 16C20 0 4 40 28 47c20 6 33-18 16-26-12-5-22 12-9 17" stroke="currentColor" stroke-width="5.2" stroke-linecap="round"/>
              <circle class="emblem-head" cx="47" cy="16" r="4.2" fill="currentColor"/>
            </svg>
          </div>
          <div class="coil-loader-wordmark" aria-label="ANIME COIL">
            <span class="word-row word-anime">
              <span class="glyph" style="--g:0">A</span><span class="glyph" style="--g:1">N</span><span class="glyph" style="--g:2">I</span><span class="glyph" style="--g:3">M</span><span class="glyph" style="--g:4">E</span>
            </span>
            <span class="word-slash" aria-hidden="true"></span>
            <span class="word-row word-coil">
              <span class="glyph" style="--g:5">C</span><span class="glyph" style="--g:6">O</span><span class="glyph" style="--g:7">I</span><span class="glyph" style="--g:8">L</span>
            </span>
          </div>
          <p class="coil-loader-tagline">HIGH-VELOCITY ANIME ARENA</p>
        </div>
        <div class="coil-loader-telemetry">
          <div class="coil-loader-status">
            <strong id="coil-loader-stage" role="status" aria-live="polite">INITIALIZING ARENA</strong>
            <span id="coil-loader-detail">Preparing shaders &amp; assets</span>
          </div>
          <div class="coil-loader-meter" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="4">
            <div class="coil-loader-track"><span class="coil-loader-fill"></span></div>
            <span class="coil-loader-pct" aria-hidden="true">04%</span>
          </div>
        </div>
      </div>
      <div class="coil-loader-shutter top" aria-hidden="true"></div>
      <div class="coil-loader-shutter bottom" aria-hidden="true"></div>
    `;

    this.root = root;
    this.canvas = root.querySelector<HTMLCanvasElement>('.coil-loader-canvas')!;
    this.ctx = this.canvas.getContext('2d', { alpha: false });
    this.percentNode = root.querySelector<HTMLElement>('.coil-loader-pct')!;
    this.barFill = root.querySelector<HTMLElement>('.coil-loader-fill')!;
    this.stageLabel = root.querySelector<HTMLElement>('#coil-loader-stage')!;
    this.stageDetail = root.querySelector<HTMLElement>('#coil-loader-detail')!;

    parent.append(root);
    this.resize();
    window.addEventListener('resize', this.handleResize, { passive: true });
    this.startTime = performance.now();
    this.lastTick = this.startTime;
    this.draw(0);
    if (!this.reduced) {
      this.rafId = requestAnimationFrame(this.loop);
    }
  }

  private handleResize = () => {
    this.resize();
    if (this.reduced) this.draw(0);
  };

  private resize() {
    if (this.disposed) return;
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    const dpr = Math.min(window.devicePixelRatio || 1, w < 700 ? 1.35 : 1.75);
    if (w === this.width && h === this.height && dpr === this.dpr) return;
    this.width = w;
    this.height = h;
    this.dpr = dpr;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    if (this.ctx) {
      const cx = w * 0.5, cy = h * 0.48, minDim = Math.min(w, h);
      const aura = this.ctx.createRadialGradient(cx, cy, minDim * 0.04, cx, cy, minDim * 0.62);
      aura.addColorStop(0, 'rgba(255, 136, 56, 0.13)');
      aura.addColorStop(0.45, 'rgba(168, 125, 255, 0.06)');
      aura.addColorStop(1, 'rgba(9, 11, 18, 0)');
      this.auraGradient = aura;
    }
  }

  setProgress(progress: number, label?: string, detail?: string) {
    if (this.disposed) return;
    const clamped = clampProgress(progress);
    this.targetProgress = Math.max(this.targetProgress, clamped);
    if (label) this.stageLabel.textContent = label;
    if (detail) this.stageDetail.textContent = detail;

    const bucket = Math.floor(this.targetProgress * 4);
    if (bucket > this.lastCueBucket && bucket < 4) {
      this.lastCueBucket = bucket;
      this.onCue?.('step');
    }

    if (this.reduced) {
      this.displayProgress = this.targetProgress;
      this.syncMeter();
      this.draw(0);
    }
  }

  private syncMeter() {
    const pct = Math.round(this.displayProgress * 100);
    this.percentNode.textContent = `${String(pct).padStart(2, '0')}%`;
    this.barFill.style.transform = `scaleX(${this.displayProgress.toFixed(4)})`;
    this.root.style.setProperty('--load-progress', this.displayProgress.toFixed(4));
  }

  private loop = (now: number) => {
    if (this.disposed) return;
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTick) / 1000));
    this.lastTick = now;
    const speed = this.exiting ? 14 : 7.5;
    this.displayProgress += (this.targetProgress - this.displayProgress) * (1 - Math.exp(-dt * speed));
    if (Math.abs(this.targetProgress - this.displayProgress) < 0.003) {
      this.displayProgress = this.targetProgress;
    }
    this.syncMeter();
    this.draw((now - this.startTime) / 1000);
    this.rafId = requestAnimationFrame(this.loop);
  };

  private draw(t: number) {
    const ctx = this.ctx;
    if (!ctx || this.width <= 0 || this.height <= 0) return;
    const w = this.width;
    const h = this.height;
    const cx = w * 0.5;
    const cy = h * 0.48;
    const minDim = Math.min(w, h);
    const p = this.displayProgress;

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    // High-contrast ink-obsidian canvas with subtle nocturnal zenith depth
    ctx.fillStyle = '#090b12';
    ctx.fillRect(0, 0, w, h);

    // Subtle radial architectural glow behind wordmark (cached on resize)
    if (this.auraGradient) {
      ctx.fillStyle = this.auraGradient;
      ctx.fillRect(0, 0, w, h);
    }

    // Subtle geometric drafting rings & diagonal construction lines
    ctx.save();
    ctx.translate(cx, cy);
    const ringRadius = minDim * (0.28 + (1 - p) * 0.08);
    ctx.strokeStyle = 'rgba(244, 239, 226, 0.07)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(0, 0, ringRadius, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255, 136, 56, 0.16)';
    ctx.beginPath();
    ctx.arc(0, 0, ringRadius * 1.16, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * p);
    ctx.stroke();

    // Crisp diagonal anime speed-cuts sweeping gently in background
    ctx.rotate(-0.28);
    ctx.strokeStyle = 'rgba(244, 239, 226, 0.055)';
    ctx.lineWidth = 1;
    const slashCount = w < 640 ? 6 : 10;
    for (let i = 0; i < slashCount; i++) {
      const yOff = ((i - slashCount * 0.5) / slashCount) * minDim * 1.25;
      const slide = this.reduced ? 0 : ((t * (180 + i * 24) + i * 190) % (w * 1.6)) - w * 0.8;
      const len = minDim * (0.22 + (i % 3) * 0.14);
      ctx.beginPath();
      ctx.moveTo(slide - len * 0.5, yOff);
      ctx.lineTo(slide + len * 0.5, yOff);
      ctx.stroke();
    }
    ctx.restore();

    // Coiling energy ribbons — 4 fighter-accent parametric coil strands
    const strands = w < 640 ? 3 : 4;
    const steps = w < 640 ? 44 : 68;
    const coilScaleX = Math.min(w * 0.42, minDim * 0.56);
    const coilScaleY = Math.min(h * 0.28, minDim * 0.34);

    ctx.save();
    ctx.lineCap = 'round';
    for (let s = 0; s < strands; s++) {
      const color = RIBBON_ACCENTS[s % RIBBON_ACCENTS.length];
      const phaseOffset = s * (Math.PI * 0.5) + (this.reduced ? 0.6 : t * (1.35 + s * 0.18));
      const tighten = 1 - p * 0.22;

      ctx.beginPath();
      for (let i = 0; i <= steps; i++) {
        const u = i / steps;
        const angle = phaseOffset + u * Math.PI * 2.65;
        const envelope = Math.sin(u * Math.PI);
        const rx = coilScaleX * tighten * (0.48 + 0.52 * envelope);
        const ry = coilScaleY * tighten * (0.34 + 0.66 * envelope);
        const x = cx + Math.cos(angle) * rx + Math.sin(angle * 0.5 + s) * 26;
        const y = cy + Math.sin(angle * 1.25) * ry * 0.82;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }

      // Soft outer energy bloom pass (restrained)
      ctx.strokeStyle = color;
      ctx.globalAlpha = s === 0 ? 0.26 : 0.14;
      ctx.lineWidth = s === 0 ? 7.5 : 4.5;
      ctx.stroke();

      // Razor-sharp core ink ribbon pass
      ctx.globalAlpha = s === 0 ? 0.9 : 0.62;
      ctx.lineWidth = s === 0 ? 2.2 : 1.4;
      ctx.stroke();

      // Leading glowing coil head node
      const headAngle = phaseOffset + Math.PI * 2.65;
      const hx = cx + Math.cos(headAngle) * coilScaleX * tighten * 0.48 + Math.sin(headAngle * 0.5 + s) * 26;
      const hy = cy + Math.sin(headAngle * 1.25) * coilScaleY * tighten * 0.34 * 0.82;
      ctx.fillStyle = '#fff9ec';
      ctx.globalAlpha = 0.92;
      ctx.beginPath();
      ctx.arc(hx, hy, s === 0 ? 3.4 : 2.3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  /** Completes loading immediately with a sharp kinetic shutter exit (instant if reduced motion). */
  async complete(): Promise<void> {
    if (this.disposed || this.exiting) return;
    this.exiting = true;
    this.targetProgress = 1;
    this.displayProgress = 1;
    this.stageLabel.textContent = 'ARENA READY';
    this.stageDetail.textContent = 'Entering Shibuya';
    this.syncMeter();
    this.onCue?.('ready');

    if (this.reduced) {
      this.dispose();
      return;
    }

    this.root.classList.add('exiting');
    await new Promise<void>(resolve => setTimeout(resolve, 340));
    this.dispose();
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    if (this.rafId) cancelAnimationFrame(this.rafId);
    this.rafId = 0;
    window.removeEventListener('resize', this.handleResize);
    this.root.remove();
  }
}
