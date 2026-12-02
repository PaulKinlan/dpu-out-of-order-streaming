import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  parseDpuMarkers,
  createDpuStreamParser,
  countOrderInversions,
  computeStreamMetrics,
  validateHref,
  validateImgSrc,
  inspectRawHtmlVectors,
  sanitizeHtmlStringForTests,
  detectDpuCapabilities,
} from "../public/lib/dpu-stream.js";

describe("WICG DPU marker and incremental stream parser", () => {
  it("extracts <?start id='...'?>...<?end?> markers in document order", () => {
    const skeleton = [
      '<div class="dpu-article-shell">',
      '  <section data-slot-id="sec-intro"><?start id="sec-intro"?><div class="ph">Intro</div><?end?></section>',
      '  <section data-slot-id="sec-bench"><?start id="sec-bench"?><div class="ph">Bench</div><?end?></section>',
      '  <section data-slot-id="sec-conclusion"><?start id="sec-conclusion"?><div class="ph">End</div><?end?></section>',
      "</div>",
    ].join("\n");

    const markers = parseDpuMarkers(skeleton);
    assert.deepEqual(
      markers.map((m) => m.id),
      ["sec-intro", "sec-bench", "sec-conclusion"]
    );
    assert.equal(markers[0].placeholderHtml, '<div class="ph">Intro</div>');
  });

  it("parses skeleton and out-of-order <template for> patches across arbitrary chunk splits", () => {
    const fullStream = [
      '<div class="dpu-article-shell">',
      '  <section data-slot-id="sec-intro"><?start id="sec-intro"?>Pending 1<?end?></section>',
      '  <section data-slot-id="sec-conclusion"><?start id="sec-conclusion"?>Pending 2<?end?></section>',
      "</div>\n",
      '<template for="sec-conclusion" patch-mode="replace" data-seq="1" data-order-index="1" data-delay-ms="80" data-emitted-ms="81">',
      "<article><p>Conclusion arrived first.</p></article>",
      "</template>\n",
      '<template for="sec-intro" patch-mode="append" data-seq="2" data-order-index="0" data-delay-ms="520" data-emitted-ms="521">',
      "<article><p>Intro arrived last.</p></article>",
      "</template>\n",
    ].join("\n");

    const parser = createDpuStreamParser();
    const collected = [];
    // Push in tiny 19-char slices to split tags across boundaries
    for (let i = 0; i < fullStream.length; i += 19) {
      const slice = fullStream.slice(i, i + 19);
      collected.push(...parser.push(slice));
    }
    const final = parser.flush();
    collected.push(...final.events);

    const skeletons = collected.filter((e) => e.type === "skeleton");
    const patches = collected.filter((e) => e.type === "patch");

    assert.equal(skeletons.length, 1);
    assert.deepEqual(
      skeletons[0].markers.map((m) => m.id),
      ["sec-intro", "sec-conclusion"]
    );
    assert.equal(patches.length, 2);
    assert.equal(patches[0].targetId, "sec-conclusion");
    assert.equal(patches[0].patchMode, "replace");
    assert.equal(patches[0].delayMs, 80);
    assert.equal(patches[1].targetId, "sec-intro");
    assert.equal(patches[1].patchMode, "append");
    assert.equal(patches[1].delayMs, 520);
    assert.equal(final.stats.patchCount, 2);
    assert.equal(final.stats.outOfOrderInversions, 1);
    assert.ok(final.stats.totalBytes >= fullStream.length);
    assert.ok(final.stats.maxBufferBytes > 0);
  });

  it("computes out-of-order inversions and latency advantage metrics", () => {
    // Reversed arrival of 5 slots: [4, 3, 2, 1, 0] -> 10 inversions
    assert.equal(countOrderInversions([4, 3, 2, 1, 0]), 10);
    assert.equal(countOrderInversions([0, 1, 2, 3, 4]), 0);

    const metrics = computeStreamMetrics({
      skeletonAtMs: 14,
      patches: [
        { targetId: "sec-conclusion", orderIndex: 4, receivedAtMs: 82, delayMs: 80, byteLength: 300 },
        { targetId: "sec-notes", orderIndex: 3, receivedAtMs: 162, delayMs: 160, byteLength: 310 },
        { targetId: "sec-bench", orderIndex: 2, receivedAtMs: 263, delayMs: 260, byteLength: 420 },
        { targetId: "sec-intent", orderIndex: 1, receivedAtMs: 384, delayMs: 380, byteLength: 390 },
        { targetId: "sec-intro", orderIndex: 0, receivedAtMs: 525, delayMs: 520, byteLength: 450 },
      ],
      domOrderIds: [
        "sec-intro",
        "sec-intent",
        "sec-bench",
        "sec-notes",
        "sec-conclusion",
      ],
    });

    assert.equal(metrics.ttfbMs, 14);
    assert.equal(metrics.firstSectionMs, 82);
    assert.equal(metrics.completeMs, 525);
    assert.equal(metrics.streamingAdvantageMs, 443);
    assert.equal(metrics.outOfOrderInversions, 10);
    assert.equal(metrics.orderPreserved, true);
    assert.equal(metrics.arrivalOrder[0], "sec-conclusion");
    assert.equal(metrics.canonicalOrder[0], "sec-intro");
  });
});

