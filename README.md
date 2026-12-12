<div align="center">

# corner-dots

**An independent, zero-dependency, pure-SVG reimplementation of Claude's six-state loading animation.**

[![Live Playground](https://img.shields.io/badge/Live_Playground-Try_it_online-D97757?style=flat-square)](https://sentacraft.github.io/corner-dots/)
[![Bundle Size](https://img.shields.io/badge/bundle-7.9_KB-3A3632?style=flat-square)](dist/corner-dots.js)
[![Zero Dependencies](https://img.shields.io/badge/dependencies-0-3A3632?style=flat-square)](#usage)
[![MIT License](https://img.shields.io/badge/license-MIT-3A3632?style=flat-square)](LICENSE)

<br />

<a href="https://sentacraft.github.io/corner-dots/">
  <img src="assets/states.svg" alt="Six animated states of corner-dots: default, search, write, read, code, think" width="840" />
</a>

</div>

<br />

Instead of the original 30 fps raster sprite sheets (internally named `WorkingMark` in Claude's web and desktop clients), each state is evaluated in continuous time from analytical parametric equations inside a 48×48 SVG viewBox — scaling cleanly to any size and running at your display's native refresh rate (60/120 fps) — with the same `seam → out → hub → in → loop` state machine for seamless transitions.

> [!NOTE]
> Independent reimplementation using original TypeScript math and SVG primitives; no assets from Anthropic are included. Not affiliated with or endorsed by Anthropic; Claude is a trademark of Anthropic, PBC.

## Playground

Try switching states live, toggling **Orbits**, scrubbing the timeline, and comparing **Seam + Hub** vs **Hard cut** at [sentacraft.github.io/corner-dots](https://sentacraft.github.io/corner-dots/):

<a href="https://sentacraft.github.io/corner-dots/">
  <img src="assets/playground.png" alt="Interactive corner-dots playground showing seam-synced state transitions" width="840" />
</a>

## States

| State     | Dots | Period  | Seams (loop phase)   | Motion |
| --------- | ---- | ------- | -------------------- | ------ |
| `default` | 3    | 1.333 s | 0, 0.5               | Horizontal depth breath |
| `search`  | 3    | 0.667 s | 0, 0.5               | Horizontal carousel |
| `write`   | 3    | 2.000 s | 0, 0.333, 0.667      | Sequential hops with squash and stretch |
| `read`    | 3    | 2.000 s | 0, 0.5               | Swings along three star axes |
| `code`    | 4    | 2.500 s | 0, 0.25, 0.5, 0.75   | Diagonal corner swaps on a square |
| `think`   | 3    | 3.667 s | 0, 0.5               | 3 dots 120° apart on a pitching 3D ring |

`"idle"` is accepted as an alias for `default`. Any other name throws a `RangeError`.

## How the motion works

**Loops.** Each state is a short parametric function from loop position to the position and radius of each dot, in a 48×48 viewBox. It can be evaluated at any point in time, so the animation follows the display refresh rate.

**Transitions.** A seam is a loop phase where leaving the state looks clean. A requested change runs through these steps:

```
seam → out → hub → in → loop
```

1. The current loop keeps playing until it reaches its next seam.
2. `out` (0.18 s) collapses the dots into a single center dot, the hub.
3. At the hub the state switches.
4. `in` (0.22 s) expands the dots into phase 0 of the new state.
5. The new loop starts.

A change requested during `out` or `in` replaces the queued state without interrupting the transition. With `transitionMode: "cut"`, the state switches directly at the seam.

### Background: Sprite Sheets & Analytical SVG

Claude's built-in `WorkingMark` is rendered from pre-baked 48×48 WebP vertical sprite sheets stepped via CSS `translateY` — a pragmatic choice for a streaming chat UI, since `transform` animations run on the browser's compositor thread without competing with main-thread text rendering, and designers can author arbitrary shapes directly.

`corner-dots` started as a study of that choreography: abstracting the six geometric dot states into continuous parametric equations so the motion can be inspected up close, slowed down, scrubbed frame by frame, and explored alongside its `seam → out → hub → in → loop` state machine. Rebuilding it as four SVG ellipses also makes it easy to embed as a single 7.9 KB, zero-asset module at any size or color.

| | Original (WebP Sprite Sheets) | `corner-dots` (Analytical SVG) |
| --- | --- | --- |
| **Rendering thread** | Compositor / GPU (`transform`) — stays smooth during heavy streaming | JS main thread (`requestAnimationFrame`) |
| **Time & resolution** | 30 fps, 48×48 raster | Continuous time (60/120 fps), vector scaling |
| **Theming & packaging** | Pre-colored WebP sheets (~5–18 KB each) | CSS `currentColor`, single 7.9 KB module |
| **Authoring scope** | Arbitrary designer art (including non-dot shapes) | Six geometric dot states expressed as math |

## Usage

Build the module, then import it:

```sh
npm install
npm run build
```

```js
import { CornerDots } from "./dist/corner-dots.js";

const dots = new CornerDots(document.querySelector("#status"), {
  state: "default",
  size: 24,
});

dots.setState("search");       // starts at the next seam
dots.setState("write", true);  // starts from the current pose
dots.destroy();
```

The dots use `currentColor` by default, so they follow the CSS `color` of the container.

## API

| Export | Description |
| ------ | ----------- |
| `new CornerDots(container, options?)` | Appends an SVG to `container` (any `Element`) and starts animating. |
| `evaluateState(state, u)` | Dot samples (`cx`, `cy`, `rx`, `ry`, `opacity`) at loop position `u`. One unit is one loop. |
| `evaluateHubTransition(state, direction, progress, seamPhase?)` | Dot samples for the `"out"` or `"in"` half of a transition, with `progress` from 0 to 1. |
| `sampleOrbits(state, samples?)` | Closed path of each dot as `[x, y]` points. |
| `STATE_CONFIGS` | `period`, `seams`, and `dots` for each state. |
| `HUB` | The shared center pose at (24, 24). |
| `normalizeState(state)` | Maps `"idle"` to `"default"`. Throws a `RangeError` for unknown names. |

### Types

| Type | Description |
| ---- | ----------- |
| `DotState` | `"default"`, `"search"`, `"write"`, `"read"`, `"code"`, or `"think"`. |
| `DotStateInput` | `DotState` or `"idle"`. |
| `DotSample` | `{ cx, cy, rx, ry, opacity }` for one dot. |
| `StateConfig` | `{ period, seams, dots }` for one state. |
| `TransitionPhase` | `"in"`, `"loop"`, or `"out"`. |
| `TransitionMode` | `"hub"` or `"cut"`. |
| `CornerDotsOptions` | The constructor options below. |

### Options

| Option | Default | Description |
| ------ | ------- | ----------- |
| `state` | `"default"` | Initial state. |
| `size` | `48` | Width and height in pixels. |
| `color` | `"currentColor"` | Dot fill. |
| `speed` | `1` | Multiplier for loops and transitions. Minimum 0.05. |
| `transitionMode` | `"hub"` | `"hub"` or `"cut"`. |
| `outDuration` | `0.18` | Seconds, at speed 1. |
| `inDuration` | `0.22` | Seconds, at speed 1. |
| `respectReducedMotion` | `true` | Under `prefers-reduced-motion`, show a static pose and apply state changes directly. Follows changes to the preference. |
| `onStateChange` | | Called with the new state when it takes effect. |
| `onPhaseChange` | | Called with `"out"`, `"in"`, or `"loop"` during hub transitions. |

### Properties and methods

`svg` is the mounted `SVGSVGElement`. It has `role="img"` and an `aria-label` naming the current state.

`setState(state, immediate?)`, `getState()`, `getQueuedState()`, `getPhase()`, `getTransitionPhase()`, `setTransitionMode(mode)`, `setSpeed(speed)`, `setSize(px)`, `setColor(color)`, `start()`, `stop()`, `step(dt)`, `destroy()`.

`step(dt)` advances time by `dt` seconds and renders. Call it after `stop()` to drive the animation from your own clock or from tests. `start()` does nothing after `destroy()`.

## Development

```sh
npm run build   # writes dist/ and docs/corner-dots.js
npm test        # builds, then tests the output
```

## License

[MIT License](LICENSE)
