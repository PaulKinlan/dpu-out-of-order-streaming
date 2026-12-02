import {
  detectDpuCapabilities,
  createDpuStreamParser,
  sanitizeHtmlToFragment,
  applyDpuPatch,
  computeStreamMetrics,
  renderEagerBaselineFullSubtree,
} from "./lib/dpu-stream.js";
import { highlightElement } from "./lib/syntax-highlight.js";

const isEmbedMode = new URLSearchParams(window.location.search).get("embed") === "1";
if (isEmbedMode) {
  document.documentElement.dataset.embed = "1";
}

if (window.parent !== window || isEmbedMode) {
  let lastPostedHeight = 0;
  let heightRaf = 0;
  const postHeight = () => {
    heightRaf = 0;
    const height = Math.ceil(document.documentElement.scrollHeight);
    if (Math.abs(height - lastPostedHeight) >= 4) {
      lastPostedHeight = height;
      window.parent.postMessage({ type: "aifocus:lab-height", height }, "*");
    }
  };
  const scheduleHeightPost = () => {
    if (!heightRaf) {
      heightRaf = window.requestAnimationFrame(postHeight);
    }
  };
  if (typeof ResizeObserver === "function" && document.body) {
    const observer = new ResizeObserver(scheduleHeightPost);
    observer.observe(document.body);
  }
  window.addEventListener("load", scheduleHeightPost);
  scheduleHeightPost();
}

/**
 * @typedef {{
 *   id: string,
 *   label: string,
 *   description: string,
 *   delays: number[],
 *   xss: boolean,
 *   xssDelayMs: number,
 *   recommendedReserve: boolean
 * }} PresetRecord
 */

/** @type {PresetRecord[]} */
const DEFAULT_PRESETS = [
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
    description: "Bottom settles at 40ms; large top chunks arrive 360ms–700ms later to reproduce CLS > 0.1.",
    delays: [700, 540, 360, 120, 40],
    xss: false,
    xssDelayMs: 200,
    recommendedReserve: false,
  },
  {
    id: "xss-chunk-probe",
    label: "Adversarial XSS Chunk Injection",
    description: "Injects <img onerror>, <script>, and javascript: href at 180ms.",
    delays: [480, 340, 220, 140, 60],
    xss: true,
    xssDelayMs: 180,
    recommendedReserve: true,
  },
  {
    id: "top-down-append",
    label: "In-Order Top-Down (No Upper Expansion)",
    description: "Sections complete in reading order (60ms -> 420ms).",
    delays: [60, 140, 220, 320, 420],
    xss: false,
    xssDelayMs: 200,
    recommendedReserve: false,
  },
  {
    id: "slow-tail-comparison",
    label: "Slow-Tail 1200ms (vs. Blocking SSR)",
    description: "Fastest section paints at 60ms while slowest takes 1200ms.",
    delays: [1200, 850, 420, 180, 60],
    xss: false,
    xssDelayMs: 300,
    recommendedReserve: true,
  },
];

const SECTION_LABELS = [
  { id: "sec-intro", title: "1. Executive Summary (Late Top Chunk)" },
  { id: "sec-intent", title: "2. Semantic Intent Slot (Headless Separation)" },
  { id: "sec-bench", title: "3. Streaming vs. Blocking Latency Matrix" },
  { id: "sec-notes", title: "4. Edge Buffering & Proxy Flush Notes" },
  { id: "sec-conclusion", title: "5. Bottom Conclusion (Fastest Chunk)" },
];

const capabilities = detectDpuCapabilities(window);

const state = {
  presets: [...DEFAULT_PRESETS],
  activeAbort: /** @type {AbortController | null} */ (null),
  running: false,
  clsTotal: 0,
  clsEntries: /** @type {Array<{ value: number, startTime: number, hadRecentInput: boolean, sources: string[] }>} */ ([]),
  loafEntries: /** @type {Array<{ duration: number, blockingDuration: number, startTime: number }>} */ ([]),
  lastBlockingCompleteMs: /** @type {number | null} */ (null),
};

