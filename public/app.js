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

let scheduleHeightPost = () => {};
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
  scheduleHeightPost = () => {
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

const SECTION_META = [
  { id: "sec-intro", shortLabel: "Weather", title: "Live Lisbon Weather & Weekend Overview" },
  { id: "sec-intent", shortLabel: "Day 1", title: "Day 1: Alfama Hills, Miradouros & Tram 28" },
  { id: "sec-bench", shortLabel: "Fares", title: "Neighborhood Transfer & Fare Cheat Sheet" },
  { id: "sec-notes", shortLabel: "Dining", title: "Where to Eat: Pastéis, Tascas & Riverfront" },
  { id: "sec-conclusion", shortLabel: "Transit", title: "Local Transit & Airport Essentials" },
];

/** @type {Map<string, string>} */
const SHORT_LABEL_BY_ID = new Map();
for (const sec of SECTION_META) {
  SHORT_LABEL_BY_ID.set(sec.id, sec.shortLabel);
}
SHORT_LABEL_BY_ID.set("sec-xss", "Hostile Ad");

const SAMPLE_PACKING_NOTE = "Walking shoes for Alfama, Navegante card, light jacket";

const capabilities = detectDpuCapabilities(window);

/** @typedef {"smooth" | "cls-jump" | "clobber" | "xss" | "custom"} DemoModeId */

const state = {
  activeMode: /** @type {DemoModeId} */ ("smooth"),
  activeAbort: /** @type {AbortController | null} */ (null),
  typingTimer: /** @type {number | null} */ (null),
  running: false,
  clsTotal: 0,
  domShiftPx: 0,
  clsEntries: /** @type {Array<{ value: number, startTime: number, hadRecentInput: boolean, sources: string[] }>} */ ([]),
  loafEntries: /** @type {Array<{ duration: number, blockingDuration: number, startTime: number }>} */ ([]),
  lastBlockingCompleteMs: /** @type {number | null} */ (null),
};

const dom = {
  capDpuPill: document.getElementById("cap-dpu-pill"),
  capSetHtmlPill: document.getElementById("cap-sethtml-pill"),
  capObsPill: document.getElementById("cap-obs-pill"),
  streamStatePill: document.getElementById("stream-state-pill"),
  dpuEngineBadge: document.getElementById("dpu-engine-badge"),
  modeSmoothBtn: /** @type {HTMLButtonElement | null} */ (document.getElementById("mode-smooth-btn")),
  modeClsBtn: /** @type {HTMLButtonElement | null} */ (document.getElementById("mode-cls-btn")),
  modeClobberBtn: /** @type {HTMLButtonElement | null} */ (document.getElementById("mode-clobber-btn")),
  modeXssBtn: /** @type {HTMLButtonElement | null} */ (document.getElementById("mode-xss-btn")),
  modeFeedback: document.getElementById("mode-feedback"),
  metricFirstPaint: document.getElementById("metric-first-paint"),
  metricFirstPaintSub: document.getElementById("metric-first-paint-sub"),
  metricCls: document.getElementById("metric-cls"),
  metricClsFlag: document.getElementById("metric-cls-flag"),
  metricClsSub: document.getElementById("metric-cls-sub"),
  metricFocus: document.getElementById("metric-focus"),
  metricFocusSub: document.getElementById("metric-focus-sub"),
  metricXss: document.getElementById("metric-xss"),
  metricXssSub: document.getElementById("metric-xss-sub"),
  articleStageModeNote: document.getElementById("article-stage-mode-note"),
  arrivalSequencePill: document.getElementById("arrival-sequence-pill"),
  dpuPreviewRoot: document.getElementById("dpu-preview-root"),
  inspectorDrawer: /** @type {HTMLDetailsElement | null} */ (document.getElementById("inspector-drawer")),
  wireSummaryPill: document.getElementById("wire-summary-pill"),
  capabilityNotice: document.getElementById("capability-notice"),
  configForm: /** @type {HTMLFormElement | null} */ (document.getElementById("stream-config-form")),
  delayIntro: /** @type {HTMLInputElement | null} */ (document.getElementById("delay-intro")),
  delayIntent: /** @type {HTMLInputElement | null} */ (document.getElementById("delay-intent")),
  delayBench: /** @type {HTMLInputElement | null} */ (document.getElementById("delay-bench")),
  delayNotes: /** @type {HTMLInputElement | null} */ (document.getElementById("delay-notes")),
  delayConclusion: /** @type {HTMLInputElement | null} */ (document.getElementById("delay-conclusion")),
  delayIntroOut: document.getElementById("delay-intro-out"),
  delayIntentOut: document.getElementById("delay-intent-out"),
  delayBenchOut: document.getElementById("delay-bench-out"),
  delayNotesOut: document.getElementById("delay-notes-out"),
  delayConclusionOut: document.getElementById("delay-conclusion-out"),
  transportModeSelect: /** @type {HTMLSelectElement | null} */ (document.getElementById("transport-mode-select")),
  patchStrategySelect: /** @type {HTMLSelectElement | null} */ (document.getElementById("patch-strategy-select")),
  heightModeSelect: /** @type {HTMLSelectElement | null} */ (document.getElementById("height-mode-select")),
  engineModeSelect: /** @type {HTMLSelectElement | null} */ (document.getElementById("engine-mode-select")),
  xssToggle: /** @type {HTMLInputElement | null} */ (document.getElementById("xss-probe-toggle")),
  runBlockingBtn: /** @type {HTMLButtonElement | null} */ (document.getElementById("run-blocking-btn")),
  rawStreamLink: /** @type {HTMLAnchorElement | null} */ (document.getElementById("raw-stream-link")),
  orderInversionsLabel: document.getElementById("order-inversions-label"),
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
 * Safely clear all children of an element using DOM node removal.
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

/**
 * @param {DemoModeId} modeId
 */
function setActiveModeButton(modeId) {
  state.activeMode = modeId;
  /** @type {Array<[DemoModeId, HTMLButtonElement | null]>} */
  const entries = [
    ["smooth", dom.modeSmoothBtn],
    ["cls-jump", dom.modeClsBtn],
    ["clobber", dom.modeClobberBtn],
    ["xss", dom.modeXssBtn],
  ];
  for (const [id, btn] of entries) {
    if (!btn) continue;
    const active = id === modeId;
    btn.classList.toggle("is-active", active);
    btn.setAttribute("aria-pressed", active ? "true" : "false");
  }
}

function stopAutoTyping() {
  if (state.typingTimer !== null) {
    window.clearInterval(state.typingTimer);
    state.typingTimer = null;
  }
}

function syncSliderOutputs() {
  const pairs = [
    [dom.delayIntro, dom.delayIntroOut],
    [dom.delayIntent, dom.delayIntentOut],
    [dom.delayBench, dom.delayBenchOut],
    [dom.delayNotes, dom.delayNotesOut],
    [dom.delayConclusion, dom.delayConclusionOut],
  ];
  for (const [input, out] of pairs) {
    if (input instanceof HTMLInputElement && out) {
      out.textContent = `${input.value} ms`;
    }
  }
}

/**
 * @param {readonly [number, number, number, number, number]} delays
 */
function setSliderDelays(delays) {
  if (dom.delayIntro) dom.delayIntro.value = String(delays[0]);
  if (dom.delayIntent) dom.delayIntent.value = String(delays[1]);
  if (dom.delayBench) dom.delayBench.value = String(delays[2]);
  if (dom.delayNotes) dom.delayNotes.value = String(delays[3]);
  if (dom.delayConclusion) dom.delayConclusion.value = String(delays[4]);
  syncSliderOutputs();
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
        "Native Element.prototype.setHTML() + Sanitizer API detected. Incoming patches sanitize through native setHTML() into surgical Comment ranges.";
    } else {
      dom.capabilityNotice.classList.add("notice-warn");
      dom.capabilityNotice.textContent =
        "Strict Native mode selected, but this browser does not expose Element.prototype.setHTML() + Sanitizer. Switch to Auto or Polyfill to run the DOMParser allowlist sanitizer.";
    }
    return;
  }

  if (selected === "polyfill") {
    dom.capabilityNotice.textContent =
      "Polyfill mode active: fetch().body.getReader() parses <template for> chunks incrementally and sanitizes via inert DOMParser('text/html') + strict allowlist Document node creation.";
    return;
  }

  dom.capabilityNotice.classList.add("notice-ok");
  dom.capabilityNotice.textContent = capabilities.nativeSetHtml
    ? "Auto mode: native Element.prototype.setHTML() + Sanitizer API detected and active for incoming DPU chunks."
    : "Auto mode: native setHTML() absent in this engine; running DOMParser('text/html') + strict allowlist sanitizer over fetch().body.getReader().";
}