describe("XSS sanitizer and capability feature detection", () => {
  it("strips <script>, inline on* handlers, and javascript: protocols while preserving safe markup", () => {
    const adversarialChunk = [
      '<article class="dpu-section-body">',
      '  <img src=x on' + 'error=alert(1)>',
      '  <scr' + 'ipt>window.__pwned=1</scr' + 'ipt>',
      '  <a href="javascript:evil()">Injected Link</a>',
      '  <a href="  JaVaScRiPt:alert(2)">Mixed Case Link</a>',
      '  <a href="https://aifoc.us/headless-stopgap/">Safe Link</a>',
      '  <p>Safe surviving paragraph.</p>',
      "</article>",
    ].join("\n");

    const scan = inspectRawHtmlVectors(adversarialChunk);
    assert.equal(scan.hasVectors, true);
    assert.ok(scan.strippedElements.includes("script"));
    assert.ok(scan.strippedAttributes.includes("onerror"));
    assert.ok(scan.strippedProtocols.some((p) => p.includes("javascript:")));

    const { sanitizedHtml, telemetry } = sanitizeHtmlStringForTests(adversarialChunk);
    assert.equal(/<script/i.test(sanitizedHtml), false);
    assert.equal(/window\.__pwned/i.test(sanitizedHtml), false);
    assert.equal(/\bonerror\b/i.test(sanitizedHtml), false);
    assert.equal(/javascript:/i.test(sanitizedHtml), false);
    assert.match(sanitizedHtml, /Safe surviving paragraph\./);
    assert.match(sanitizedHtml, /https:\/\/aifoc\.us\/headless-stopgap\//);
    assert.ok(telemetry.totalStripped >= 4);
  });

  it("validates href and img src schemes strictly", () => {
    assert.equal(validateHref("https://example.com").safe, true);
    assert.equal(validateHref("/stream/article").safe, true);
    assert.equal(validateHref("#live-demo").safe, true);
    assert.equal(validateHref("javascript:evil()").safe, false);
    assert.equal(validateHref("\t\nJaVaScRiPt:alert(1)").safe, false);
    assert.equal(validateHref("data:text/html,<script>1</script>").safe, false);

    assert.equal(validateImgSrc("x").safe, false);
    assert.equal(validateImgSrc("javascript:alert(1)").safe, false);
    assert.equal(validateImgSrc("https://example.com/a.png").safe, true);
    assert.equal(
      validateImgSrc("data:image/png;base64,iVBORw0KGgo=").safe,
      true
    );
  });

  it("honestly detects native setHTML() and DPU capabilities without spoofing", () => {
    const absent = detectDpuCapabilities({
      Element: { prototype: {} },
      Document: { prototype: {} },
      ReadableStream,
      DOMParser: undefined,
      PerformanceObserver: { supportedEntryTypes: ["layout-shift"] },
    });
    assert.equal(absent.nativeSetHtml, false);
    assert.equal(absent.nativeDpu, false);
    assert.equal(absent.layoutShiftApi, true);
    assert.equal(absent.loafApi, false);

    const present = detectDpuCapabilities({
      Element: { prototype: { setHTML() {}, patchSelf() {} } },
      Document: { prototype: {} },
      Sanitizer: function Sanitizer() {},
      ReadableStream,
      DOMParser: function DOMParser() {},
      PerformanceObserver: {
        supportedEntryTypes: ["layout-shift", "long-animation-frame"],
      },
    });
    assert.equal(present.nativeSetHtml, true);
    assert.equal(present.nativeDpu, true);
    assert.equal(present.loafApi, true);
  });
});
