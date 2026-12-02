export interface SectionSpec {
  readonly id: string;
  readonly key: string;
  readonly title: string;
  readonly generatorLabel: string;
  readonly defaultDelayMs: number;
  readonly reservedHeightPx: number;
  readonly orderIndex: number;
  readonly bodyHtml: string;
}

export interface StreamPreset {
  readonly id: string;
  readonly label: string;
  readonly description: string;
  readonly delays: readonly [number, number, number, number, number];
  readonly xss: boolean;
  readonly xssDelayMs: number;
  readonly recommendedReserve: boolean;
}

export interface ScheduledSection {
  readonly id: string;
  readonly title: string;
  readonly generatorLabel: string;
  readonly orderIndex: number;
  readonly delayMs: number;
  readonly reservedHeightPx: number;
  readonly bodyHtml: string;
  readonly isXssProbe: boolean;
}

export interface StreamConfig {
  readonly sections: readonly ScheduledSection[];
  readonly mode: "dpu" | "blocking";
  readonly format: "fragment" | "document";
  readonly xssEnabled: boolean;
  readonly reserveHeights: boolean;
}

export const MAX_DELAY_MS = 3000;

export const ARTICLE_SECTIONS: readonly SectionSpec[] = [
  {
    id: "sec-intro",
    key: "intro",
    title: "1. Executive Summary (Late Top Chunk)",
    generatorLabel: "Slow synthesis generator",
    defaultDelayMs: 520,
    reservedHeightPx: 176,
    orderIndex: 0,
    bodyHtml: [
      '<article class="dpu-section-body" data-section="sec-intro" data-patched="true">',
      '  <header class="dpu-sec-head">',
      '    <h3>1. Executive Summary (Late Top Chunk)</h3>',
      '    <span class="dpu-badge dpu-badge-slow">Top of document · slowest generator</span>',
      '  </header>',
      '  <p>Declarative Partial Updates (WICG DPU) allow an HTTP response to send canonical document order up front via <code>&lt;?start id="..."?&gt;...&lt;?end?&gt;</code> markers, then flush <code>&lt;template for="..." patch-mode="replace"&gt;</code> chunks as parallel backend generators finish out of order.</p>',
      '  <p>Because this top summary finishes last, rendering it into an unreserved auto-height container pushes already-painted lower sections downward—reproducing the Core Web Vitals <code>CLS &gt; 0.1</code> falsification signal unless containers reserve height or append below the fold.</p>',
      '</article>',
    ].join("\n"),
  },
  {
    id: "sec-intent",
    key: "intent",
    title: "2. Semantic Intent Slot (Headless Separation)",
    generatorLabel: "Component template generator",
    defaultDelayMs: 380,
    reservedHeightPx: 168,
    orderIndex: 1,
    bodyHtml: [
      '<article class="dpu-section-body" data-section="sec-intent" data-patched="true">',
      '  <header class="dpu-sec-head">',
      '    <h3>2. Semantic Intent Slot (Headless Separation)</h3>',
      '    <span class="dpu-badge">Declarative hypermedia slot</span>',
      '  </header>',
      '  <p>Separating immutable document structure from variable-latency chrome synthesis avoids blocking first paint while waiting for slow generative subtrees. Each slot is addressed strictly by marker ID with zero client hydration bundle.</p>',
      '  <dl class="dpu-meta-grid">',
      '    <div><dt>Transport</dt><dd>Single HTTP/2 chunked <code>ReadableStream</code></dd></div>',
      '    <div><dt>Patch primitive</dt><dd><code>&lt;template for="sec-intent" patch-mode="replace"&gt;</code></dd></div>',
      '    <div><dt>Client framework JS</dt><dd><code>0 B</code> (native DPU) or surgical range patcher</dd></div>',
      '  </dl>',
      '</article>',
    ].join("\n"),
  },
  {
    id: "sec-bench",
    key: "bench",
    title: "3. Streaming vs. Blocking Latency Matrix",
    generatorLabel: "Telemetry table generator",
    defaultDelayMs: 260,
    reservedHeightPx: 192,
    orderIndex: 2,
    bodyHtml: [
      '<article class="dpu-section-body" data-section="sec-bench" data-patched="true">',
      '  <header class="dpu-sec-head">',
      '    <h3>3. Streaming vs. Blocking Latency Matrix</h3>',
      '    <span class="dpu-badge">Mid-stream completion</span>',
      '  </header>',
      '  <div class="table-wrap">',
      '    <table class="dpu-mini-table">',
      '      <thead><tr><th>Strategy</th><th>TTFB</th><th>First Section</th><th>DOM Churn</th></tr></thead>',
      '      <tbody>',
      '        <tr><td>DPU Out-of-Order</td><td>Immediate skeleton</td><td>Min(section latency)</td><td>Surgical comment range</td></tr>',
      '        <tr><td>Eager JS Re-render</td><td>Immediate skeleton</td><td>Min(section latency)</td><td>Full subtree rebuild per chunk</td></tr>',
      '        <tr><td>Blocking SSR</td><td>Max(section latency)</td><td>Max(section latency)</td><td>Single parse at EOF</td></tr>',
      '      </tbody>',
      '    </table>',
      '  </div>',
      '</article>',
    ].join("\n"),
  },
  {
    id: "sec-notes",
    key: "notes",
    title: "4. Edge Buffering & Proxy Flush Notes",
    generatorLabel: "Worker header check",
    defaultDelayMs: 160,
    reservedHeightPx: 148,
    orderIndex: 3,
    bodyHtml: [
      '<article class="dpu-section-body" data-section="sec-notes" data-patched="true">',
      '  <header class="dpu-sec-head">',
      '    <h3>4. Edge Buffering &amp; Proxy Flush Notes</h3>',
      '    <span class="dpu-badge">Fast edge chunk</span>',
      '  </header>',
      '  <p>Streaming HTML requires <code>Cache-Control: no-cache, no-transform</code> and <code>X-Accel-Buffering: no</code> over a Cloudflare Worker <code>TransformStream</code> so reverse proxies do not coalesce chunks until EOF.</p>',
      '  <p>Verify chunk arrival timestamps in the wire timeline below: genuine incremental flushing produces distinct arrival deltas matching each generator delay.</p>',
      '</article>',
    ].join("\n"),
  },
  {
    id: "sec-conclusion",
    key: "conclusion",
    title: "5. Bottom Conclusion (Fastest Chunk)",
    generatorLabel: "Cached conclusion generator",
    defaultDelayMs: 80,
    reservedHeightPx: 152,
    orderIndex: 4,
    bodyHtml: [
      '<article class="dpu-section-body" data-section="sec-conclusion" data-patched="true">',
      '  <header class="dpu-sec-head">',
      '    <h3>5. Bottom Conclusion (Fastest Chunk)</h3>',
      '    <span class="dpu-badge dpu-badge-fast">Arrives first · 80ms default</span>',
      '  </header>',
      '  <p>This bottom section resolves first while upper sections are still pending. In document order it sits at position 5, demonstrating that network completion order and DOM reading order are decoupled.</p>',
      '  <p>Type in the focus-probe input directly above this box while sections 1–4 stream in to verify surgical range patching preserves active element focus and cursor selection.</p>',
      '</article>',
    ].join("\n"),
  },
];

