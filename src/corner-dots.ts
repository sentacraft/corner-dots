/**
 * corner-dots: Zero-dependency, pure-SVG, continuous-time semantic loader
 * built from analytical parametric equations, with seam-aware hub transitions.
 */

export type DotState = "default" | "search" | "write" | "read" | "code" | "think";

/** Any accepted state name; "idle" is an alias for "default". */
export type DotStateInput = DotState | "idle";

export type TransitionPhase = "in" | "loop" | "out";

export type TransitionMode = "hub" | "cut";

export interface CornerDotsOptions {
  /** Initial semantic state (default: "default") */
  state?: DotStateInput;
  /** Rendered pixel size (default: 48) */
  size?: number;
  /** Dot fill (default: "currentColor") */
  color?: string;
  /** Playback speed multiplier, applied to loops and transitions (default: 1) */
  speed?: number;
  /** Respect prefers-reduced-motion media query (default: true) */
  respectReducedMotion?: boolean;
  /** "hub" collapses and blooms through the center, "cut" switches directly (default: "hub") */
  transitionMode?: TransitionMode;
  /** Duration of the "out" phase in seconds at speed 1 (default: 0.18) */
  outDuration?: number;
  /** Duration of the "in" phase in seconds at speed 1 (default: 0.22) */
  inDuration?: number;
  /** Callback fired when the displayed state changes */
  onStateChange?: (state: DotState) => void;
  /** Callback fired when the transition phase changes */
  onPhaseChange?: (phase: TransitionPhase) => void;
}

export interface DotSample {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  opacity: number;
}

export interface StateConfig {
  /** Visual loop duration in seconds */
  period: number;
  /** Normalized phase points [0, 1) where outgoing transitions are cleanest */
  seams: number[];
  /** Number of active dot primitives (3 or 4) */
  dots: number;
}

export const STATE_CONFIGS: Record<DotState, StateConfig> = {
  default: { period: 1.3333, seams: [0, 0.5],             dots: 3 },
  search:  { period: 0.6667, seams: [0, 0.5],             dots: 3 },
  write:   { period: 2.0000, seams: [0, 0.333, 0.667],    dots: 3 },
  read:    { period: 2.0000, seams: [0, 0.5],             dots: 3 },
  code:    { period: 2.5000, seams: [0, 0.25, 0.5, 0.75], dots: 4 },
  think:   { period: 3.6667, seams: [0, 0.5],             dots: 3 },
};

/** Pose at the viewBox center (24, 24) that all dots share midway through a hub transition. */
export const HUB: Readonly<DotSample> = Object.freeze({
  cx: 24,
  cy: 24,
  rx: 4.1,
  ry: 4.1,
  opacity: 1,
});

/**
 * Map the "idle" alias to "default" and return known state names unchanged.
 * Throws a RangeError for anything else.
 */
export function normalizeState(state: DotStateInput): DotState {
  if (state === "idle") return "default";
  if (!Object.hasOwn(STATE_CONFIGS, state)) {
    throw new RangeError(`Unknown CornerDots state: "${String(state)}"`);
  }
  return state;
}

const SVG_NS = "http://www.w3.org/2000/svg";
const TAU = 2 * Math.PI;

// This form returns exactly `a` at t = 0 and exactly `b` at t = 1.
function lerp(a: number, b: number, t: number): number {
  return (1 - t) * a + t * b;
}

function dot(cx: number, cy: number, rx: number, ry = rx): DotSample {
  return { cx, cy, rx, ry, opacity: 1 };
}

