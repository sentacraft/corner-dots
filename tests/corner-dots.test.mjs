import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import {
  CornerDots,
  HUB,
  STATE_CONFIGS,
  evaluateHubTransition,
  evaluateState,
  normalizeState,
} from "../dist/corner-dots.js";

// Minimal SVG DOM stub: only what CornerDots touches.
function createElement() {
  return {
    attrs: {},
    children: [],
    style: {},
    setAttribute(name, value) {
      this.attrs[name] = String(value);
    },
    appendChild(child) {
      this.children.push(child);
      return child;
    },
    remove() {},
  };
}
globalThis.document = { createElementNS: () => createElement() };
globalThis.requestAnimationFrame = () => 1;
globalThis.cancelAnimationFrame = () => {};

const STATES = ["default", "search", "write", "read", "code", "think"];
const FRAME = 1 / 120;

afterEach(() => {
  delete globalThis.window;
});

function mount(options = {}) {
  const log = { states: [], phases: [] };
  const dots = new CornerDots(createElement(), {
    onStateChange: (state) => log.states.push(state),
    onPhaseChange: (phase) => log.phases.push(phase),
    ...options,
  });
  // Tests drive time through step()
  dots.stop();
  return { dots, log };
}

function stepUntil(dots, predicate, limit = 2000) {
  for (let i = 0; i < limit; i++) {
    if (predicate()) return;
    dots.step(FRAME);
  }
  assert.fail("condition was not reached");
}

function visible(dots) {
  return dots.svg.children
    .filter((el) => Number(el.attrs.opacity) > 0)
    .map((el) => ({
      cx: Number(el.attrs.cx),
      cy: Number(el.attrs.cy),
      rx: Number(el.attrs.rx),
    }));
}

test("every state is finite and continuous across loop wraps", () => {
  const eps = 1e-7;
  for (const state of STATES) {
    for (let i = 0; i <= 1000; i++) {
      for (const dot of evaluateState(state, i / 1000)) {
        assert.ok(Object.values(dot).every(Number.isFinite), `${state}: non-finite value`);
        assert.ok(dot.rx > 0 && dot.ry > 0, `${state}: non-positive radius`);
      }
    }
    // Six wraps cover the longest dot permutation cycle
    for (let loop = 1; loop <= 6; loop++) {
      const before = evaluateState(state, loop - eps);
      const after = evaluateState(state, loop);
      assert.equal(before.length, STATE_CONFIGS[state].dots);
      assert.equal(after.length, before.length);
      before.forEach((dot, k) => {
        for (const key of ["cx", "cy", "rx", "ry"]) {
          assert.ok(
            Math.abs(dot[key] - after[k][key]) < 1e-3,
            `${state}: dot ${k} ${key} jumps at wrap ${loop}`
          );
        }
      });
    }
  }
});

test("hub transition boundaries are exact", () => {
  const hubs = (n) => Array.from({ length: n }, () => ({ ...HUB }));
  for (const state of STATES) {
    const { dots, seams } = STATE_CONFIGS[state];
    for (const seam of seams) {
      assert.deepEqual(evaluateHubTransition(state, "out", 0, seam), evaluateState(state, seam));
      assert.deepEqual(evaluateHubTransition(state, "out", 1, seam), hubs(dots));
    }
    assert.deepEqual(evaluateHubTransition(state, "in", 0), hubs(dots));
    assert.deepEqual(evaluateHubTransition(state, "in", 1), evaluateState(state, 0));
  }
});

test("a queued change waits for a seam, then runs out, in, loop", () => {
  const { dots, log } = mount({ state: "code" });
  dots.step(0.1 * STATE_CONFIGS.code.period);
  dots.setState("think");

  // Still before the 0.25 seam
  dots.step(0.13 * STATE_CONFIGS.code.period);
  assert.equal(dots.getTransitionPhase(), "loop");
  assert.equal(dots.getQueuedState(), "think");

  stepUntil(dots, () => dots.getTransitionPhase() === "out");
  assert.equal(dots.getState(), "code");
  assert.ok(Math.abs(dots.getPhase() - 0.25) < 1e-9, "phase is frozen on the seam");
  assert.deepEqual(log.states, []);

  stepUntil(dots, () => dots.getTransitionPhase() === "in");
  assert.equal(dots.getState(), "think");
  assert.equal(dots.getQueuedState(), null);
  assert.deepEqual(log.states, ["think"]);
  for (const dot of visible(dots)) {
    assert.ok(Math.hypot(dot.cx - HUB.cx, dot.cy - HUB.cy) < 3, "dots are near the hub");
  }

  stepUntil(dots, () => dots.getTransitionPhase() === "loop");
  assert.ok(dots.getPhase() < FRAME, "the new loop starts at phase 0");
  assert.deepEqual(log.phases, ["out", "in", "loop"]);
});

