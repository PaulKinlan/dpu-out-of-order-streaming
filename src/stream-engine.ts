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
    title: "Live Lisbon Weather & Weekend Overview",
    generatorLabel: "Live weather & forecast API",
    defaultDelayMs: 520,
    reservedHeightPx: 224,
    orderIndex: 0,
    bodyHtml: [
      '<article class="dpu-section-body dpu-weather-card" data-section="sec-intro" data-patched="true">',
      '  <header class="dpu-sec-head">',
      '    <div>',
      '      <span class="dpu-sec-kicker">Top of Guide · Live Weather &amp; Overview</span>',
      '      <h3>Lisbon Weekend Forecast: 22°C, Clear Tagus Breeze</h3>',
      '    </div>',
      '    <span class="dpu-badge dpu-badge-slow">Slowest chunk · 520 ms default</span>',
      '  </header>',
      '  <dl class="dpu-meta-grid dpu-weather-grid">',
      '    <div><dt>Temperature</dt><dd><strong>22°C</strong> (coastal breeze)</dd></div>',
      '    <div><dt>Sunset</dt><dd><strong>20:14 WEST</strong> · Santa Catarina</dd></div>',
      '    <div><dt>River Crossing</dt><dd>Cacilhas ferry every 15 min</dd></div>',
      '  </dl>',
      '  <p>Two days in Lisbon cover steep cobblestone hills in Alfama, riverfront monuments in Belém, and late dinners along the Tagus. Start near the upper viewpoints before noon while tram queues stay short, then head down toward Baixa and Cais do Sodré before sunset.</p>',
      '</article>',
    ].join("\n"),
  },
  {
    id: "sec-intent",
    key: "intent",
    title: "Day 1: Alfama Hills, Miradouros & Tram 28",
    generatorLabel: "Route & stops service",
    defaultDelayMs: 380,
    reservedHeightPx: 212,
    orderIndex: 1,
    bodyHtml: [
      '<article class="dpu-section-body" data-section="sec-intent" data-patched="true">',
      '  <header class="dpu-sec-head">',
      '    <div>',
      '      <span class="dpu-sec-kicker">Day 1 Itinerary</span>',
      '      <h3>Alfama Hills, Miradouros &amp; Tram 28</h3>',
      '    </div>',
      '    <span class="dpu-badge">Route service · 380 ms default</span>',
      '  </header>',
      '  <p>Walk uphill from Martim Moniz or board Tram 28E before 08:30 to reach Graça ahead of midday crowds. Follow the azulejo alleys down past Castelo de São Jorge and Lisbon Cathedral toward Terreiro do Paço.</p>',
      '  <dl class="dpu-meta-grid">',
      '    <div><dt>09:00 Morning</dt><dd>Miradouro da Graça &amp; Senhora do Monte</dd></div>',
      '    <div><dt>13:00 Midday</dt><dd>Castelo de São Jorge &amp; Alfama stairs</dd></div>',
      '    <div><dt>19:30 Evening</dt><dd>Acoustic Fado house near Largo do Chafariz</dd></div>',
      '  </dl>',
      '</article>',
    ].join("\n"),
  },
  {
    id: "sec-bench",
    key: "bench",
    title: "Neighborhood Transfer & Fare Cheat Sheet",
    generatorLabel: "Live fare & route table",
    defaultDelayMs: 260,
    reservedHeightPx: 228,
    orderIndex: 2,
    bodyHtml: [
      '<article class="dpu-section-body" data-section="sec-bench" data-patched="true">',
      '  <header class="dpu-sec-head">',
      '    <div>',
      '      <span class="dpu-sec-kicker">Getting Around</span>',
      '      <h3>Neighborhood Transfer &amp; Fare Cheat Sheet</h3>',
      '    </div>',
      '    <span class="dpu-badge">Fare table · 260 ms default</span>',
      '  </header>',
      '  <div class="table-wrap">',
      '    <table class="dpu-mini-table">',
      '      <thead><tr><th>Route</th><th>Transit Line</th><th>Travel Time</th><th>Navegante Fare</th></tr></thead>',
      '      <tbody>',
      '        <tr><td>Baixa -&gt; Belém</td><td>Tram 15E</td><td>22 min</td><td>€1.65</td></tr>',
      '        <tr><td>Cais do Sodré -&gt; Cascais</td><td>CP Coastal Train</td><td>38 min</td><td>€2.40</td></tr>',
      '        <tr><td>Airport -&gt; Rossio</td><td>Metro Red -&gt; Green</td><td>28 min</td><td>€1.80</td></tr>',
      '      </tbody>',
      '    </table>',
      '  </div>',
      '</article>',
    ].join("\n"),
  },
  {
    id: "sec-notes",
    key: "notes",
    title: "Where to Eat: Pastéis, Tascas & Riverfront",
    generatorLabel: "Cached dining picks",
    defaultDelayMs: 160,
    reservedHeightPx: 176,
    orderIndex: 3,
    bodyHtml: [
      '<article class="dpu-section-body" data-section="sec-notes" data-patched="true">',
      '  <header class="dpu-sec-head">',
      '    <div>',
      '      <span class="dpu-sec-kicker">Food &amp; Coffee</span>',
      '      <h3>Where to Eat: Pastéis, Tascas &amp; Riverfront</h3>',
      '    </div>',
      '    <span class="dpu-badge">Cached picks · 160 ms default</span>',
      '  </header>',
      '  <p>Order warm pastéis de nata with cinnamon at Pastéis de Belém before 09:00, grab a €3.50 pork bifana at As Bifanas do Afonso near Praça da Figueira, and share grilled sardines at a neighborhood tasca in Bica.</p>',
      '  <p>Book riverside seafood counters a day ahead on weekends; walk-in seats open earliest right at 19:00.</p>',
      '</article>',
    ].join("\n"),
  },
  {
    id: "sec-conclusion",
    key: "conclusion",
    title: "Local Transit & Airport Essentials",
    generatorLabel: "Edge-cached transit card",
    defaultDelayMs: 80,
    reservedHeightPx: 176,
    orderIndex: 4,
    bodyHtml: [
      '<article class="dpu-section-body" data-section="sec-conclusion" data-patched="true">',
      '  <header class="dpu-sec-head">',
      '    <div>',
      '      <span class="dpu-sec-kicker">Bottom of Guide · Edge-Cached Transit</span>',
      '      <h3>Local Transit &amp; Airport Essentials</h3>',
      '    </div>',
      '    <span class="dpu-badge dpu-badge-fast">Paints first · 80 ms default</span>',
      '  </header>',
      '  <p>Pick up a reusable green Navegante Occasional card (€0.50) at Aeroporto Metro station and load zapping credit for Metro, Carris trams, and Tagus ferries. Contactless bank cards also tap directly at Metro gates and buses.</p>',
      '  <p>This edge-cached bottom section renders first while the slow weather API at the top is still streaming—zero layout shift when slot heights are reserved.</p>',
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
  const jsLink = '<a href="javascript:evil()">Claim Free Lisbon Pass (javascript: href stripped)</a>';
  return [
    '<article class="dpu-section-body dpu-xss-body" data-section="sec-xss" data-patched="true">',
    '  <header class="dpu-sec-head">',
    '    <div>',
    '      <span class="dpu-sec-kicker">Untrusted Third-Party Ad / Review Slot</span>',
    '      <h3>Sponsored Traveler Review (Hostile XSS Chunk Neutralized)</h3>',
    '    </div>',
    '    <span class="dpu-badge dpu-badge-danger">Sanitized ?xss=1 chunk</span>',
    '  </header>',
    `  <div class="dpu-xss-surface">${imgTag}${scriptTag}${jsLink}</div>`,
    '  <p>Safe text surviving sanitization: "Great sunset view from Miradouro da Graça." Executable elements, inline event handlers, and <code>javascript:</code> URLs were stripped before DOM insertion.</p>',
    '</article>',
  ].join("\n");
}

export const STREAM_PRESETS: readonly StreamPreset[] = [
  {
    id: "out-of-order-default",
    label: "Stream Smoothly (Reserved Slot Heights · 80ms -> 520ms)",
    description: "Edge-cached Local Transit paints at 80ms while Live Weather & Overview fills above at 520ms with CLS 0.000.",
    delays: [520, 380, 260, 160, 80],
    xss: false,
    xssDelayMs: 200,
    recommendedReserve: true,
  },
  {
    id: "cls-trap-unreserved",
    label: "Break It: Auto-Height CLS Jump (Top Late 1150ms, Unreserved)",
    description: "Local Transit settles at 40ms; unreserved Weather & Day 1 slots expand at 640ms–1150ms (> 500ms post-click), driving CLS > 0.1.",
    delays: [1150, 880, 640, 160, 40],
    xss: false,
    xssDelayMs: 200,
    recommendedReserve: false,
  },
  {
    id: "xss-chunk-probe",
    label: "Inject Hostile Ad/Review XSS Chunk (?xss=1)",
    description: "Injects <img onerror>, <script>, and javascript: href at 180ms to verify setHTML() / allowlist vector stripping.",
    delays: [520, 380, 260, 160, 80],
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
    label: "Slow-Tail 1400ms (vs. Blocking SSR)",
    description: "Local Transit paints at 60ms while Live Weather takes 1400ms—highlighting streaming TTFB gains over blocking SSR.",
    delays: [1400, 960, 520, 220, 60],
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
      title: "Sponsored Traveler Review (Untrusted Ad Chunk)",
      generatorLabel: "Untrusted third-party ad slot",
      orderIndex: sections.length,
      delayMs: xssDelayMs,
      reservedHeightPx: 172,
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
          '    <div class="dpu-focus-head">',
          '      <label for="stream-focus-input" class="dpu-focus-label">Type your Lisbon packing note while it loads</label>',
          '      <span id="packing-note-status" class="dpu-focus-pill">DPU mode · Cursor stays intact</span>',
          '    </div>',
          '    <input id="stream-focus-input" class="dpu-focus-input" type="text" placeholder="e.g., Walking shoes for Alfama hills, Navegante card, light jacket..." autocomplete="off">',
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
        `      <div class="dpu-placeholder-head">`,
        `        <span class="dpu-placeholder-title">${sec.title}</span>`,
        `        <span class="dpu-placeholder-meta">Streaming (${sec.delayMs} ms · ${sec.generatorLabel})…</span>`,
        `      </div>`,
        `      <div class="dpu-skeleton-bars" aria-hidden="true">`,
        `        <span class="dpu-skel-line dpu-skel-wide"></span>`,
        `        <span class="dpu-skel-line dpu-skel-med"></span>`,
        `        <span class="dpu-skel-line dpu-skel-short"></span>`,
        `      </div>`,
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
    "  <title>48 Hours in Lisbon — Raw WICG DPU Stream</title>",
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