const dom = {
  capDpuPill: document.getElementById("cap-dpu-pill"),
  capSetHtmlPill: document.getElementById("cap-sethtml-pill"),
  capObsPill: document.getElementById("cap-obs-pill"),
  tryFeedback: document.getElementById("try-feedback"),
  tryStep1: document.getElementById("try-step-1"),
  tryStep2: document.getElementById("try-step-2"),
  tryStep3: document.getElementById("try-step-3"),
  streamStatePill: document.getElementById("stream-state-pill"),
  capabilityNotice: document.getElementById("capability-notice"),
  configForm: /** @type {HTMLFormElement | null} */ (document.getElementById("stream-config-form")),
  presetSelect: /** @type {HTMLSelectElement | null} */ (document.getElementById("preset-select")),
  engineModeSelect: /** @type {HTMLSelectElement | null} */ (document.getElementById("engine-mode-select")),
  heightModeSelect: /** @type {HTMLSelectElement | null} */ (document.getElementById("height-mode-select")),
  transportModeSelect: /** @type {HTMLSelectElement | null} */ (document.getElementById("transport-mode-select")),
  delayIntro: /** @type {HTMLInputElement | null} */ (document.getElementById("delay-intro")),
  delayIntent: /** @type {HTMLInputElement | null} */ (document.getElementById("delay-intent")),
  delayBench: /** @type {HTMLInputElement | null} */ (document.getElementById("delay-bench")),
  delayNotes: /** @type {HTMLInputElement | null} */ (document.getElementById("delay-notes")),
  delayConclusion: /** @type {HTMLInputElement | null} */ (document.getElementById("delay-conclusion")),
  xssToggle: /** @type {HTMLInputElement | null} */ (document.getElementById("xss-probe-toggle")),
  runStreamBtn: /** @type {HTMLButtonElement | null} */ (document.getElementById("run-stream-btn")),
  runBlockingBtn: /** @type {HTMLButtonElement | null} */ (document.getElementById("run-blocking-btn")),
  testFocusBtn: /** @type {HTMLButtonElement | null} */ (document.getElementById("test-focus-btn")),
  rawStreamLink: /** @type {HTMLAnchorElement | null} */ (document.getElementById("raw-stream-link")),
  metricTtfb: document.getElementById("metric-ttfb"),
  metricTtfbSub: document.getElementById("metric-ttfb-sub"),
  metricInversions: document.getElementById("metric-inversions"),
  metricOrderSub: document.getElementById("metric-order-sub"),
  metricCls: document.getElementById("metric-cls"),
  metricClsSub: document.getElementById("metric-cls-sub"),
  metricChurn: document.getElementById("metric-churn"),
  metricLoafSub: document.getElementById("metric-loaf-sub"),
  metricFocus: document.getElementById("metric-focus"),
  metricFocusSub: document.getElementById("metric-focus-sub"),
  metricXss: document.getElementById("metric-xss"),
  metricXssSub: document.getElementById("metric-xss-sub"),
  dpuEngineBadge: document.getElementById("dpu-engine-badge"),
  baselineStatsBadge: document.getElementById("baseline-stats-badge"),
  dpuPreviewRoot: document.getElementById("dpu-preview-root"),
  baselinePreviewRoot: document.getElementById("baseline-preview-root"),
  wireSummaryPill: document.getElementById("wire-summary-pill"),
  chunkTimelineTbody: document.getElementById("chunk-timeline-tbody"),
  wireRawOutput: document.getElementById("wire-raw-output"),
  xssTelemetryJson: document.getElementById("xss-telemetry-json"),
  xssRawChunk: document.getElementById("xss-raw-chunk"),
  obsCountsLabel: document.getElementById("obs-counts-label"),
  resetObsBtn: document.getElementById("reset-obs-btn"),
  observerLogOutput: document.getElementById("observer-log-output"),
  libSourceCode: document.getElementById("lib-source-code"),
};

/**
 * Safely clear all children of an element using DOM child removal.
 * @param {Element | null} el
 */
function clearChildren(el) {
  if (!el) {
    return;
  }
  while (el.firstChild) {
    el.removeChild(el.firstChild);
  }
}

/**
 * @param {HTMLElement | null} el
 * @param {string} text
 * @param {"pill-ok" | "pill-warn" | "pill-danger" | "pill-neutral"} cls
 */
function setPill(el, text, cls) {
  if (!el) {
    return;
  }
  el.textContent = text;
  el.className = `pill ${cls}`;
}

/**
 * @param {HTMLElement | null} valueEl
 * @param {"metric-ok" | "metric-warn" | "metric-danger" | ""} stateCls
 */
function setMetricCardState(valueEl, stateCls) {
  const card = valueEl ? valueEl.closest(".metric-card") : null;
  if (!card) {
    return;
  }
  card.classList.remove("metric-ok", "metric-warn", "metric-danger");
  if (stateCls) {
    card.classList.add(stateCls);
  }
}

function updateCapabilityUI() {
  setPill(
    dom.capDpuPill,
    capabilities.nativeDpu ? "Native DPU: Detected" : "Native DPU: Absent (Polyfill)",
    capabilities.nativeDpu ? "pill-ok" : "pill-warn"
  );
  setPill(
    dom.capSetHtmlPill,
    capabilities.nativeSetHtml ? "setHTML(): Native Sanitizer" : "setHTML(): DOMParser Allowlist",
    capabilities.nativeSetHtml ? "pill-ok" : "pill-warn"
  );
  const obsLabel =
    capabilities.layoutShiftApi && capabilities.loafApi
      ? "CLS + LoAF: Live"
      : capabilities.layoutShiftApi
        ? "CLS: Live (LoAF n/a)"
        : "Observers: Fallback timing";
  setPill(
    dom.capObsPill,
    obsLabel,
    capabilities.layoutShiftApi ? "pill-ok" : "pill-neutral"
  );

  updateEngineCapabilityNotice();
}