export const XSS_PROBE_SECTION_ID = "sec-xss";

export function buildXssProbePayloadHtml(): string {
  // Intentionally includes executable XSS test vectors delivered as streaming HTML data.
  // Browser patcher sanitizes via native Element.prototype.setHTML() or DOMParser allowlist.
  const imgTag = "<img src=x on" + "error=alert(1)>";
  const scriptTag = "<scr" + "ipt>window.__pwned=1</scr" + "ipt>";
  const jsLink = '<a href="javascript:evil()">Adversarial JS Link (href stripped)</a>';
  return [
    '<article class="dpu-section-body dpu-xss-body" data-section="sec-xss" data-patched="true">',
    '  <header class="dpu-sec-head">',
    '    <h3>6. Adversarial XSS Chunk Probe</h3>',
    '    <span class="dpu-badge dpu-badge-danger">Injected untrusted chunk</span>',
    '  </header>',
    `  <div class="dpu-xss-surface">${imgTag}${scriptTag}${jsLink}</div>`,
    '  <p>Safe text surviving sanitization: executable elements, inline event handlers, and <code>javascript:</code> URLs were stripped before DOM insertion while preserving this paragraph.</p>',
    '</article>',
  ].join("\n");
}

export const STREAM_PRESETS: readonly StreamPreset[] = [
  {
    id: "out-of-order-default",
    label: "Default Out-of-Order (80ms -> 520ms)",
    description: "Bottom Conclusion resolves at 80ms while Top Summary finishes last at 520ms.",
    delays: [520, 380, 260, 160, 80],
    xss: false,
    xssDelayMs: 200,
    recommendedReserve: true,
  },
  {
    id: "cls-trap-unreserved",
    label: "CLS Trap (Top Late 700ms, Unreserved)",
    description: "Bottom settles at 40ms; large top chunks arrive 360ms–700ms later to reproduce CLS > 0.1 when min-height reservation is off.",
    delays: [700, 540, 360, 120, 40],
    xss: false,
    xssDelayMs: 200,
    recommendedReserve: false,
  },
  {
    id: "xss-chunk-probe",
    label: "Adversarial XSS Chunk Injection",
    description: "Injects <img onerror>, <script>, and javascript: href at 180ms to verify Sanitizer / setHTML() vector stripping.",
    delays: [480, 340, 220, 140, 60],
    xss: true,
    xssDelayMs: 180,
    recommendedReserve: true,
  },
  {
    id: "top-down-append",
    label: "In-Order Top-Down (No Upper Expansion)",
    description: "Sections complete in reading order (60ms -> 420ms), avoiding upward layout shifts even without reserved heights.",
    delays: [60, 140, 220, 320, 420],
    xss: false,
    xssDelayMs: 200,
    recommendedReserve: false,
  },
  {
    id: "slow-tail-comparison",
    label: "Slow-Tail 1200ms (vs. Blocking SSR)",
    description: "Fastest section paints at 60ms while the slowest takes 1200ms—highlighting streaming TTFB gains over blocking SSR.",
    delays: [1200, 850, 420, 180, 60],
    xss: false,
    xssDelayMs: 300,
    recommendedReserve: true,
  },
];