test("changes requested mid-transition are queued without interrupting it", () => {
  const { dots, log } = mount();
  dots.setState("read", true);
  assert.equal(dots.getTransitionPhase(), "out");

  dots.setState("write");
  assert.equal(dots.getTransitionPhase(), "out");
  stepUntil(dots, () => dots.getTransitionPhase() === "in");
  assert.equal(dots.getState(), "write");

  dots.setState("search");
  assert.equal(dots.getState(), "write");
  assert.equal(dots.getQueuedState(), "search");
  stepUntil(dots, () => dots.getTransitionPhase() === "loop");

  // The new loop plays until its next seam instead of leaving at phase 0
  dots.step(FRAME);
  assert.equal(dots.getTransitionPhase(), "loop");
  stepUntil(dots, () => dots.getState() === "search");
  stepUntil(dots, () => dots.getTransitionPhase() === "loop");
  assert.deepEqual(log.states, ["write", "search"]);
});

test("re-selecting the current state during out blooms back into it", () => {
  const { dots, log } = mount();
  dots.setState("read", true);
  dots.setState("default");
  stepUntil(dots, () => dots.getTransitionPhase() === "loop");
  assert.equal(dots.getState(), "default");
  assert.deepEqual(log.states, []);
});

test("cut mode switches without out or in phases", () => {
  const { dots, log } = mount({ transitionMode: "cut" });
  dots.step(0.2);
  dots.setState("code", true);
  assert.equal(dots.getState(), "code");
  assert.equal(dots.getPhase(), 0);

  dots.setState("think");
  stepUntil(dots, () => dots.getState() === "think");
  assert.equal(dots.getPhase(), 0);
  assert.equal(dots.getTransitionPhase(), "loop");
  assert.deepEqual(log.states, ["code", "think"]);
  assert.deepEqual(log.phases, []);
});

test('"idle" is an alias for "default"', () => {
  assert.equal(normalizeState("idle"), "default");
  assert.deepEqual(evaluateState("idle", 0.3), evaluateState("default", 0.3));
  const { dots } = mount({ state: "idle" });
  assert.equal(dots.getState(), "default");
  dots.setState("search", true);
  dots.setState("idle");
  stepUntil(dots, () => dots.getTransitionPhase() === "loop");
  assert.equal(dots.getState(), "default");
});

test("dots are painted in ascending size and the spare element is hidden", () => {
  for (const state of ["read", "think"]) {
    const { dots } = mount({ state });
    for (let i = 0; i < 400; i++) {
      dots.step(FRAME);
      const radii = visible(dots).map((dot) => dot.rx);
      assert.equal(radii.length, 3);
      assert.deepEqual(radii, [...radii].sort((a, b) => a - b));
    }
  }
});

test("reduced motion applies state changes to the static pose", () => {
  globalThis.window = { matchMedia: () => ({ matches: true }) };
  const log = [];
  const dots = new CornerDots(createElement(), { onStateChange: (s) => log.push(s) });
  dots.setState("code");
  assert.equal(dots.getState(), "code");
  assert.equal(visible(dots).length, 4);
  assert.deepEqual(log, ["code"]);
});

test("an invalid state throws without leaving an orphan SVG", () => {
  for (const state of ["nope", "toString", ""]) {
    const container = createElement();
    assert.throws(() => new CornerDots(container, { state }), RangeError);
    assert.equal(container.children.length, 0);
  }
  const { dots } = mount();
  assert.throws(() => dots.setState("nope", true), RangeError);
  assert.equal(dots.getState(), "default");
  assert.equal(dots.getQueuedState(), null);
});

test("defaults to currentColor and an img role", () => {
  const { dots } = mount();
  assert.equal(dots.svg.attrs.role, "img");
  for (const el of dots.svg.children) assert.equal(el.attrs.fill, "currentColor");
});

test("non-finite speed and dt are ignored", () => {
  const { dots } = mount({ speed: 2 });
  const { period } = STATE_CONFIGS.default;
  for (const bad of [NaN, Infinity, -Infinity, undefined]) {
    dots.setSpeed(bad);
    dots.step(bad);
  }
  assert.equal(dots.getPhase(), 0);
  dots.step(0.1);
  assert.ok(Math.abs(dots.getPhase() - 0.2 / period) < 1e-9, "speed 2 is still in effect");
});

test("destroy() prevents start()", (t) => {
  const raf = t.mock.method(globalThis, "requestAnimationFrame", () => 1);
  const { dots } = mount();
  dots.destroy();
  raf.mock.resetCalls();
  dots.start();
  assert.equal(raf.mock.callCount(), 0);
});