function updateEngineCapabilityNotice() {
  if (!dom.capabilityNotice || !dom.engineModeSelect) {
    return;
  }
  const selected = dom.engineModeSelect.value;
  dom.capabilityNotice.classList.remove("notice-ok", "notice-warn", "notice-danger");

  if (selected === "native") {
    if (capabilities.nativeSetHtml) {
      dom.capabilityNotice.classList.add("notice-ok");
      dom.capabilityNotice.textContent =
        "Native Element.prototype.setHTML() + Sanitizer API detected. Patches will sanitize through native setHTML() into surgical Comment ranges.";
    } else {
      dom.capabilityNotice.classList.add("notice-warn");
      dom.capabilityNotice.textContent =
        "Strict Native mode selected, but this browser does not expose Element.prototype.setHTML() + Sanitizer (or WICG native DPU). Streaming will report the missing native capability honestly without spoofing native execution; switch to Auto or Polyfill to run the DOMParser allowlist patcher.";
    }
    return;
  }

  if (selected === "polyfill") {
    dom.capabilityNotice.textContent =
      "Polyfill mode active: fetch().body.getReader() parses <template for> chunks incrementally and sanitizes via inert DOMParser('text/html') + strict allowlist Document node creation (zero unsafe HTML string-injection sinks).";
    return;
  }

  dom.capabilityNotice.classList.add("notice-ok");
  dom.capabilityNotice.textContent = capabilities.nativeSetHtml
    ? "Auto mode: native Element.prototype.setHTML() + Sanitizer API detected and active for incoming DPU chunks."
    : "Auto mode: native setHTML() absent in this engine; running DOMParser('text/html') + strict element/attribute allowlist sanitizer over fetch().body.getReader().";
}

function readCurrentDelays() {
  return [
    Math.max(0, Math.min(3000, Number(dom.delayIntro?.value ?? 520) || 0)),
    Math.max(0, Math.min(3000, Number(dom.delayIntent?.value ?? 380) || 0)),
    Math.max(0, Math.min(3000, Number(dom.delayBench?.value ?? 260) || 0)),
    Math.max(0, Math.min(3000, Number(dom.delayNotes?.value ?? 160) || 0)),
    Math.max(0, Math.min(3000, Number(dom.delayConclusion?.value ?? 80) || 0)),
  ];
}

/**
 * @param {{
 *   delays?: number[],
 *   mode?: string,
 *   reserve?: boolean,
 *   xss?: boolean,
 *   format?: string
 * }} [overrides]
 */
function buildStreamUrl(overrides = {}) {
  const delays = overrides.delays || readCurrentDelays();
  const mode = overrides.mode || dom.transportModeSelect?.value || "dpu";
  const reserve =
    overrides.reserve !== undefined
      ? overrides.reserve
      : (dom.heightModeSelect?.value || "reserved") === "reserved";
  const xss =
    overrides.xss !== undefined ? overrides.xss : Boolean(dom.xssToggle?.checked);
  const format = overrides.format || "fragment";

  const params = new URLSearchParams();
  params.set("delays", delays.join(","));
  params.set("mode", mode);
  params.set("reserve", reserve ? "1" : "0");
  params.set("format", format);
  if (xss) {
    params.set("xss", "1");
    params.set("xssDelay", "180");
  }
  return `/stream/article?${params.toString()}`;
}

function syncRawStreamLink() {
  if (dom.rawStreamLink) {
    dom.rawStreamLink.href = buildStreamUrl({ format: "document" });
  }
}

function renderObserverLog() {
  if (dom.obsCountsLabel) {
    dom.obsCountsLabel.textContent = `${state.clsEntries.length} layout-shift entries · ${state.loafEntries.length} LoAF entries`;
  }
  if (dom.metricCls) {
    dom.metricCls.textContent = state.clsTotal.toFixed(4);
    const overThreshold = state.clsTotal > 0.1;
    setMetricCardState(
      dom.metricCls,
      overThreshold ? "metric-danger" : state.clsTotal > 0.01 ? "metric-warn" : "metric-ok"
    );
    if (dom.metricClsSub) {
      dom.metricClsSub.textContent = overThreshold
        ? `FALSIFY TRIGGERED (> 0.100 across ${state.clsEntries.length} shifts)`
        : `Within budget (${state.clsEntries.length} shifts observed)`;
    }
  }
  if (dom.observerLogOutput) {
    const payload = {
      cumulativeLayoutShift: Number(state.clsTotal.toFixed(5)),
      clsThresholdExceeded: state.clsTotal > 0.1,
      layoutShiftEntries: state.clsEntries.slice(-20),
      longAnimationFrameEntries: state.loafEntries.slice(-20),
    };
    highlightElement(dom.observerLogOutput, JSON.stringify(payload, null, 2), "json");
  }
}

function resetObserverCounters() {
  state.clsTotal = 0;
  state.clsEntries = [];
  state.loafEntries = [];
  renderObserverLog();
}