function renderObserverLog() {
  if (dom.obsCountsLabel) {
    dom.obsCountsLabel.textContent = `${state.clsEntries.length} layout-shift entries · ${state.loafEntries.length} LoAF entries`;
  }

  const realClsOver = state.clsTotal > 0.1;
  const fallbackJumped = !capabilities.layoutShiftApi && state.domShiftPx > 120;
  const pageJumped = realClsOver || fallbackJumped;

  if (dom.metricCls) {
    dom.metricCls.textContent = state.clsTotal.toFixed(3);
    setMetricCardState(
      dom.metricCls,
      pageJumped ? "metric-danger" : state.clsTotal > 0.01 ? "metric-warn" : "metric-ok"
    );
  }

  if (dom.metricClsFlag) {
    if (pageJumped) {
      dom.metricClsFlag.textContent = "Page Jumped!";
      dom.metricClsFlag.className = "cls-flag cls-flag-danger";
    } else if (state.clsTotal > 0.01) {
      dom.metricClsFlag.textContent = "Minor Shift";
      dom.metricClsFlag.className = "cls-flag cls-flag-warn";
    } else {
      dom.metricClsFlag.textContent = "Stable";
      dom.metricClsFlag.className = "cls-flag cls-flag-ok";
    }
  }

  if (dom.metricClsSub) {
    const pushNote = state.domShiftPx > 8 ? ` · pushed +${state.domShiftPx} px` : "";
    if (pageJumped) {
      dom.metricClsSub.textContent = `CLS > 0.100 (${state.clsEntries.length} shifts${pushNote})`;
    } else if (state.clsEntries.length > 0) {
      dom.metricClsSub.textContent = `Within budget (${state.clsEntries.length} shifts${pushNote})`;
    } else {
      dom.metricClsSub.textContent = "Reserved heights held layout steady (0 shifts)";
    }
  }

  if (dom.observerLogOutput) {
    const payload = {
      cumulativeLayoutShift: Number(state.clsTotal.toFixed(5)),
      clsThresholdExceeded: state.clsTotal > 0.1,
      measuredLowerSectionPushPx: state.domShiftPx,
      layoutShiftEntries: state.clsEntries.slice(-20),
      longAnimationFrameEntries: state.loafEntries.slice(-20),
    };
    highlightElement(dom.observerLogOutput, JSON.stringify(payload, null, 2), "json");
  }
}