export function clampDelay(raw: unknown, fallback: number): number {
  const num = Number(raw);
  if (!Number.isFinite(num)) {
    return fallback;
  }
  return Math.max(0, Math.min(MAX_DELAY_MS, Math.round(num)));
}

export function parseStreamConfig(searchParams: URLSearchParams): StreamConfig {
  const delaysParam = searchParams.get("delays");
  const parsedDelays = delaysParam
    ? delaysParam.split(",").map((part) => part.trim())
    : [];

  const xssRaw = (searchParams.get("xss") || "").toLowerCase();
  const xssEnabled = xssRaw === "1" || xssRaw === "true" || xssRaw === "yes";
  const modeParam = (searchParams.get("mode") || "dpu").toLowerCase();
  const mode: "dpu" | "blocking" = modeParam === "blocking" ? "blocking" : "dpu";
  const formatParam = (searchParams.get("format") || "fragment").toLowerCase();
  const format: "fragment" | "document" = formatParam === "document" ? "document" : "fragment";
  const reserveParam = (searchParams.get("reserve") || "1").toLowerCase();
  const reserveHeights = !(reserveParam === "0" || reserveParam === "false");

  const sections: ScheduledSection[] = ARTICLE_SECTIONS.map((spec, idx) => {
    const namedOverride = searchParams.get(spec.key) ?? searchParams.get(spec.id);
    const positionalOverride = parsedDelays[idx];
    const delayMs =
      namedOverride !== null
        ? clampDelay(namedOverride, spec.defaultDelayMs)
        : positionalOverride !== undefined && positionalOverride !== ""
          ? clampDelay(positionalOverride, spec.defaultDelayMs)
          : spec.defaultDelayMs;

    return {
      id: spec.id,
      title: spec.title,
      generatorLabel: spec.generatorLabel,
      orderIndex: spec.orderIndex,
      delayMs,
      reservedHeightPx: spec.reservedHeightPx,
      bodyHtml: spec.bodyHtml,
      isXssProbe: false,
    };
  });

  if (xssEnabled) {
    const xssDelayMs = clampDelay(
      searchParams.get("xssDelay") ?? parsedDelays[5] ?? 180,
      180
    );
    sections.push({
      id: XSS_PROBE_SECTION_ID,
      title: "6. Adversarial XSS Chunk Probe",
      generatorLabel: "Untrusted adversarial chunk",
      orderIndex: sections.length,
      delayMs: xssDelayMs,
      reservedHeightPx: 140,
      bodyHtml: buildXssProbePayloadHtml(),
      isXssProbe: true,
    });
  }

  return {
    sections,
    mode,
    format,
    xssEnabled,
    reserveHeights,
  };
}

export function renderSkeletonFragment(config: StreamConfig): string {
  const parts: string[] = [
    '<div class="dpu-article-shell" data-stream-mode="' +
      config.mode +
      '" data-reserve="' +
      (config.reserveHeights ? "1" : "0") +
      '">',
  ];

  for (let i = 0; i < config.sections.length; i += 1) {
    const sec = config.sections[i];
    if (sec.id === "sec-conclusion") {
      parts.push(
        [
          '  <div class="dpu-focus-probe-slot" data-focus-anchor="1">',
          '    <label for="stream-focus-input" class="dpu-focus-label">Mid-stream focus probe (type here while chunks patch above &amp; below):</label>',
          '    <input id="stream-focus-input" class="dpu-focus-input" type="text" placeholder="Type mid-stream to verify focus preservation..." autocomplete="off">',
          '  </div>',
        ].join("\n")
      );
    }

    const slotClass = sec.isXssProbe
      ? "dpu-slot dpu-slot-pending dpu-slot-xss"
      : "dpu-slot dpu-slot-pending";

    parts.push(
      [
        `  <section class="${slotClass}" data-slot-id="${sec.id}" data-order-index="${sec.orderIndex}" data-target-delay="${sec.delayMs}">`,
        `    <?start id="${sec.id}"?>`,
        `    <div class="dpu-placeholder" data-placeholder-for="${sec.id}">`,
        `      <span class="dpu-placeholder-title">${sec.title}</span>`,
        `      <span class="dpu-placeholder-meta">Streaming pending (${sec.delayMs}ms configured · ${sec.generatorLabel})…</span>`,
        `    </div>`,
        `    <?end?>`,
        `  </section>`,
      ].join("\n")
    );
  }

  parts.push("</div>\n");
  return parts.join("\n");
}