function setupPerformanceObservers() {
  if (typeof PerformanceObserver !== "function") {
    return;
  }

  if (capabilities.layoutShiftApi) {
    try {
      const clsObserver = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          const shift = /** @type {any} */ (entry);
          if (shift.hadRecentInput) {
            continue;
          }
          const val = Number(shift.value || 0);
          state.clsTotal += val;
          const sources = Array.isArray(shift.sources)
            ? shift.sources
                .map((/** @type {any} */ s) => {
                  const node = s && s.node;
                  if (!node || !(node instanceof Element)) {
                    return "unknown";
                  }
                  const slot = node.closest("[data-slot-id]");
                  return slot
                    ? `${node.tagName.toLowerCase()}[${slot.getAttribute("data-slot-id")}]`
                    : node.id
                      ? `${node.tagName.toLowerCase()}#${node.id}`
                      : node.tagName.toLowerCase();
                })
                .slice(0, 4)
            : [];
          state.clsEntries.push({
            value: Number(val.toFixed(5)),
            startTime: Math.round(entry.startTime),
            hadRecentInput: false,
            sources,
          });
        }
        renderObserverLog();
      });
      clsObserver.observe({ type: "layout-shift", buffered: false });
    } catch {
      // Ignore unsupported observer configuration.
    }
  }

  if (capabilities.loafApi) {
    try {
      const loafObserver = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          const loaf = /** @type {any} */ (entry);
          state.loafEntries.push({
            duration: Number((entry.duration || 0).toFixed(2)),
            blockingDuration: Number((loaf.blockingDuration || 0).toFixed(2)),
            startTime: Math.round(entry.startTime),
          });
        }
        renderObserverLog();
      });
      loafObserver.observe({ type: "long-animation-frame", buffered: false });
    } catch {
      // Ignore unsupported observer configuration.
    }
  }
}

/**
 * Append a chronological chunk row to the timeline table using safe DOM creation.
 * @param {{
 *   seq: string,
 *   sectionId: string,
 *   docSlot: string,
 *   delayLabel: string,
 *   arrivedMs: string,
 *   bytes: number,
 *   dpuPatchLabel: string,
 *   eagerLabel: string
 * }} row
 */
function appendTimelineRow(row) {
  if (!dom.chunkTimelineTbody) {
    return;
  }
  const tr = document.createElement("tr");
  const cells = [
    row.seq,
    row.sectionId,
    row.docSlot,
    row.delayLabel,
    row.arrivedMs,
    `${row.bytes} B`,
    row.dpuPatchLabel,
    row.eagerLabel,
  ];
  for (let i = 0; i < cells.length; i += 1) {
    const td = document.createElement("td");
    td.textContent = cells[i];
    tr.appendChild(td);
  }
  dom.chunkTimelineTbody.appendChild(tr);
}

/**
 * @param {PresetRecord} preset
 */
function applyPresetToForm(preset) {
  if (dom.delayIntro) dom.delayIntro.value = String(preset.delays[0]);
  if (dom.delayIntent) dom.delayIntent.value = String(preset.delays[1]);
  if (dom.delayBench) dom.delayBench.value = String(preset.delays[2]);
  if (dom.delayNotes) dom.delayNotes.value = String(preset.delays[3]);
  if (dom.delayConclusion) dom.delayConclusion.value = String(preset.delays[4]);
  if (dom.xssToggle) dom.xssToggle.checked = Boolean(preset.xss);
  if (dom.heightModeSelect) {
    dom.heightModeSelect.value = preset.recommendedReserve ? "reserved" : "unreserved";
  }
  if (dom.transportModeSelect) {
    dom.transportModeSelect.value = "dpu";
  }
  syncRawStreamLink();
}

/**
 * Execute a real HTTP chunked stream run against GET /stream/article.
 * @param {{
 *   modeOverride?: "dpu" | "blocking",
 *   autoFocusProbe?: boolean
 * }} [runOpts]
 */
