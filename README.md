# Line Monitor Demo

A clickable demo of a plant data layer, built to show an OT integrator what a monitoring service looks like before any plant is connected. Everything runs on simulated data in the browser.

Screens: plant view (React Flow), line dashboard with OEE (ECharts), alerts with a WhatsApp preview, weekly report, data path with an internet-cut test, and pricing. Desktop and phone layouts.

## Run

```
npm install
npm run dev
```

- `npm test` runs the simulator tests (Vitest).
- `npm run build` type-checks and builds to `dist/`.
- `npm run build:single` builds one self-contained HTML file to `dist-single/` for hosting as a single page.

## Presenter controls

Press **P**, long-press the logo, or open with `?presenter`. Six scenarios: normal shift, bearing warming, filler jam, network cut, reject-rate drift, Friday report. `?for=Name` adds "Prepared for" to the cover (or build with `VITE_PREPARED_FOR=Name` to bake it in); `?nocover` skips it.

## How it works

The simulator (`src/sim/engine.ts`) runs in a Web Worker and posts a snapshot every 500 ms. If workers are blocked or silent, it falls back to the main thread. The line has five machines and 30 tags; OEE = availability × performance × quality against a rated 120 packs per minute.
