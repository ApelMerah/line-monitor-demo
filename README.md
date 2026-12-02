# Line Monitor Demo

A clickable demo of a plant data layer, built to show an OT integrator what a monitoring service looks like before any plant is connected. Everything runs on simulated data in the browser.

The simulated line is a coal conveyor system from a mine's ROM hopper to a barge: ROM feeder, crusher, overland conveyor CV-01, jetty conveyor CV-02 and barge loader.

Screens: plant view (React Flow), line dashboard with throughput and utilisation (ECharts), alerts with a WhatsApp preview, weekly report, and data path with an internet-cut test. Desktop and phone layouts.

## Run

```
npm install
npm run dev
```

- `npm test` runs the simulator tests (Vitest).
- `npm run build` type-checks and builds to `dist/`.
- `npm run build:single` builds one self-contained HTML file to `dist-single/` for hosting as a single page.

## Presenter controls

Press **P**, long-press the logo, or open with `?presenter`. Six scenarios: normal shift, pulley bearing warming, wet-coal chute blockage, network cut, belt slip, Friday report. `?for=Name` adds "Prepared for" to the cover (or build with `VITE_PREPARED_FOR=Name` to bake it in); `?nocover` skips it.

## How it works

The simulator (`src/sim/engine.ts`) runs in a Web Worker and posts a snapshot every 500 ms. If workers are blocked or silent, it falls back to the main thread. The line has five units and 23 tags. Effective utilisation = availability × rate against a rated 1,500 t/h. Rates and barge size are demo assumptions.