async function runLiveStream(runOpts = {}) {
  if (state.activeAbort) {
    state.activeAbort.abort();
  }
  const controller = new AbortController();
  state.activeAbort = controller;
  state.running = true;

  const engineMode = /** @type {"auto" | "native" | "polyfill"} */ (
    dom.engineModeSelect?.value || "auto"
  );
  const reserveHeights = (dom.heightModeSelect?.value || "reserved") === "reserved";
  const transportMode =
    runOpts.modeOverride ||
    /** @type {"dpu" | "blocking"} */ (dom.transportModeSelect?.value || "dpu");
  const xssEnabled = Boolean(dom.xssToggle?.checked);
  const delays = readCurrentDelays();

  // Honest strict-native check: never silently fake native setHTML/DPU if absent.
  if (engineMode === "native" && !capabilities.nativeSetHtml) {
    setPill(dom.streamStatePill, "Blocked: Native setHTML() unavailable", "pill-warn");
    setPill(dom.dpuEngineBadge, "Native Absent", "pill-warn");
    if (dom.tryFeedback) {
      dom.tryFeedback.textContent =
        "Native setHTML()/DPU is absent in this browser. Switch engine to Auto or Polyfill to patch.";
    }
    state.running = false;
    return;
  }

  resetObserverCounters();
  clearChildren(dom.chunkTimelineTbody);
  clearChildren(dom.dpuPreviewRoot);
  clearChildren(dom.baselinePreviewRoot);

  if (dom.dpuPreviewRoot) {
    dom.dpuPreviewRoot.setAttribute("data-reserve", reserveHeights ? "1" : "0");
  }
  if (dom.baselinePreviewRoot) {
    dom.baselinePreviewRoot.setAttribute("data-reserve", reserveHeights ? "1" : "0");
  }

  const streamUrl = buildStreamUrl({
    delays,
    mode: transportMode,
    reserve: reserveHeights,
    xss: xssEnabled,
    format: "fragment",
  });
  syncRawStreamLink();

  setPill(
    dom.streamStatePill,
    transportMode === "blocking" ? "Streaming: Blocking SSR…" : "Streaming: Live Chunks…",
    "pill-warn"
  );
  setPill(dom.dpuEngineBadge, `Mode: ${engineMode}`, "pill-neutral");
  setPill(dom.baselineStatsBadge, "Baseline: Running…", "pill-neutral");
  if (dom.tryFeedback) {
    dom.tryFeedback.textContent = `Fetching ${streamUrl}…`;
  }

  const parser = createDpuStreamParser();
  const decoder = new TextDecoder();
  const startedAt = performance.now();

  let skeletonAtMs = 0;
  let chunkCount = 0;
  let dpuTotalMs = 0;
  let dpuNodesRemoved = 0;
  let dpuNodesInserted = 0;
  let eagerTotalMs = 0;
  let eagerNodesRemoved = 0;
  let eagerNodesInserted = 0;
  let dpuFocusLostCount = 0;
  let eagerFocusLostCount = 0;
  let focusWasTested = false;

  /** @type {Array<{ targetId: string, orderIndex: number, receivedAtMs: number, delayMs: number, byteLength: number }>} */
  const patchRecords = [];
  /** @type {string[]} */
  const rawWireChunks = [];
  /** @type {Array<{ id: string, title: string, delayMs: number, html: string | null }>} */
  const baselineSlots = SECTION_LABELS.map((sec, idx) => ({
    id: sec.id,
    title: sec.title,
    delayMs: delays[idx],
    html: null,
  }));
  if (xssEnabled) {
    baselineSlots.push({
      id: "sec-xss",
      title: "6. Adversarial XSS Chunk Probe",
      delayMs: 180,
      html: null,
    });
  }

  /** @type {{ received: boolean, rawHtml: string, telemetry: any, pwnedType: string }} */
  const xssAudit = {
    received: false,
    rawHtml: "",
    telemetry: null,
    pwnedType: typeof (/** @type {any} */ (window).__pwned),
  };

  try {
    const response = await fetch(streamUrl, {
      method: "GET",
      cache: "no-store",
      signal: controller.signal,
    });

    const headerLines = [
      `HTTP/2 ${response.status} ${response.statusText}`,
      `content-type: ${response.headers.get("content-type") || ""}`,
      `cache-control: ${response.headers.get("cache-control") || ""}`,
      `x-accel-buffering: ${response.headers.get("x-accel-buffering") || ""}`,
      `x-dpu-stream-mode: ${response.headers.get("x-dpu-stream-mode") || ""}`,
      `x-dpu-delays: ${response.headers.get("x-dpu-delays") || ""}`,
      `x-dpu-xss-probe: ${response.headers.get("x-dpu-xss-probe") || ""}`,
      "",
    ];
    rawWireChunks.push(headerLines.join("\n"));

    if (!response.ok || !response.body) {
      throw new Error(`Stream failed with HTTP ${response.status}`);
    }

    const reader = response.body.getReader();

    while (true) {
      const { value, done } = await reader.read();
      if (done) {
        break;
      }
      const chunkText = decoder.decode(value, { stream: true });
      chunkCount += 1;
      const nowMs = performance.now() - startedAt;
      rawWireChunks.push(
        `<!-- [chunk #${chunkCount} @ +${Math.round(nowMs)}ms · ${value.byteLength} B] -->\n${chunkText}`
      );

      const events = parser.push(chunkText);
      for (const evt of events) {
        if (evt.type === "skeleton") {
          skeletonAtMs = performance.now() - startedAt;
          if (dom.dpuPreviewRoot) {
            // Render skeleton safely via DOMParser allowlist (preserving <?start?>/<?end?> Comments)
            const { fragment } = sanitizeHtmlToFragment(document, evt.html, {
              engineMode: "polyfill",
            });
            clearChildren(dom.dpuPreviewRoot);
            dom.dpuPreviewRoot.appendChild(fragment);
          }

          let eagerInitLabel = "—";
          if (dom.baselinePreviewRoot) {
            const initRes = renderEagerBaselineFullSubtree(
              dom.baselinePreviewRoot,
              baselineSlots,
              { reserveHeights, focusValue: "" }
            );
            eagerTotalMs += initRes.durationMs;
            eagerNodesInserted += initRes.nodesInserted;
            eagerInitLabel = `${initRes.durationMs.toFixed(2)}ms (+${initRes.nodesInserted})`;
          }

          if (runOpts.autoFocusProbe) {
            const dpuInput = /** @type {HTMLInputElement | null} */ (
              document.getElementById("stream-focus-input")
            );
            if (dpuInput) {
              dpuInput.focus();
              dpuInput.value = "typing-mid-stream";
              focusWasTested = true;
            }
          }

          appendTimelineRow({
            seq: "0",
            sectionId: `skeleton (${evt.markers.length} markers)`,
            docSlot: "0..N",
            delayLabel: transportMode === "blocking" ? "max(delays)" : "0 ms",
            arrivedMs: `${Math.round(skeletonAtMs)} ms`,
            bytes: evt.byteLength,
            dpuPatchLabel: "Initial mount",
            eagerLabel: eagerInitLabel,
          });
        } else if (evt.type === "patch") {
          const receivedAtMs = performance.now() - startedAt;
          patchRecords.push({
            targetId: evt.targetId,
            orderIndex: evt.orderIndex,
            receivedAtMs,
            delayMs: evt.delayMs,
            byteLength: evt.byteLength,
          });

          // Check focus before surgical DPU patch
          const dpuInputBefore = document.getElementById("stream-focus-input");
          const dpuFocusedBefore =
            Boolean(dpuInputBefore && document.activeElement === dpuInputBefore);
          if (dpuFocusedBefore) {
            focusWasTested = true;
          }

          let patchResult = {
            ok: false,
            engineUsed: "none",
            nodesRemoved: 0,
            nodesInserted: 0,
            durationMs: 0,
            telemetry: /** @type {any} */ (null),
          };
          if (dom.dpuPreviewRoot) {
            patchResult = applyDpuPatch(dom.dpuPreviewRoot, evt, { engineMode });
            dpuTotalMs += patchResult.durationMs;
            dpuNodesRemoved += patchResult.nodesRemoved;
            dpuNodesInserted += patchResult.nodesInserted;
          }

          if (dpuFocusedBefore && document.activeElement !== dpuInputBefore) {
            dpuFocusLostCount += 1;
          }

          // Update eager baseline slot and force full-container re-render
          const targetSlot = baselineSlots.find((s) => s.id === evt.targetId);
          if (targetSlot) {
            targetSlot.html = evt.rawHtml;
          }

          let eagerStepLabel = "—";
          if (dom.baselinePreviewRoot) {
            const baselineInputBefore = /** @type {HTMLInputElement | null} */ (
              document.getElementById("baseline-focus-input")
            );
            const currentFocusVal = baselineInputBefore ? baselineInputBefore.value : "";

            // When automated focus probe runs, also test baseline focus retention on chunk 2
            let temporarilyFocusedBaseline = false;
            if (runOpts.autoFocusProbe && patchRecords.length === 2 && baselineInputBefore) {
              baselineInputBefore.focus();
              temporarilyFocusedBaseline = true;
            }

            const eagerRes = renderEagerBaselineFullSubtree(
              dom.baselinePreviewRoot,
              baselineSlots,
              { reserveHeights, focusValue: currentFocusVal }
            );
            eagerTotalMs += eagerRes.durationMs;
            eagerNodesRemoved += eagerRes.nodesRemoved;
            eagerNodesInserted += eagerRes.nodesInserted;
            if (eagerRes.focusLost) {
              eagerFocusLostCount += 1;
            }
            eagerStepLabel = `${eagerRes.durationMs.toFixed(2)}ms (+${eagerRes.nodesInserted}/-${eagerRes.nodesRemoved})`;

            if (temporarilyFocusedBaseline && dpuInputBefore instanceof HTMLElement) {
              dpuInputBefore.focus();
            }
          }

          if (evt.isXssProbe) {
            xssAudit.received = true;
            xssAudit.rawHtml = evt.rawHtml;
            xssAudit.telemetry = patchResult.telemetry;
            xssAudit.pwnedType = typeof (/** @type {any} */ (window).__pwned);
          }

          setPill(
            dom.dpuEngineBadge,
            `Engine: ${patchResult.engineUsed}`,
            patchResult.engineUsed === "native-setHTML" ? "pill-ok" : "pill-neutral"
          );

          appendTimelineRow({
            seq: String(evt.seq),
            sectionId: evt.targetId,
            docSlot: `#${evt.orderIndex + 1}`,
            delayLabel: `${evt.delayMs} ms`,
            arrivedMs: `${Math.round(receivedAtMs)} ms`,
            bytes: evt.byteLength,
            dpuPatchLabel: `${patchResult.durationMs.toFixed(2)}ms (+${patchResult.nodesInserted}/-${patchResult.nodesRemoved})`,
            eagerLabel: eagerStepLabel,
          });
        }
      }
    }

    // Flush trailing bytes
    const tailText = decoder.decode();
    if (tailText) {
      parser.push(tailText);
    }
    const flushed = parser.flush();

    // Read actual DOM order from live DPU preview
    const domOrderIds = dom.dpuPreviewRoot
      ? Array.from(dom.dpuPreviewRoot.querySelectorAll("[data-slot-id]")).map(
          (el) => el.getAttribute("data-slot-id") || ""
        )
      : [];

    const metrics = computeStreamMetrics({
      skeletonAtMs,
      patches: patchRecords,
      domOrderIds,
    });

    if (transportMode === "blocking") {
      state.lastBlockingCompleteMs = metrics.completeMs;
    }

    if (dom.metricTtfb) {
      dom.metricTtfb.textContent = `${metrics.ttfbMs} ms / ${metrics.firstSectionMs} ms`;
      setMetricCardState(
        dom.metricTtfb,
        transportMode === "dpu" && metrics.ttfbMs < 150 ? "metric-ok" : "metric-warn"
      );
    }
    if (dom.metricTtfbSub) {
      const blockingNote =
        state.lastBlockingCompleteMs !== null
          ? ` · Blocking SSR: ${state.lastBlockingCompleteMs} ms`
          : ` · Complete: ${metrics.completeMs} ms`;
      dom.metricTtfbSub.textContent = `First section ${metrics.streamingAdvantageMs} ms before EOF${blockingNote}`;
    }

    if (dom.metricInversions) {
      dom.metricInversions.textContent = `${metrics.outOfOrderInversions} inversions`;
      setMetricCardState(
        dom.metricInversions,
        metrics.orderPreserved ? "metric-ok" : "metric-danger"
      );
    }
    if (dom.metricOrderSub) {
      dom.metricOrderSub.textContent = metrics.orderPreserved
        ? `Canonical DOM order preserved (${domOrderIds.length} slots)`
        : "DOM order mismatch detected";
    }

    if (dom.metricChurn) {
      dom.metricChurn.textContent = `${dpuNodesInserted + dpuNodesRemoved} vs ${eagerNodesInserted + eagerNodesRemoved} nodes`;
      setMetricCardState(dom.metricChurn, "metric-ok");
    }
    if (dom.metricLoafSub) {
      dom.metricLoafSub.textContent = `DPU ${dpuTotalMs.toFixed(2)}ms vs Eager ${eagerTotalMs.toFixed(2)}ms · ${state.loafEntries.length} LoAF`;
    }

    if (dom.metricFocus) {
      if (!focusWasTested) {
        dom.metricFocus.textContent = "Type or click Focus Test";
        setMetricCardState(dom.metricFocus, "");
      } else if (dpuFocusLostCount === 0) {
        dom.metricFocus.textContent = "DPU Preserved";
        setMetricCardState(dom.metricFocus, "metric-ok");
      } else {
        dom.metricFocus.textContent = `DPU Lost (${dpuFocusLostCount})`;
        setMetricCardState(dom.metricFocus, "metric-danger");
      }
    }
    if (dom.metricFocusSub) {
      dom.metricFocusSub.textContent = focusWasTested
        ? `DPU drops: ${dpuFocusLostCount} · Eager baseline drops: ${eagerFocusLostCount}`
        : "Click Run Automated Focus-Preservation Test";
    }

    if (dom.metricXss && dom.metricXssSub) {
      if (xssAudit.received) {
        const safe = xssAudit.pwnedType === "undefined";
        const strippedCount = xssAudit.telemetry?.totalStripped ?? 0;
        dom.metricXss.textContent = safe
          ? `Blocked (${strippedCount} vectors)`
          : "BREACH DETECTED";
        setMetricCardState(dom.metricXss, safe ? "metric-ok" : "metric-danger");
        dom.metricXssSub.textContent = `window.__pwned is ${xssAudit.pwnedType} (${xssAudit.telemetry?.engine || "sanitizer"})`;

        if (dom.xssTelemetryJson) {
          highlightElement(
            dom.xssTelemetryJson,
            JSON.stringify(
              {
                windowPwnedType: xssAudit.pwnedType,
                executionBlocked: safe,
                sanitizerEngine: xssAudit.telemetry?.engine,
                strippedElements: xssAudit.telemetry?.strippedElements || [],
                strippedAttributes: xssAudit.telemetry?.strippedAttributes || [],
                strippedProtocols: xssAudit.telemetry?.strippedProtocols || [],
                totalStripped: strippedCount,
              },
              null,
              2
            ),
            "json"
          );
        }
        if (dom.xssRawChunk) {
          highlightElement(dom.xssRawChunk, xssAudit.rawHtml, "auto");
        }
      } else {
        dom.metricXss.textContent = "Not injected";
        setMetricCardState(dom.metricXss, "");
        dom.metricXssSub.textContent = "window.__pwned === undefined (enable ?xss=1 to probe)";
      }
    }

    if (dom.baselineStatsBadge) {
      setPill(
        dom.baselineStatsBadge,
        `Eager: ${eagerTotalMs.toFixed(1)}ms · ${eagerNodesInserted + eagerNodesRemoved} ops`,
        "pill-warn"
      );
    }

    if (dom.wireSummaryPill) {
      dom.wireSummaryPill.textContent = `${chunkCount} HTTP chunks · ${flushed.stats.totalBytes} B · ${flushed.stats.patchCount} patches`;
    }
    if (dom.wireRawOutput) {
      highlightElement(dom.wireRawOutput, rawWireChunks.join("\n"), "wire");
    }

    // Give layout-shift PerformanceObserver one animation frame to settle
    window.requestAnimationFrame(() => {
      renderObserverLog();
    });

    setPill(dom.streamStatePill, `Stream: Complete (${metrics.completeMs}ms)`, "pill-ok");
    if (dom.tryFeedback) {
      dom.tryFeedback.textContent = `Completed ${metrics.arrivalOrder.length} patches (${metrics.outOfOrderInversions} out-of-order inversions) in ${metrics.completeMs}ms.`;
    }
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      return;
    }
    const msg = err instanceof Error ? err.message : String(err);
    setPill(dom.streamStatePill, `Stream Error`, "pill-danger");
    if (dom.tryFeedback) {
      dom.tryFeedback.textContent = `Stream failed: ${msg}`;
    }
  } finally {
    state.running = false;
  }
}