test("a throwing callback does not end the animation loop", (t) => {
  let tick = null;
  t.mock.method(globalThis, "requestAnimationFrame", (callback) => {
    tick = callback;
    return 1;
  });
  const dots = new CornerDots(createElement(), {
    onPhaseChange: () => {
      throw new Error("callback failed");
    },
  });
  dots.setState("read");
  let failures = 0;
  let now = performance.now();
  for (let i = 0; i < 300; i++) {
    const run = tick;
    tick = null;
    assert.ok(run, "the next frame is scheduled");
    now += 16;
    try {
      run(now);
    } catch {
      failures++;
    }
  }
  assert.ok(failures > 0);
  assert.equal(dots.getState(), "read");
  assert.equal(dots.getTransitionPhase(), "loop");
  dots.destroy();
});

test("motion preference changes are followed until destroy()", () => {
  const listeners = new Set();
  globalThis.window = {
    matchMedia: () => ({
      matches: false,
      addEventListener: (type, listener) => listeners.add(listener),
      removeEventListener: (type, listener) => listeners.delete(listener),
    }),
  };
  const dots = new CornerDots(createElement());
  const [notify] = listeners;

  dots.step(0.3);
  dots.setState("code");
  notify({ matches: true });
  assert.equal(dots.getState(), "code", "the queued state is shown as a static pose");
  assert.equal(dots.getPhase(), 0);
  dots.setState("write");
  assert.equal(dots.getState(), "write");

  notify({ matches: false });
  dots.setState("read");
  assert.equal(dots.getQueuedState(), "read", "animated changes wait for a seam again");

  dots.destroy();
  assert.equal(listeners.size, 0);
});

test("one large step runs through every transition phase", () => {
  const { dots, log } = mount();
  dots.step(0.1);
  dots.setState("read");
  dots.step(10);
  assert.equal(dots.getState(), "read");
  assert.equal(dots.getTransitionPhase(), "loop");
  assert.deepEqual(log.phases, ["out", "in", "loop"]);
  assert.deepEqual(log.states, ["read"]);

  // Time left after the 0.5 seam, out and in carries into the new loop
  const toSeam = 0.5 * STATE_CONFIGS.default.period - 0.1;
  const expected = ((10 - toSeam - 0.18 - 0.22) / STATE_CONFIGS.read.period) % 1;
  assert.ok(Math.abs(dots.getPhase() - expected) < 1e-9);
});

test("a change queued near the end of a loop leaves at the wrapped seam", () => {
  const { dots } = mount();
  const { period } = STATE_CONFIGS.default;
  dots.step(0.99 * period);
  dots.setState("search");
  assert.equal(dots.getTransitionPhase(), "loop");
  dots.step(0.02 * period);
  assert.equal(dots.getTransitionPhase(), "out");
  assert.equal(dots.getPhase(), 0);
});

test("code collapses four dots into the hub and blooms into three, and back", () => {
  const { dots } = mount({ state: "code" });
  const atHub = (dot) => Math.hypot(dot.cx - HUB.cx, dot.cy - HUB.cy) < 0.1;

  for (const [next, before, after] of [["think", 4, 3], ["code", 3, 4]]) {
    dots.setState(next, true);
    assert.equal(visible(dots).length, before);
    dots.step(0.179);
    assert.equal(visible(dots).length, before);
    assert.ok(visible(dots).every(atHub), "dots have collapsed");
    dots.step(0.001001);
    assert.equal(dots.getTransitionPhase(), "in");
    assert.equal(visible(dots).length, after);
    assert.ok(visible(dots).every(atHub), "dots start at the hub");
    dots.step(0.22);
    assert.equal(dots.getTransitionPhase(), "loop");
    assert.equal(visible(dots).length, after);
  }
});

test("code keeps the resting pair still and swaps one diagonal pair per beat", () => {
  for (let beat = 0; beat < 4; beat++) {
    const start = evaluateState("code", beat / 4);
    const end = evaluateState("code", (beat + 1) / 4);
    for (let i = 0; i <= 50; i++) {
      const pose = evaluateState("code", (beat + i / 50) / 4);
      pose.forEach((dot, k) => {
        if (k % 2 === beat % 2) return;
        assert.ok(Math.hypot(dot.cx - start[k].cx, dot.cy - start[k].cy) < 1e-9);
        assert.ok(Math.abs(dot.rx - 4.4) < 1e-9);
      });
    }
    for (const k of [beat % 2, (beat % 2) + 2]) {
      const other = start[(k + 2) % 4];
      assert.ok(Math.hypot(end[k].cx - other.cx, end[k].cy - other.cy) < 1e-9);
    }
  }
});