function resetObserverCounters() {
  state.clsTotal = 0;
  state.domShiftPx = 0;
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
 *   patchModeLabel: string,
 *   domOpsLabel: string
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
    row.patchModeLabel,
    row.domOpsLabel,
  ];
  for (let i = 0; i < cells.length; i += 1) {
    const td = document.createElement("td");
    td.textContent = cells[i];
    tr.appendChild(td);
  }
  dom.chunkTimelineTbody.appendChild(tr);
}

/**
 * Update the badge inside a patched section to show exact arrival order & time.
 * @param {Element | null} root
 * @param {string} targetId
 * @param {number} seq
 * @param {number} receivedAtMs
 * @param {boolean} isXss
 * @param {{ totalStripped?: number, engine?: string } | null} telemetry
 */
function decoratePatchedSection(root, targetId, seq, receivedAtMs, isXss, telemetry) {
  if (!root) {
    return;
  }
  const slotEl = root.querySelector(`[data-slot-id="${targetId}"]`);
  if (!slotEl) {
    return;
  }
  const badge = slotEl.querySelector(".dpu-badge");
  if (badge) {
    badge.textContent = isXss
      ? `Arrived #${seq} · ${Math.round(receivedAtMs)} ms · ${telemetry?.totalStripped ?? 0} XSS vectors stripped`
      : `Arrived #${seq} · ${Math.round(receivedAtMs)} ms`;
  }

  if (isXss) {
    const body = slotEl.querySelector(".dpu-section-body");
    if (body && !body.querySelector(".dpu-xss-proof-bar")) {
      const proof = document.createElement("div");
      proof.className = "dpu-xss-proof-bar";
      const pwnedType = typeof /** @type {any} */ (window).__pwned;
      const stripped = telemetry?.totalStripped ?? 0;
      proof.textContent = `Sanitizer (${telemetry?.engine || "allowlist"}) stripped ${stripped} hostile vectors · window.__pwned === ${pwnedType}`;
      body.appendChild(proof);
    }
  }
}

/**
 * Update the status pill inside the packing note box.
 * @param {string} text
 * @param {"ok" | "danger" | "neutral"} tone
 */
function updatePackingNotePill(text, tone) {
  const pill = document.getElementById("packing-note-status");
  if (!pill) {
    return;
  }
  pill.textContent = text;
  pill.className =
    tone === "danger"
      ? "dpu-focus-pill dpu-focus-pill-danger"
      : tone === "ok"
        ? "dpu-focus-pill dpu-focus-pill-ok"
        : "dpu-focus-pill";
}

/**
 * Gently type a sample packing note while chunks stream so visitors can visibly watch
 * cursor preservation (Smooth DPU) vs. cursor & text destruction (Full-Page JS Replace).
 * Stops immediately if the visitor types their own characters.
 *
 * @param {AbortSignal} signal
 */
function startMidStreamTypingDemo(signal) {
  stopAutoTyping();
  const input = /** @type {HTMLInputElement | null} */ (
    document.getElementById("stream-focus-input")
  );
  if (!input) {
    return;
  }

  let userTookOver = false;
  const onUserInput = () => {
    userTookOver = true;
    stopAutoTyping();
  };
  input.addEventListener("keydown", onUserInput, { once: true });

  input.focus({ preventScroll: true });
  input.value = "";
  let idx = 0;

  state.typingTimer = window.setInterval(() => {
    if (signal.aborted || userTookOver) {
      stopAutoTyping();
      return;
    }
    const currentInput = /** @type {HTMLInputElement | null} */ (
      document.getElementById("stream-focus-input")
    );
    if (!currentInput || document.activeElement !== currentInput) {
      // Focus was dropped (e.g. by Full-Page JS Replace)! Stop typing into void.
      return;
    }
    if (idx < SAMPLE_PACKING_NOTE.length) {
      idx += 1;
      currentInput.value = SAMPLE_PACKING_NOTE.slice(0, idx);
    } else {
      stopAutoTyping();
    }
  }, 24);
}