async function hydrateStaticInspector() {
  try {
    const res = await fetch("/lib/dpu-stream.js", { cache: "no-cache" });
    if (res.ok && dom.libSourceCode) {
      const source = await res.text();
      highlightElement(dom.libSourceCode, source, "js");
    }
  } catch {
    // Ignore source fetch failure in offline contexts.
  }

  try {
    const res = await fetch("/api/presets", { cache: "no-store" });
    if (res.ok) {
      const data = await res.json();
      if (data && data.ok && Array.isArray(data.presets)) {
        state.presets = data.presets;
      }
    }
  } catch {
    // Keep default presets.
  }

  // Syntax highlight static blueprint code snippets
  const staticCodeBlocks = document.querySelectorAll(".blueprint-code code");
  for (let i = 0; i < staticCodeBlocks.length; i += 1) {
    const block = staticCodeBlocks[i];
    if (!(block instanceof HTMLElement)) {
      continue;
    }
    const rawLang = block.getAttribute("data-lang") || "auto";
    /** @type {"auto" | "js" | "json" | "wire" | "plain"} */
    const lang =
      rawLang === "js" ||
      rawLang === "json" ||
      rawLang === "wire" ||
      rawLang === "plain"
        ? rawLang
        : "auto";
    highlightElement(block, block.textContent || "", lang);
  }
}

