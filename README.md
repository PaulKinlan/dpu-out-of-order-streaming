# DPU Out-of-Order Streaming Workbench

Standalone Cloudflare Worker lab for **Track 3 (`hypermedia-and-islands`)** testing WICG Declarative Partial Updates (`<?start id="..."?>...<?end?>` + `<template for="..." patch-mode="replace">`) streamed out of order over a Worker `TransformStream`, paired with `setHTML()` / strict allowlist sanitization, live CLS/LoAF observers, and mid-stream focus preservation.

## Falsifiable Hypothesis

- **Claim:** Streaming an immediate HTML skeleton with `<?start id="..."?>...<?end?>` markers and flushing `<template for="...">` chunks out of order over a single chunked HTTP response lowers Time-to-First-Contentful-Section for parallel variable-latency section generators with zero client framework JS, preserves active input focus via surgical Comment-range patching, and strips injected executable XSS vectors (`<script>`, `on*`, `javascript:`) via `setHTML()` / allowlist sanitization.
- **Confirm Signal:** Skeleton TTFB stays under `100 ms`; fast lower sections (`sec-conclusion` at `80 ms`) paint before slow upper sections (`sec-intro` at `520 ms`) while landing in canonical reading order; focus inside the mid-stream `<input>` survives every patch; adversarial XSS chunk leaves `window.__pwned === undefined`.
- **Falsify Signal:** Switching to **Unreserved Auto-Height** causes late upper patches to push settled lower sections downward (`CLS > 0.1` recorded by `PerformanceObserver`), and an eager JS full-DOM re-render baseline churns the entire subtree and drops active focus.

## Endpoints

- `GET /` — Interactive workbench UI (`?embed=1` collapses header/hero chrome and posts rAF `ResizeObserver` `aifocus:lab-height`).
- `GET /stream/article?delays=520,380,260,160,80&xss=0&mode=dpu&reserve=1&format=fragment` — Real Cloudflare Worker `TransformStream` emitting the skeleton immediately and flushing `<template for="...">` patches in parallel completion order with `Cache-Control: no-cache, no-transform` and `X-Accel-Buffering: no`.
- `GET /api/presets` — Curated latency, CLS-trap, and XSS-probe presets.
- `GET /api/health` — Runtime health and section configuration metadata.

## Local Checks

```bash
npx wrangler types
npm run check
```