export function renderPatchTemplateChunk(
  section: ScheduledSection,
  seq: number,
  emittedElapsedMs: number
): string {
  const xssAttr = section.isXssProbe ? ' data-xss-probe="1"' : "";
  return [
    `<template for="${section.id}" patch-mode="replace" data-seq="${seq}" data-order-index="${section.orderIndex}" data-delay-ms="${section.delayMs}" data-emitted-ms="${emittedElapsedMs}"${xssAttr}>`,
    section.bodyHtml,
    `</template>\n`,
  ].join("\n");
}

export function renderDocumentPreamble(config: StreamConfig): string {
  return [
    "<!DOCTYPE html>",
    '<html lang="en">',
    "<head>",
    '  <meta charset="utf-8">',
    '  <meta name="viewport" content="width=device-width, initial-scale=1.0">',
    "  <title>DPU Live Streaming Document</title>",
    '  <link rel="stylesheet" href="/styles.css">',
    "</head>",
    '<body class="dpu-raw-doc">',
    '  <main class="container page-main">',
    `    <p class="mono-label">Native DPU HTTP stream (${config.mode} mode · ${config.sections.length} sections · delays=${config.sections.map((s) => s.delayMs).join(",")}ms)</p>`,
    "",
  ].join("\n");
}

export function renderDocumentEpilogue(): string {
  return "\n  </main>\n</body>\n</html>\n";
}

function sleep(ms: number): Promise<void> {
  if (ms <= 0) {
    return Promise.resolve();
  }
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function createArticleStream(config: StreamConfig): {
  readable: ReadableStream<Uint8Array>;
  done: Promise<void>;
} {
  const encoder = new TextEncoder();
  const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>();
  const writer = writable.getWriter();
  const startedAt = Date.now();

  const done = (async () => {
    try {
      if (config.mode === "blocking") {
        // Blocking SSR waits for the slowest section before flushing any HTML bytes.
        const maxDelay = config.sections.reduce(
          (max, sec) => Math.max(max, sec.delayMs),
          0
        );
        await sleep(maxDelay);
        const chunks: string[] = [];
        if (config.format === "document") {
          chunks.push(renderDocumentPreamble(config));
        }
        chunks.push(renderSkeletonFragment(config));
        const elapsed = Date.now() - startedAt;
        for (let i = 0; i < config.sections.length; i += 1) {
          chunks.push(renderPatchTemplateChunk(config.sections[i], i + 1, elapsed));
        }
        if (config.format === "document") {
          chunks.push(renderDocumentEpilogue());
        }
        await writer.write(encoder.encode(chunks.join("\n")));
        await writer.close();
        return;
      }

      // Out-of-order streaming mode: flush skeleton immediately (TTFB ~ 0ms)
      const initialParts: string[] = [];
      if (config.format === "document") {
        initialParts.push(renderDocumentPreamble(config));
      }
      initialParts.push(renderSkeletonFragment(config));
      await writer.write(encoder.encode(initialParts.join("")));

      // Launch parallel variable-latency generators and flush each <template for="...">
      // chunk in completion order (fastest first).
      let writeChain = Promise.resolve();
      let seqCounter = 0;

      const tasks = config.sections.map((section) =>
        sleep(section.delayMs).then(() => {
          writeChain = writeChain.then(async () => {
            seqCounter += 1;
            const elapsed = Date.now() - startedAt;
            const patch = renderPatchTemplateChunk(section, seqCounter, elapsed);
            await writer.write(encoder.encode(patch));
          });
          return writeChain;
        })
      );

      await Promise.all(tasks);
      await writeChain;

      if (config.format === "document") {
        await writer.write(encoder.encode(renderDocumentEpilogue()));
      }
      await writer.close();
    } catch (error) {
      try {
        await writer.abort(error);
      } catch {
        // Stream may already be closed/aborted by client disconnect.
      }
    }
  })();

  return { readable, done };
}