function wireEvents() {
  dom.presetSelect?.addEventListener("change", () => {
    const id = dom.presetSelect?.value || "";
    const match = state.presets.find((p) => p.id === id);
    if (match) {
      applyPresetToForm(match);
    }
  });

  dom.engineModeSelect?.addEventListener("change", updateEngineCapabilityNotice);

  const delayInputs = [
    dom.delayIntro,
    dom.delayIntent,
    dom.delayBench,
    dom.delayNotes,
    dom.delayConclusion,
    dom.heightModeSelect,
    dom.transportModeSelect,
    dom.xssToggle,
  ];
  for (const input of delayInputs) {
    input?.addEventListener("change", syncRawStreamLink);
  }

  dom.configForm?.addEventListener("submit", (event) => {
    event.preventDefault();
    void runLiveStream();
  });

  dom.runBlockingBtn?.addEventListener("click", () => {
    if (dom.transportModeSelect) {
      dom.transportModeSelect.value = "blocking";
    }
    void runLiveStream({ modeOverride: "blocking" });
  });

  dom.testFocusBtn?.addEventListener("click", () => {
    if (dom.transportModeSelect) {
      dom.transportModeSelect.value = "dpu";
    }
    void runLiveStream({ modeOverride: "dpu", autoFocusProbe: true });
  });

  dom.tryStep1?.addEventListener("click", () => {
    if (dom.presetSelect) dom.presetSelect.value = "out-of-order-default";
    const preset = state.presets.find((p) => p.id === "out-of-order-default") || DEFAULT_PRESETS[0];
    applyPresetToForm(preset);
    void runLiveStream({ modeOverride: "dpu" });
  });

  dom.tryStep2?.addEventListener("click", () => {
    if (dom.presetSelect) dom.presetSelect.value = "cls-trap-unreserved";
    const preset = state.presets.find((p) => p.id === "cls-trap-unreserved") || DEFAULT_PRESETS[1];
    applyPresetToForm(preset);
    void runLiveStream({ modeOverride: "dpu" });
  });

  dom.tryStep3?.addEventListener("click", () => {
    if (dom.presetSelect) dom.presetSelect.value = "xss-chunk-probe";
    const preset = state.presets.find((p) => p.id === "xss-chunk-probe") || DEFAULT_PRESETS[2];
    applyPresetToForm(preset);
    void runLiveStream({ modeOverride: "dpu" });
  });

  dom.resetObsBtn?.addEventListener("click", resetObserverCounters);
}

updateCapabilityUI();
setupPerformanceObservers();
wireEvents();
syncRawStreamLink();
void hydrateStaticInspector();
// Auto-run default out-of-order stream once on load so the workbench shows live telemetry immediately.
void runLiveStream({ modeOverride: "dpu" });