/**
 * Execute a real HTTP chunked stream run against GET /stream/article.
 * @param {{
 *   modeId?: DemoModeId,
 *   delays?: readonly [number, number, number, number, number] | number[],
 *   transportMode?: "dpu" | "blocking",
 *   patchStrategy?: "dpu" | "eager-replace",
 *   reserveHeights?: boolean,
 *   xssEnabled?: boolean,
 *   runTypingDemo?: boolean,
 *   isInitialLoad?: boolean
 * }} [runOpts]
 */
async function runLiveStream(runOpts = {}) {
  if (state.activeAbort) {
    state.activeAbort.abort();
  }
  stopAutoTyping();

  const controller = new AbortController();
  state.activeAbort = controller;
  state.running = true;

  const modeId = runOpts.modeId || "custom";
  setActiveModeButton(modeId);

  const delays = runOpts.delays ? [...runOpts.delays] : readCurrentDelays();
  const engineMode = /** @type {"auto" | "native" | "polyfill"} */ (
    dom.engineModeSelect?.value || "auto"
  );
  const reserveHeights =
    runOpts.reserveHeights !== undefined
      ? runOpts.reserveHeights
      : (dom.heightModeSelect?.value || "reserved") === "reserved";
  const transportMode =
    runOpts.transportMode ||
    /** @type {"dpu" | "blocking"} */ (dom.transportModeSelect?.value || "dpu");
  const patchStrategy =
    runOpts.patchStrategy ||
    /** @type {"dpu" | "eager-replace"} */ (dom.patchStrategySelect?.value || "dpu");
  const xssEnabled =
    runOpts.xssEnabled !== undefined
      ? runOpts.xssEnabled
      : Boolean(dom.xssToggle?.checked);

  // Sync inspector drawer controls to reflect active run
  if (delays.length === 5) {
    setSliderDelays([delays[0], delays[1], delays[2], delays[3], delays[4]]);
  }
  if (dom.transportModeSelect) dom.transportModeSelect.value = transportMode;
  if (dom.patchStrategySelect) dom.patchStrategySelect.value = patchStrategy;
  if (dom.heightModeSelect) dom.heightModeSelect.value = reserveHeights ? "reserved" : "unreserved";
  if (dom.xssToggle) dom.xssToggle.checked = xssEnabled;

  // Honest strict-native check: never silently fake native setHTML/DPU if absent.
  if (engineMode === "native" && !capabilities.nativeSetHtml) {
    setPill(dom.streamStatePill, "Blocked: Native setHTML() unavailable", "pill-warn");
    setPill(dom.dpuEngineBadge, "Native Absent", "pill-warn");
    if (dom.modeFeedback) {
      dom.modeFeedback.textContent =
        "Native setHTML()/DPU is absent in this browser. Open the drawer and switch Sanitizer Engine to Auto or Polyfill.";
    }
    state.running = false;
    return;
  }

  resetObserverCounters();
  clearChildren(dom.chunkTimelineTbody);
  clearChildren(dom.dpuPreviewRoot);

  if (dom.dpuPreviewRoot) {
    dom.dpuPreviewRoot.setAttribute("data-reserve", reserveHeights ? "1" : "0");
    dom.dpuPreviewRoot.setAttribute("data-patch-strategy", patchStrategy);
  }

  if (dom.articleStageModeNote) {
    if (patchStrategy === "eager-replace") {
      dom.articleStageModeNote.textContent =
        "Naive Full-Page JS Replace: rebuilds the entire article DOM subtree on every incoming chunk";
    } else if (transportMode === "blocking") {
      dom.articleStageModeNote.textContent =
        "Blocking SSR baseline: server holds all HTML until the slowest section finishes";
    } else if (!reserveHeights) {
      dom.articleStageModeNote.textContent =
        "Unreserved Auto-Height skeletons: compact pending strips expand late above settled sections";
    } else {
      dom.articleStageModeNote.textContent =
        "Surgical <?start id=\"...\"?>...<?end?> Comment-range patching with reserved slot heights";
    }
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
    transportMode === "blocking"
      ? "Streaming: Waiting on Blocking SSR…"
      : "Streaming: Live Chunks…",
    "pill-warn"
  );
  setPill(
    dom.dpuEngineBadge,
    patchStrategy === "eager-replace" ? "Mode: Full-Page JS Replace" : `Patcher: ${engineMode}`,
    patchStrategy === "eager-replace" ? "pill-danger" : "pill-neutral"
  );
  setPill(dom.arrivalSequencePill, "Arrival order: streaming…", "pill-neutral");

  if (dom.modeFeedback) {
    if (modeId === "cls-jump") {
      dom.modeFeedback.textContent =
        "Auto-Height mode active: Local Transit paints first at 40 ms, then unreserved Weather & Day 1 slots expand late—watch the page jump!";
    } else if (modeId === "clobber") {
      dom.modeFeedback.textContent =
        "Full-Page JS Replace active: watch the Lisbon packing note box lose cursor focus and wipe typed text as each chunk re-renders the DOM!";
    } else if (modeId === "xss") {
      dom.modeFeedback.textContent =
        "Streaming 48 Hours in Lisbon + hostile ?xss=1 ad chunk (<script>, img onerror, javascript: href) through setHTML() / allowlist sanitizer…";
    } else if (transportMode === "blocking") {
      dom.modeFeedback.textContent =
        "Blocking SSR baseline: waiting for the slowest section before any HTML byte flushes…";
    } else {
      dom.modeFeedback.textContent =
        "Streaming smoothly with reserved slot heights: Local Transit (80 ms) paints first while Weather (520 ms) fills above without shifting the page.";
    }
  }

  if (dom.metricFocus && dom.metricFocusSub) {
    if (patchStrategy === "eager-replace") {
      dom.metricFocus.textContent = "Testing…";
      setMetricCardState(dom.metricFocus, "metric-warn");
      dom.metricFocusSub.textContent = "Watching cursor & text under Full-Page JS Replace";
    } else if (runOpts.runTypingDemo) {
      dom.metricFocus.textContent = "Typing…";
      setMetricCardState(dom.metricFocus, "metric-ok");
      dom.metricFocusSub.textContent = "Typing into packing note while chunks stream";
    } else {
      dom.metricFocus.textContent = "Ready";
      setMetricCardState(dom.metricFocus, "");
      dom.metricFocusSub.textContent = "Type in the packing note box while chunks stream";
    }
  }

  const parser = createDpuStreamParser();
  const decoder = new TextDecoder();
  const startedAt = performance.now();

  let skeletonAtMs = 0;
  let chunkCount = 0;
  let totalPatchMs = 0;
  let totalDomOps = 0;
  let focusLostCount = 0;
  let clobberCount = 0;
  let focusWasTested = false;
  let conclusionInitialTop = /** @type {number | null} */ (null);

  /** @type {Array<{ targetId: string, orderIndex: number, receivedAtMs: number, delayMs: number, byteLength: number }>} */
  const patchRecords = [];
  /** @type {string[]} */
  const arrivalBadges = [];
  /** @type {string[]} */
  const rawWireChunks = [];

  /** @type {Array<{ id: string, title: string, delayMs: number, html: string | null }>} */
  const eagerSlots = SECTION_META.map((sec, idx) => ({
    id: sec.id,
    title: sec.title,
    delayMs: delays[idx],
    html: null,
  }));
  if (xssEnabled) {
    eagerSlots.push({
      id: "sec-xss",
      title: "Sponsored Traveler Review (Untrusted Ad Chunk)",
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
          let initOpsLabel = "Initial mount";

          if (dom.dpuPreviewRoot) {
            if (patchStrategy === "eager-replace") {
              const initRes = renderEagerBaselineFullSubtree(dom.dpuPreviewRoot, eagerSlots, {
                reserveHeights,
                inputId: "stream-focus-input",
                preserveInputValue: false,
                statusText: "Full-Page JS Replace · Type here to see focus drop",
                statusDanger: false,
              });
              totalPatchMs += initRes.durationMs;
              totalDomOps += initRes.nodesInserted;
              initOpsLabel = `${initRes.durationMs.toFixed(2)} ms (+${initRes.nodesInserted})`;
            } else {
              const { fragment } = sanitizeHtmlToFragment(document, evt.html, {
                engineMode: "polyfill",
              });
              clearChildren(dom.dpuPreviewRoot);
              dom.dpuPreviewRoot.appendChild(fragment);
            }
          }

          if (runOpts.runTypingDemo && !runOpts.isInitialLoad) {
            focusWasTested = true;
            startMidStreamTypingDemo(controller.signal);
          }

          appendTimelineRow({
            seq: "0",
            sectionId: `skeleton (${evt.markers.length} markers)`,
            docSlot: "1..N",
            delayLabel: transportMode === "blocking" ? "max(delays)" : "0 ms",
            arrivedMs: `${Math.round(skeletonAtMs)} ms`,
            bytes: evt.byteLength,
            patchModeLabel: patchStrategy === "eager-replace" ? "Full-DOM init" : "DPU skeleton",
            domOpsLabel: initOpsLabel,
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

          const shortName = SHORT_LABEL_BY_ID.get(evt.targetId) || evt.targetId;
          arrivalBadges.push(`${shortName} (${Math.round(receivedAtMs)}ms)`);
          setPill(
            dom.arrivalSequencePill,
            `Arrived: ${arrivalBadges.join(" -> ")}`,
            "pill-neutral"
          );

          // Track vertical position of settled Local Transit slot to measure downward jump
          const conclusionBefore = dom.dpuPreviewRoot?.querySelector(
            '[data-slot-id="sec-conclusion"]'
          );
          if (conclusionBefore && conclusionInitialTop === null && evt.targetId === "sec-conclusion") {
            conclusionInitialTop = conclusionBefore.getBoundingClientRect().top;
          }

          const inputBefore = /** @type {HTMLInputElement | null} */ (
            document.getElementById("stream-focus-input")
          );
          const focusedBefore = Boolean(inputBefore && document.activeElement === inputBefore);
          if (focusedBefore) {
            focusWasTested = true;
          }

          let patchModeLabel = "DPU range";
          let domOpsLabel = "—";
          let patchTelemetry = /** @type {any} */ (null);
          let engineUsed = "polyfill-domparser-allowlist";

          if (patchStrategy === "eager-replace" && dom.dpuPreviewRoot) {
            const targetSlot = eagerSlots.find((s) => s.id === evt.targetId);
            if (targetSlot) {
              targetSlot.html = evt.rawHtml;
            }
            clobberCount += 1;

            // Measure sanitization telemetry if XSS chunk arrives during eager mode too
            if (evt.isXssProbe) {
              patchTelemetry = sanitizeHtmlToFragment(document, evt.rawHtml, { engineMode }).telemetry;
              engineUsed = patchTelemetry.engine;
            }

            const eagerRes = renderEagerBaselineFullSubtree(dom.dpuPreviewRoot, eagerSlots, {
              reserveHeights,
              inputId: "stream-focus-input",
              preserveInputValue: false,
              statusText: `Cursor & draft WIPED by Full-Page JS Replace (${clobberCount}× clobber!)`,
              statusDanger: true,
              clobberCount,
            });
            totalPatchMs += eagerRes.durationMs;
            totalDomOps += eagerRes.nodesInserted + eagerRes.nodesRemoved;
            if (eagerRes.focusLost || focusedBefore) {
              focusLostCount += 1;
              focusWasTested = true;
            }
            patchModeLabel = "Full-Page JS Replace";
            domOpsLabel = `${eagerRes.durationMs.toFixed(2)} ms (+${eagerRes.nodesInserted}/-${eagerRes.nodesRemoved})`;

            decoratePatchedSection(
              dom.dpuPreviewRoot,
              evt.targetId,
              evt.seq,
              receivedAtMs,
              evt.isXssProbe,
              patchTelemetry
            );

            // Re-focus once after chunk 1 during the automated clobber demo so user sees repeated loss
            if (runOpts.runTypingDemo && clobberCount === 1) {
              window.setTimeout(() => {
                if (controller.signal.aborted) return;
                const freshInput = /** @type {HTMLInputElement | null} */ (
                  document.getElementById("stream-focus-input")
                );
                if (freshInput) {
                  freshInput.focus({ preventScroll: true });
                  freshInput.value = "Re-typing after wipe…";
                }
              }, 110);
            }

            if (dom.metricFocus && dom.metricFocusSub) {
              dom.metricFocus.textContent = `Dropped! (${clobberCount}× clobbers)`;
              setMetricCardState(dom.metricFocus, "metric-danger");
              dom.metricFocusSub.textContent =
                "Full-DOM replace destroyed <input> focus & wiped packing note";
            }
          } else if (dom.dpuPreviewRoot) {
            const patchRes = applyDpuPatch(dom.dpuPreviewRoot, evt, { engineMode });
            totalPatchMs += patchRes.durationMs;
            totalDomOps += patchRes.nodesInserted + patchRes.nodesRemoved;
            patchTelemetry = patchRes.telemetry;
            engineUsed = patchRes.engineUsed;
            patchModeLabel = "DPU comment range";
            domOpsLabel = `${patchRes.durationMs.toFixed(2)} ms (+${patchRes.nodesInserted}/-${patchRes.nodesRemoved})`;

            decoratePatchedSection(
              dom.dpuPreviewRoot,
              evt.targetId,
              evt.seq,
              receivedAtMs,
              evt.isXssProbe,
              patchTelemetry
            );

            if (focusedBefore && document.activeElement !== inputBefore) {
              focusLostCount += 1;
            } else if (focusedBefore) {
              updatePackingNotePill(
                `DPU kept cursor intact (${patchRecords.length} patches · 0 drops)`,
                "ok"
              );
              if (dom.metricFocus && dom.metricFocusSub) {
                dom.metricFocus.textContent = "Intact (0 drops)";
                setMetricCardState(dom.metricFocus, "metric-ok");
                dom.metricFocusSub.textContent = `Cursor survived ${patchRecords.length} surgical patches`;
              }
            }
          }

          // Measure downward displacement of Local Transit after patching an upper slot
          const conclusionAfter = dom.dpuPreviewRoot?.querySelector(
            '[data-slot-id="sec-conclusion"]'
          );
          if (conclusionAfter) {
            const rectTop = conclusionAfter.getBoundingClientRect().top;
            if (conclusionInitialTop === null && evt.targetId === "sec-conclusion") {
              conclusionInitialTop = rectTop;
            } else if (conclusionInitialTop !== null) {
              const delta = Math.round(rectTop - conclusionInitialTop);
              if (delta > state.domShiftPx) {
                state.domShiftPx = delta;
              }
            }
          }

          if (evt.isXssProbe) {
            xssAudit.received = true;
            xssAudit.rawHtml = evt.rawHtml;
            xssAudit.telemetry = patchTelemetry;
            xssAudit.pwnedType = typeof (/** @type {any} */ (window).__pwned);
          }

          if (patchStrategy !== "eager-replace") {
            setPill(
              dom.dpuEngineBadge,
              `Patcher: ${engineUsed}`,
              engineUsed === "native-setHTML" ? "pill-ok" : "pill-neutral"
            );
          }

          appendTimelineRow({
            seq: String(evt.seq),
            sectionId: evt.targetId,
            docSlot: `#${evt.orderIndex + 1}`,
            delayLabel: `${evt.delayMs} ms`,
            arrivedMs: `${Math.round(receivedAtMs)} ms`,
            bytes: evt.byteLength,
            patchModeLabel,
            domOpsLabel,
          });
          scheduleHeightPost();
        }
      }
    }

    const tailText = decoder.decode();
    if (tailText) {
      parser.push(tailText);
    }
    const flushed = parser.flush();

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

    // Update Scorecard 1: First Section Paint
    if (dom.metricFirstPaint && dom.metricFirstPaintSub) {
      dom.metricFirstPaint.textContent = `${metrics.firstSectionMs} ms`;
      setMetricCardState(
        dom.metricFirstPaint,
        transportMode === "dpu" && metrics.firstSectionMs < metrics.completeMs
          ? "metric-ok"
          : "metric-warn"
      );
      const firstSectionLabel =
        SHORT_LABEL_BY_ID.get(metrics.arrivalOrder[0] || "") || "First section";
      const blockingComparison =
        state.lastBlockingCompleteMs !== null
          ? ` · Blocking SSR: ${state.lastBlockingCompleteMs} ms`
          : ` · Complete: ${metrics.completeMs} ms`;
      dom.metricFirstPaintSub.textContent =
        transportMode === "blocking"
          ? `Stalled until slowest section (${metrics.completeMs} ms)`
          : `${firstSectionLabel} painted ${metrics.streamingAdvantageMs} ms early${blockingComparison}`;
    }

    // Update Scorecard 3: Typing Focus Preserved
    if (dom.metricFocus && dom.metricFocusSub) {
      if (patchStrategy === "eager-replace") {
        dom.metricFocus.textContent = `Dropped! (${clobberCount}× clobbers)`;
        setMetricCardState(dom.metricFocus, "metric-danger");
        dom.metricFocusSub.textContent =
          "Full-DOM replace destroyed <input> focus & wiped packing note";
      } else if (focusWasTested && focusLostCount === 0) {
        dom.metricFocus.textContent = "Intact (0 drops)";
        setMetricCardState(dom.metricFocus, "metric-ok");
        dom.metricFocusSub.textContent = `DPU kept cursor & text across all ${patchRecords.length} patches`;
      } else if (focusLostCount > 0) {
        dom.metricFocus.textContent = `Dropped (${focusLostCount})`;
        setMetricCardState(dom.metricFocus, "metric-danger");
        dom.metricFocusSub.textContent = "Focus was interrupted during stream";
      } else {
        dom.metricFocus.textContent = "Intact (Ready)";
        setMetricCardState(dom.metricFocus, "metric-ok");
        dom.metricFocusSub.textContent =
          "Click Stream Smoothly or type in packing note to test live";
      }
    }

    // Update Scorecard 4: XSS Blocked
    if (dom.metricXss && dom.metricXssSub) {
      if (xssAudit.received) {
        const safe = xssAudit.pwnedType === "undefined";
        const strippedCount = xssAudit.telemetry?.totalStripped ?? 0;
        dom.metricXss.textContent = safe
          ? `Blocked (${strippedCount} vectors)`
          : "BREACH DETECTED";
        setMetricCardState(dom.metricXss, safe ? "metric-ok" : "metric-danger");
        dom.metricXssSub.textContent = `window.__pwned === ${xssAudit.pwnedType} (${xssAudit.telemetry?.engine || "sanitizer"})`;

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
        dom.metricXss.textContent = "Standby (Clean)";
        setMetricCardState(dom.metricXss, "");
        dom.metricXssSub.textContent =
          "window.__pwned === undefined · Click Inject Hostile XSS";
      }
    }

    if (dom.orderInversionsLabel) {
      dom.orderInversionsLabel.textContent = `${metrics.outOfOrderInversions} out-of-order inversions · ${totalDomOps} DOM ops (${totalPatchMs.toFixed(1)} ms)`;
    }
    if (dom.wireSummaryPill) {
      dom.wireSummaryPill.textContent = `${chunkCount} HTTP chunks · ${flushed.stats.totalBytes} B · ${flushed.stats.patchCount} patches`;
    }
    if (dom.wireRawOutput) {
      highlightElement(dom.wireRawOutput, rawWireChunks.join("\n"), "wire");
    }

    // Allow layout-shift PerformanceObserver one animation frame to settle
    window.requestAnimationFrame(() => {
      renderObserverLog();
      scheduleHeightPost();
      if (dom.modeFeedback) {
        if (modeId === "cls-jump") {
          const jumped = state.clsTotal > 0.1 || state.domShiftPx > 120;
          dom.modeFeedback.textContent = jumped
            ? `Page jumped! Unreserved upper chunks pushed Local Transit down +${state.domShiftPx} px (CLS ${state.clsTotal.toFixed(3)}). Click "Stream Smoothly" to lock slot heights.`
            : `Completed Auto-Height run (${metrics.completeMs} ms, CLS ${state.clsTotal.toFixed(3)}).`;
        } else if (modeId === "clobber") {
          dom.modeFeedback.textContent = `Full-Page JS Replace clobbered the DOM ${clobberCount}× and dropped your packing-note cursor & draft. Click "Stream Smoothly" to see DPU keep focus intact.`;
        } else if (modeId === "xss") {
          const stripped = xssAudit.telemetry?.totalStripped ?? 0;
          dom.modeFeedback.textContent = `Hostile ad/review chunk neutralized: ${stripped} XSS vectors stripped (<script>, onerror, javascript:), safe review text kept, window.__pwned === undefined.`;
        } else {
          dom.modeFeedback.textContent = `Completed 48 Hours in Lisbon in ${metrics.completeMs} ms: Local Transit painted first at ${metrics.firstSectionMs} ms while Weather filled above with CLS ${state.clsTotal.toFixed(3)}.`;
        }
      }
    });

    setPill(
      dom.streamStatePill,
      `Stream: Complete (${metrics.completeMs} ms)`,
      patchStrategy === "eager-replace" ? "pill-danger" : "pill-ok"
    );
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      return;
    }
    const msg = err instanceof Error ? err.message : String(err);
    setPill(dom.streamStatePill, "Stream Error", "pill-danger");
    if (dom.modeFeedback) {
      dom.modeFeedback.textContent = `Stream failed: ${msg}`;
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
  dom.modeSmoothBtn?.addEventListener("click", () => {
    void runLiveStream({
      modeId: "smooth",
      delays: [520, 380, 260, 160, 80],
      transportMode: "dpu",
      patchStrategy: "dpu",
      reserveHeights: true,
      xssEnabled: false,
      runTypingDemo: true,
    });
  });

  dom.modeClsBtn?.addEventListener("click", () => {
    // Upper chunks arrive > 500ms after click so browser layout-shift hadRecentInput is false
    void runLiveStream({
      modeId: "cls-jump",
      delays: [1150, 880, 640, 160, 40],
      transportMode: "dpu",
      patchStrategy: "dpu",
      reserveHeights: false,
      xssEnabled: false,
      runTypingDemo: false,
    });
  });

  dom.modeClobberBtn?.addEventListener("click", () => {
    void runLiveStream({
      modeId: "clobber",
      delays: [1400, 1080, 760, 440, 140],
      transportMode: "dpu",
      patchStrategy: "eager-replace",
      reserveHeights: true,
      xssEnabled: false,
      runTypingDemo: true,
    });
  });

  dom.modeXssBtn?.addEventListener("click", () => {
    void runLiveStream({
      modeId: "xss",
      delays: [520, 380, 260, 160, 80],
      transportMode: "dpu",
      patchStrategy: "dpu",
      reserveHeights: true,
      xssEnabled: true,
      runTypingDemo: false,
    });
  });

  const sliderInputs = [
    dom.delayIntro,
    dom.delayIntent,
    dom.delayBench,
    dom.delayNotes,
    dom.delayConclusion,
  ];
  for (const slider of sliderInputs) {
    slider?.addEventListener("input", () => {
      syncSliderOutputs();
      syncRawStreamLink();
    });
  }

  const configSelects = [
    dom.transportModeSelect,
    dom.patchStrategySelect,
    dom.heightModeSelect,
    dom.xssToggle,
  ];
  for (const el of configSelects) {
    el?.addEventListener("change", syncRawStreamLink);
  }

  dom.engineModeSelect?.addEventListener("change", updateEngineCapabilityNotice);

  dom.configForm?.addEventListener("submit", (event) => {
    event.preventDefault();
    void runLiveStream({
      modeId: "custom",
      runTypingDemo: dom.patchStrategySelect?.value === "eager-replace",
    });
  });

  dom.runBlockingBtn?.addEventListener("click", () => {
    void runLiveStream({
      modeId: "custom",
      transportMode: "blocking",
      patchStrategy: "dpu",
    });
  });

  dom.resetObsBtn?.addEventListener("click", resetObserverCounters);

  const detailsElements = document.querySelectorAll("details");
  for (let i = 0; i < detailsElements.length; i += 1) {
    detailsElements[i].addEventListener("toggle", () => {
      scheduleHeightPost();
    });
  }
}

updateCapabilityUI();
setupPerformanceObservers();
syncSliderOutputs();
wireEvents();
syncRawStreamLink();
void hydrateStaticInspector();

// Auto-run smooth out-of-order Lisbon travel guide once on load (no focus hijack).
void runLiveStream({
  modeId: "smooth",
  delays: [520, 380, 260, 160, 80],
  transportMode: "dpu",
  patchStrategy: "dpu",
  reserveHeights: true,
  xssEnabled: false,
  runTypingDemo: false,
  isInitialLoad: true,
});