// Each model maps loop position u to dot poses in a 48x48 viewBox centered at (24, 24).
// u is in [0, 1), except for "search", whose dot identities repeat every 3 loops.
const MODELS: Record<DotState, (u: number) => DotSample[]> = {
  // Depth breath: the outer dots glide inward and shrink while the center dot grows
  default(u) {
    let w = 0.5 - 0.5 * Math.cos(TAU * u);
    w = w * w * (3 - 2 * w);
    const spread = lerp(16.2, 11.2, w);
    const r = lerp(4.2, 2.85, w);
    return [dot(24 - spread, 24, r), dot(24, 24, lerp(2.85, 4.15, w)), dot(24 + spread, 24, r)];
  },

  // Carousel: one large dot sweeps right in front while two small ones return behind
  search(u) {
    return [0, 2 / 3, 1 / 3].map((offset) => {
      const a = TAU * (u / 3 + offset);
      // Smooth monotone time warp: the front half takes 1 loop, the back half takes 2
      const orbit =
        a + (Math.PI / 6) * (1 - Math.cos(a)) + (Math.PI / (6 * Math.sqrt(3))) * Math.sin(a);
      const back = (1 - Math.sin(orbit)) / 2;
      return dot(24 - 15.8 * Math.cos(orbit), 24, 4.15 - 2 * back ** 3);
    });
  },

  // Keycaps: each column hops in turn, stretching in flight and squashing on landing
  write(u) {
    const radius = 4.35;
    const floor = 28.6;
    const height = 14.5;
    // Airtime and landing as fractions of the loop; together they fit between two seams
    const air = 0.25;
    const land = 0.07;
    return [0, 1, 2].map((k) => {
      const x = 7.5 + 16.5 * k;
      const t = u - k / 3 - Math.floor(u - k / 3);
      if (t < air) {
        const p = t / air;
        const stretch = Math.sin(TAU * p) ** 2;
        const cy = floor - height * 4 * p * (1 - p);
        return dot(x, cy, radius - 0.45 * stretch, radius + 1.4 * stretch);
      }
      const squash = t < air + land ? Math.sin((Math.PI * (t - air)) / land) ** 2 : 0;
      const ry = radius - 1.25 * squash;
      // Lower the center as the dot flattens so its bottom edge stays on the floor
      return dot(x, floor + radius - ry, radius + 0.7 * squash, ry);
    });
  },

  // Star: three dots swing along axes 60 degrees apart, shrinking as they cross the center
  read(u) {
    return [30, 150, 90].map((degrees, k) => {
      const swing = Math.cos(TAU * (u - k / 3) + Math.PI / 3);
      const axis = (degrees * Math.PI) / 180;
      return dot(
        24 + 15 * swing * Math.cos(axis),
        24 + 15 * swing * Math.sin(axis),
        0.88 + 3.97 * swing * swing
      );
    });
  },

  // Square: four beats, each swapping one diagonal pair while the other pair rests
  code(u) {
    const beat = Math.floor(u * 4);
    // Quintic ease over the middle 80% of the beat, so every seam is at rest
    const t = Math.min(1, Math.max(0, (u * 4 - beat - 0.1) / 0.8));
    const eased = t * t * t * (t * (6 * t - 15) + 10);
    const corners = [[-12, -12], [12, -12], [12, 12], [-12, 12]];
    return corners.map(([x, y], k) => {
      const pair = k % 2;
      // Half turns made so far; each dot is back on its own corner after one loop
      const turns = Math.floor((beat + 1 - pair) / 2) + (beat % 2 === pair ? eased : 0);
      const along = Math.cos(Math.PI * turns);
      const bow = Math.sin(Math.PI * turns);
      return dot(
        24 + x * along - 0.38 * y * bow,
        24 + y * along + 0.38 * x * bow,
        4.4 + 0.35 * bow * bow
      );
    });
  },

  // Orbits: two dots share a tilted outer ring; the third follows a smaller, counter-tilted
  // twisted ring that crosses the center. Radius follows depth.
  think(u) {
    const outer = (angle: number) =>
      dot(24 + 16.2 * Math.cos(angle), 24 + 6.5 * Math.sin(angle), 3.85 + Math.sin(angle));
    const a = 2 * TAU * u;
    const b = 3 * TAU * u;
    const inner = dot(
      24 + 8 * Math.sin(b),
      24 - 3.2 * Math.sin(b) + 2.4 * Math.sin(2 * b),
      3.85 + Math.cos(b)
    );
    return [outer(a + Math.PI), inner, outer(a)];
  },
};

