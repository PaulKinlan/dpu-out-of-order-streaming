# 48 Hours in Lisbon — Live DPU Out-of-Order Streaming Guide

Standalone Cloudflare Worker lab for **Track 3 (`hypermedia-and-islands`)** demonstrating WICG Declarative Partial Updates (`<?start id="..."?>...<?end?>` + `<template for="..." patch-mode="replace">`) as a real **"48 Hours in Lisbon — Live Streaming Travel Guide"** streamed over a Worker `TransformStream`, paired with `setHTML()` / strict allowlist XSS sanitization, live `PerformanceObserver` CLS/LoAF metrics, and mid-stream packing-note cursor preservation.

## Interactive Modes

1. **Stream Smoothly (Reserved Slot Heights)** — Edge-cached Local Transit (`80 ms`) paints first at the bottom while Live Lisbon Weather & Overview (`520 ms`) fills above into reserved slot heights (`CLS: 0.000`) and surgical Comment-range patching keeps the packing-note cursor intact.
2. **Break It: Auto-Height (Watch Page Jump!)** — Turns off slot height reservations so late upper sections expand above already-settled Local Transit (`CLS > 0.1` turns the scorecard badge bright red `"Page Jumped!"`).
3. **Break It: Full-Page JS Replace (Drop Cursor!)** — Re-renders the full article DOM subtree on every incoming chunk while typing in the embedded **"Type your Lisbon packing note while it loads"** input, visibly dropping cursor focus and wiping unsaved text.
4. **Inject Hostile Ad/Review XSS Chunk** — Streams `?xss=1` attack markup (`<script>`, `img onerror`, `javascript:` link) into a sponsored traveler review slot and proves `setHTML()` / allowlist sanitization strips every vector (`window.__pwned === undefined`).

## Endpoints

- `GET /` — Interactive Lisbon travel guide demo (`?embed=1` collapses header/hero chrome and posts rAF `ResizeObserver` `aifocus:lab-height`).
- `GET /stream/article?delays=520,380,260,160,80&xss=0&mode=dpu&reserve=1&format=fragment` — Real Cloudflare Worker `TransformStream` emitting the skeleton immediately and flushing `<template for="...">` patches in parallel completion order with `Cache-Control: no-cache, no-transform` and `X-Accel-Buffering: no`.
- `GET /api/presets` — Curated latency, CLS-jump, and XSS-probe presets.
- `GET /api/health` — Runtime health and section configuration metadata.

## Local Checks

```bash
npx wrangler types
npm run check
```