// Loops until every dot is back on its own path
function identityLoops(state: DotState): number {
  return state === "search" ? 3 : 1;
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

function lerpSample(a: DotSample, b: DotSample, t: number): DotSample {
  return {
    cx: lerp(a.cx, b.cx, t),
    cy: lerp(a.cy, b.cy, t),
    rx: lerp(a.rx, b.rx, t),
    ry: lerp(a.ry, b.ry, t),
    opacity: lerp(a.opacity, b.opacity, t),
  };
}

/**
 * Evaluate dot poses at loop position `u` (any real number; one unit is one loop).
 * Dot identity is continuous across loop wraps, so trails and orbits stay unbroken.
 */
export function evaluateState(state: DotStateInput, u: number): DotSample[] {
  const name = normalizeState(state);
  const loops = identityLoops(name);
  return MODELS[name](u - Math.floor(u / loops) * loops);
}

/**
 * Evaluate one half of a hub transition at `progress` in [0, 1].
 * "out" collapses the pose at `seamPhase` into HUB (cubic ease-in-out).
 * "in" blooms from HUB into the pose at phase 0 (cubic ease-out); `seamPhase` is ignored.
 */
export function evaluateHubTransition(
  state: DotStateInput,
  direction: "in" | "out",
  progress: number,
  seamPhase = 0
): DotSample[] {
  const t = Math.min(1, Math.max(0, progress));
  if (direction === "out") {
    const e = easeInOutCubic(t);
    return evaluateState(state, seamPhase).map((pose) => lerpSample(pose, HUB, e));
  }
  const e = easeOutCubic(t);
  return evaluateState(state, 0).map((pose) => lerpSample(HUB, pose, e));
}

/**
 * Precompute closed orbit polylines for each dot in the canonical 48x48 viewBox.
 */
export function sampleOrbits(state: DotStateInput, samples = 240): [number, number][][] {
  const name = normalizeState(state);
  const loops = identityLoops(name);
  const orbits: [number, number][][] = Array.from({ length: STATE_CONFIGS[name].dots }, () => []);
  for (let i = 0; i <= samples; i++) {
    evaluateState(name, (i / samples) * loops).forEach((pose, k) => {
      orbits[k].push([pose.cx, pose.cy]);
    });
  }
  return orbits;
}

// First seam strictly after `phase`, in unwrapped loop units. A seam that the
// phase currently sits on is skipped, so a freshly entered loop keeps playing.
function nextSeamAfter(phase: number, seams: number[]): number {
  let best = Infinity;
  for (const seam of seams) {
    const candidate = Math.floor(phase - seam + 1e-9) + 1 + seam;
    if (candidate < best) best = candidate;
  }
  return best;
}

/**
 * Mount a pure-SVG, seam-aware, continuous-time CornerDots loader into any DOM element.
 *
 * In "hub" mode a state change runs loop -> out -> in -> loop: it waits for a
 * seam, collapses into HUB, switches state there, and blooms into the next loop.
 */
export class CornerDots {
  public readonly svg: SVGSVGElement;
  private currentState: DotState;
  private queuedState: DotState | null = null;
  // Set when the queued state should start without waiting for a seam
  private queuedImmediate = false;
  private speed = 1;
  private transitionMode: TransitionMode;
  private readonly outDuration: number;
  private readonly inDuration: number;
  private reducedMotion = false;
  private motionQuery?: MediaQueryList;
  private onStateChange?: (state: DotState) => void;
  private onPhaseChange?: (phase: TransitionPhase) => void;

  // Loop position in unwrapped loop units; frozen during "out"
  private phase = 0;
  private transitionPhase: TransitionPhase = "loop";
  // Seconds spent in the current "out" or "in" phase
  private elapsed = 0;
  private rafId: number | null = null;
  private lastTs = 0;
  // Set by stop(), so a motion preference change does not restart a paused loader
  private stopped = false;
  private destroyed = false;

  private dotEls: SVGEllipseElement[] = [];

  constructor(container: Element, options: CornerDotsOptions = {}) {
    // Validate before touching the DOM so a bad state leaves no orphan SVG
    this.currentState = normalizeState(options.state ?? "default");
    this.setSpeed(options.speed ?? 1);
    this.transitionMode = options.transitionMode ?? "hub";
    this.outDuration = Math.max(0, options.outDuration ?? 0.18);
    this.inDuration = Math.max(0, options.inDuration ?? 0.22);
    this.onStateChange = options.onStateChange;
    this.onPhaseChange = options.onPhaseChange;
    const color = options.color ?? "currentColor";

    const size = options.size ?? 48;
    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("viewBox", "0 0 48 48");
    svg.setAttribute("width", String(size));
    svg.setAttribute("height", String(size));
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", `Loading: ${this.currentState}`);
    svg.style.overflow = "visible";
    svg.style.display = "block";
    this.svg = svg;

    for (let i = 0; i < 4; i++) {
      const el = document.createElementNS(SVG_NS, "ellipse");
      el.setAttribute("fill", color);
      svg.appendChild(el);
      this.dotEls.push(el);
    }

    container.appendChild(svg);

    if ((options.respectReducedMotion ?? true) && typeof window !== "undefined") {
      this.motionQuery = window.matchMedia?.("(prefers-reduced-motion: reduce)");
      this.motionQuery?.addEventListener?.("change", this.onMotionChange);
      this.reducedMotion = this.motionQuery?.matches === true;
    }

    this.render();
    if (!this.reducedMotion) this.start();
  }

  /**
   * Request a state change. By default it starts at the next seam of the current
   * loop; `immediate` starts it from the current pose. A request made during
   * "out" or "in" replaces the queued state without interrupting the transition.
   * Throws a RangeError for an unknown state.
   */
  public setState(next: DotStateInput, immediate = false): void {
    const state = normalizeState(next);

    // A static reduced-motion indicator never reaches a seam, so switch directly
    if (this.reducedMotion && this.rafId === null) {
      this.showStatic(state);
      return;
    }

    this.queuedState = state === this.currentState ? null : state;
    this.queuedImmediate = immediate && this.queuedState !== null;

    if (this.queuedImmediate && this.transitionPhase === "loop") {
      this.beginTransition();
      this.render();
    }
  }

  /** Values below 0.05 are raised to 0.05; non-finite values are ignored. */
  public setSpeed(speed: number): void {
    if (!Number.isFinite(speed)) return;
    this.speed = Math.max(0.05, speed);
  }

  /** Applies to the next transition; one already in progress finishes as started. */
  public setTransitionMode(mode: TransitionMode): void {
    this.transitionMode = mode;
  }

  public setSize(size: number): void {
    this.svg.setAttribute("width", String(size));
    this.svg.setAttribute("height", String(size));
  }

  public setColor(color: string): void {
    for (const el of this.dotEls) el.setAttribute("fill", color);
  }

  public getState(): DotState {
    return this.currentState;
  }

  public getQueuedState(): DotState | null {
    return this.queuedState;
  }

  /** Loop position in [0, 1). Holds the seam value during "out" and 0 during "in". */
  public getPhase(): number {
    return this.phase - Math.floor(this.phase);
  }

  public getTransitionPhase(): TransitionPhase {
    return this.transitionPhase;
  }

  /** Start the animation frame loop. Does nothing after destroy(). */
  public start(): void {
    if (this.destroyed) return;
    this.stopped = false;
    if (this.rafId !== null) return;
    this.lastTs = performance.now();
    const tick = (now: number) => {
      // Schedule first: a throwing callback cannot end the loop, and stop() can still cancel it
      this.rafId = requestAnimationFrame(tick);
      const dt = Math.min(0.1, (now - this.lastTs) / 1000);
      this.lastTs = now;
      this.step(dt);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  public stop(): void {
    this.stopped = true;
    this.cancelFrame();
  }

  /** Stop for good, release the media query listener, and remove the SVG. */
  public destroy(): void {
    this.destroyed = true;
    this.stop();
    this.motionQuery?.removeEventListener?.("change", this.onMotionChange);
    this.svg.remove();
  }

  /**
   * Advance the animation by `dt` seconds and render. `start()` calls this every
   * frame; call it directly (after `stop()`) to drive time yourself.
   *
   * In "hub" mode, time left over at a phase boundary carries into the next phase.
   * In "cut" mode, a step that reaches the switching seam ends there: the new state
   * is rendered at phase 0 and the rest of `dt` is discarded.
   */
  public step(dt: number): void {
    let remaining = Number.isFinite(dt) ? Math.max(0, dt) * this.speed : 0;

    for (;;) {
      if (this.transitionPhase === "loop") {
        const { period, seams } = STATE_CONFIGS[this.currentState];
        const end = this.phase + remaining / period;
        if (this.queuedState === null) {
          this.phase = end;
          break;
        }
        const start = this.queuedImmediate ? this.phase : nextSeamAfter(this.phase, seams);
        if (start > end + 1e-9) {
          this.phase = end;
          break;
        }
        remaining = Math.max(0, remaining - (start - this.phase) * period);
        this.phase = start;
        const cut = this.transitionMode === "cut";
        this.beginTransition();
        if (cut) break;
      } else {
        const duration = this.transitionPhase === "out" ? this.outDuration : this.inDuration;
        const left = duration - this.elapsed;
        if (remaining < left) {
          this.elapsed += remaining;
          break;
        }
        remaining -= left;
        if (this.transitionPhase === "out") this.enterIn();
        else this.enterLoop();
      }
    }

    this.render();
  }

  private cancelFrame(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  private readonly onMotionChange = (event: MediaQueryListEvent): void => {
    this.reducedMotion = event.matches;
    if (!event.matches) {
      if (!this.stopped) this.start();
    } else if (this.rafId !== null) {
      this.cancelFrame();
      this.showStatic(this.queuedState ?? this.currentState);
    }
  };

  // Leave the loop: either cut to the queued state or start collapsing
  private beginTransition(): void {
    const next = this.queuedState;
    if (next === null) return;
    this.queuedImmediate = false;

    if (this.transitionMode === "cut") {
      this.queuedState = null;
      this.currentState = next;
      this.phase = 0;
      this.announceState();
      return;
    }

    this.elapsed = 0;
    this.transitionPhase = "out";
    this.onPhaseChange?.("out");
  }

  // At the hub: swap states and start blooming
  private enterIn(): void {
    const next = this.queuedState ?? this.currentState;
    const changed = next !== this.currentState;
    this.currentState = next;
    this.queuedState = null;
    this.queuedImmediate = false;
    this.phase = 0;
    this.elapsed = 0;
    this.transitionPhase = "in";
    if (changed) this.announceState();
    this.onPhaseChange?.("in");
  }

  private enterLoop(): void {
    this.phase = 0;
    this.elapsed = 0;
    this.transitionPhase = "loop";
    this.onPhaseChange?.("loop");
  }

  private showStatic(state: DotState): void {
    const changed = state !== this.currentState;
    const wasTransitioning = this.transitionPhase !== "loop";
    this.currentState = state;
    this.queuedState = null;
    this.queuedImmediate = false;
    this.phase = 0;
    this.elapsed = 0;
    this.transitionPhase = "loop";
    this.render();
    if (changed) this.announceState();
    if (wasTransitioning) this.onPhaseChange?.("loop");
  }

  private announceState(): void {
    this.svg.setAttribute("aria-label", `Loading: ${this.currentState}`);
    this.onStateChange?.(this.currentState);
  }

  private currentPose(): DotSample[] {
    if (this.transitionPhase === "loop") {
      return evaluateState(this.currentState, this.phase);
    }
    const duration = this.transitionPhase === "out" ? this.outDuration : this.inDuration;
    const progress = duration > 0 ? this.elapsed / duration : 1;
    return evaluateHubTransition(this.currentState, this.transitionPhase, progress, this.phase);
  }

  private render(): void {
    // Paint order is document order, so ascending rx puts larger (nearer) dots on top
    const pose = this.currentPose().sort((a, b) => a.rx - b.rx);
    const unused = this.dotEls.length - pose.length;

    for (let i = 0; i < this.dotEls.length; i++) {
      const el = this.dotEls[i];
      const sample = i < unused ? { ...HUB, rx: 0, ry: 0, opacity: 0 } : pose[i - unused];
      el.setAttribute("cx", sample.cx.toFixed(2));
      el.setAttribute("cy", sample.cy.toFixed(2));
      el.setAttribute("rx", sample.rx.toFixed(2));
      el.setAttribute("ry", sample.ry.toFixed(2));
      el.setAttribute("opacity", sample.opacity.toFixed(3));
    }
  }
}
