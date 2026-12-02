import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import worker from "../src/worker.ts";
import {
  createDpuStreamParser,
  sanitizeHtmlStringForTests,
} from "../public/lib/dpu-stream.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");

function createMockEnv() {
  return {
    ASSETS: {
      async fetch(request) {
        const url = new URL(request.url);
        if (url.pathname === "/index.html") {
          return new Response("<!DOCTYPE html><html><title>Test</title></html>", {
            status: 200,
            headers: {
              "Content-Type": "text/html; charset=utf-8",
              "X-Frame-Options": "DENY",
            },
          });
        }
        if (url.pathname === "/styles.css") {
          return new Response("body {}", {
            status: 200,
            headers: { "Content-Type": "text/css; charset=utf-8" },
          });
        }
        if (url.pathname.endsWith(".js")) {
          return new Response("export {};", {
            status: 200,
            headers: { "Content-Type": "application/javascript; charset=utf-8" },
          });
        }
        return new Response("Not Found", { status: 404 });
      },
    },
  };
}

describe("Cloudflare Worker streaming engine and routes", () => {
  it("serves / with frame-ancestors CSP, no X-Frame-Options, no-cache, and nosniff", async () => {
    const env = createMockEnv();
    const res = await worker.fetch(
      new Request("https://dpu-out-of-order-streaming.kinlan-test.workers.dev/"),
      env
    );
    assert.equal(res.status, 200);
    const csp = res.headers.get("Content-Security-Policy") || "";
    assert.match(
      csp,
      /frame-ancestors 'self' https:\/\/aifoc\.us https:\/\/\*\.aifoc\.us http:\/\/localhost:\* http:\/\/127\.0\.0\.1:\*/
    );
    assert.equal(res.headers.get("X-Frame-Options"), null);
    assert.equal(res.headers.get("Cache-Control"), "no-cache");
    assert.equal(res.headers.get("X-Content-Type-Options"), "nosniff");
  });

  it("routes static assets, /stream/*, and /api/* via run_worker_first with no-cache", async () => {
    const env = createMockEnv();
    for (const assetPath of [
      "/styles.css",
      "/app.js",
      "/lib/dpu-stream.js",
      "/lib/syntax-highlight.js",
    ]) {
      const res = await worker.fetch(
        new Request(
          `https://dpu-out-of-order-streaming.kinlan-test.workers.dev${assetPath}`
        ),
        env
      );
      assert.equal(res.status, 200);
      assert.equal(res.headers.get("Cache-Control"), "no-cache");
      assert.equal(res.headers.get("X-Frame-Options"), null);
      assert.equal(res.headers.get("X-Content-Type-Options"), "nosniff");
    }

    const wranglerCfg = JSON.parse(
      fs.readFileSync(path.join(root, "wrangler.jsonc"), "utf8")
    );
    const workerFirst = wranglerCfg.assets?.run_worker_first || [];
    for (const required of [
      "/",
      "/index.html",
      "/styles.css",
      "/app.js",
      "/lib/*",
      "/stream/*",
      "/api/*",
    ]) {
      assert.ok(
        workerFirst.includes(required),
        `wrangler.jsonc run_worker_first must include ${required}`
      );
    }
  });

  it("streams out-of-order DPU chunks over TransformStream with fastest section arriving first", async () => {
    const env = createMockEnv();
    const res = await worker.fetch(
      new Request(
        "https://dpu-out-of-order-streaming.kinlan-test.workers.dev/stream/article?delays=80,60,40,20,0"
      ),
      env
    );

    assert.equal(res.status, 200);
    assert.equal(res.headers.get("Content-Type"), "text/html; charset=utf-8");
    assert.equal(res.headers.get("Cache-Control"), "no-cache, no-transform");
    assert.equal(res.headers.get("X-Accel-Buffering"), "no");
    assert.equal(res.headers.get("X-DPU-Stream-Mode"), "out-of-order");
    assert.equal(res.headers.get("X-Frame-Options"), null);
    assert.match(
      res.headers.get("Content-Security-Policy") || "",
      /frame-ancestors 'self' https:\/\/aifoc\.us/
    );

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    const parser = createDpuStreamParser();
    const events = [];
    let chunkReads = 0;

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      chunkReads += 1;
      events.push(...parser.push(decoder.decode(value, { stream: true })));
    }
    events.push(...parser.flush().events);

    assert.ok(chunkReads >= 2, `Expected incremental chunks, got ${chunkReads}`);
    const skeleton = events.find((e) => e.type === "skeleton");
    const patches = events.filter((e) => e.type === "patch");

    assert.ok(skeleton, "Expected initial skeleton chunk");
    assert.deepEqual(
      skeleton.markers.map((m) => m.id),
      ["sec-intro", "sec-intent", "sec-bench", "sec-notes", "sec-conclusion"]
    );
    assert.equal(patches.length, 5);
    // Conclusion (0ms) must arrive before Intro (80ms)
    assert.equal(patches[0].targetId, "sec-conclusion");
    assert.equal(patches[patches.length - 1].targetId, "sec-intro");
  });

  it("streams adversarial XSS probe chunk when xss=1 and sanitizer neutralizes all vectors", async () => {
    const env = createMockEnv();
    const res = await worker.fetch(
      new Request(
        "https://dpu-out-of-order-streaming.kinlan-test.workers.dev/stream/article?delays=25,20,15,10,0&xss=1&xssDelay=5"
      ),
      env
    );

    assert.equal(res.status, 200);
    assert.equal(res.headers.get("X-DPU-XSS-Probe"), "enabled");
    assert.equal(res.headers.get("X-DPU-Sections"), "6");

    const text = await res.text();
    const parser = createDpuStreamParser();
    const events = [...parser.push(text), ...parser.flush().events];
    const xssPatch = events.find((e) => e.type === "patch" && e.targetId === "sec-xss");

    assert.ok(xssPatch, "Expected sec-xss patch chunk in stream");
    assert.equal(xssPatch.isXssProbe, true);
    assert.match(xssPatch.rawHtml, /window\.__pwned=1/);
    assert.match(xssPatch.rawHtml, /javascript:evil\(\)/);

    const { sanitizedHtml, telemetry } = sanitizeHtmlStringForTests(xssPatch.rawHtml);
    assert.equal(/<script/i.test(sanitizedHtml), false);
    assert.equal(/onerror/i.test(sanitizedHtml), false);
    assert.equal(/href\s*=\s*["']?\s*javascript:/i.test(sanitizedHtml), false);
    assert.equal(/evil\(\)/i.test(sanitizedHtml), false);
    assert.match(sanitizedHtml, /Safe text surviving sanitization/);
    assert.ok(telemetry.strippedElements.includes("script"));
    assert.ok(telemetry.strippedAttributes.some((a) => a.includes("onerror")));
    assert.ok(telemetry.strippedProtocols.some((p) => p.includes("javascript:")));
  });

  it("supports blocking SSR mode and JSON health/presets endpoints", async () => {
    const env = createMockEnv();

    const blockingRes = await worker.fetch(
      new Request(
        "https://dpu-out-of-order-streaming.kinlan-test.workers.dev/stream/article?delays=20,15,10,5,0&mode=blocking"
      ),
      env
    );
    assert.equal(blockingRes.status, 200);
    assert.equal(blockingRes.headers.get("X-DPU-Stream-Mode"), "blocking-ssr");
    const blockingBody = await blockingRes.text();
    assert.match(blockingBody, /<\?start id="sec-intro"\?>/);
    assert.match(blockingBody, /<template for="sec-conclusion"/);

    const healthRes = await worker.fetch(
      new Request("https://dpu-out-of-order-streaming.kinlan-test.workers.dev/api/health"),
      env
    );
    assert.equal(healthRes.status, 200);
    const health = await healthRes.json();
    assert.equal(health.ok, true);
    assert.equal(health.service, "dpu-out-of-order-streaming");
    assert.equal(health.sections.length, 5);

    const presetsRes = await worker.fetch(
      new Request("https://dpu-out-of-order-streaming.kinlan-test.workers.dev/api/presets"),
      env
    );
    assert.equal(presetsRes.status, 200);
    const presetsData = await presetsRes.json();
    assert.equal(presetsData.ok, true);
    assert.ok(presetsData.presets.length >= 4);

    const methodNotAllowed = await worker.fetch(
      new Request(
        "https://dpu-out-of-order-streaming.kinlan-test.workers.dev/stream/article",
        { method: "POST" }
      ),
      env
    );
    assert.equal(methodNotAllowed.status, 405);
  });
});

describe("DOM, SVG, CSP, lockfile, and language-tone hygiene", () => {
  it("contains zero dangerous HTML/JS sinks across all source files", () => {
    const filesToCheck = [
      "src/worker.ts",
      "src/stream-engine.ts",
      "public/app.js",
      "public/lib/dpu-stream.js",
      "public/lib/syntax-highlight.js",
      "public/index.html",
    ];
    const dangerousSinkRe =
      /\b(innerHTML|outerHTML|insertAdjacentHTML|setHTMLUnsafe|document\.write)\b|\beval\s*\(|\bnew\s+Function\s*\(/;

    for (const rel of filesToCheck) {
      const content = fs.readFileSync(path.join(root, rel), "utf8");
      // Strip comments when verifying executable code has zero dangerous sinks
      const withoutLineComments = content.replace(/^\s*\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "");
      assert.equal(
        dangerousSinkRe.test(withoutLineComments),
        false,
        `Dangerous sink found in ${rel}`
      );
    }

    const html = fs.readFileSync(path.join(root, "public/index.html"), "utf8");
    assert.equal(
      /<script(?![^>]*\bsrc=)[^>]*>/i.test(html),
      false,
      "public/index.html must not contain inline <script>"
    );
    assert.equal(
      /\son[a-z]+\s*=/i.test(html),
      false,
      "public/index.html must not contain inline on*= event attributes"
    );
  });

  it("renders responsive @container arch-diagram without SVG <text>, supports ?embed=1 and dark mode", () => {
    const html = fs.readFileSync(path.join(root, "public/index.html"), "utf8");
    const css = fs.readFileSync(path.join(root, "public/styles.css"), "utf8");
    const appJs = fs.readFileSync(path.join(root, "public/app.js"), "utf8");

    const figMatch = html.match(/<figure class="diagram-card"[\s\S]*?<\/figure>/);
    assert.ok(figMatch, 'Expected <figure class="diagram-card">');
    assert.equal(/<text\b/i.test(figMatch[0]), false, "SVG must not contain <text>");
    assert.equal(/\sstyle=/i.test(figMatch[0]), false, "Diagram must not use inline style=");

    assert.match(css, /container:\s*arch-diagram\s*\/\s*inline-size/);
    assert.match(css, /@container\s+arch-diagram\s*\(min-width:\s*960px\)/);
    assert.match(css, /--paper:\s*#1c1a17/);
    assert.match(css, /\[data-embed="1"\]/);
    assert.match(appJs, /aifocus:lab-height/);
    assert.match(appJs, /ResizeObserver/);

    // Verify all external links have rel="noopener noreferrer" and target="_blank"
    const externalLinks = html.match(/<a\b[^>]*href="https?:\/\/[^"]*"[^>]*>/gi) || [];
    assert.ok(externalLinks.length >= 4);
    for (const tag of externalLinks) {
      assert.match(tag, /rel="noopener noreferrer"/, `Missing rel="noopener noreferrer" on ${tag}`);
      assert.match(tag, /target="_blank"/, `Missing target="_blank" on ${tag}`);
    }

    // Verify CSS hygiene and Lisbon travel guide showcase structure
    assert.equal(/overflow-wrap:\s*anywhere/i.test(css), false, "CSS must not use overflow-wrap: anywhere");
    assert.equal(/word-break:\s*break-all/i.test(css), false, "CSS must not use word-break: break-all");
    assert.match(css, /th\s*\{[^}]*white-space:\s*nowrap/i);
    assert.match(html, /48 Hours in Lisbon/);
    assert.match(html, /Stream Smoothly \(Reserved Slot Heights\)/);
    assert.match(html, /Break It: Auto-Height \(Watch Page Jump!\)/);
    assert.match(html, /Break It: Full-Page JS Replace \(Drop Cursor!\)/);
    assert.match(html, /Inject Hostile Ad\/Review XSS Chunk/);
    assert.match(html, /Customize Section Delays &amp; Inspect Raw/);
    assert.match(html, /<div class="table-wrap">\s*<table class="timeline-table">/);

    const liveDemoMatch = html.match(/<section id="live-demo"[\s\S]*?<\/section>\s*<figure class="diagram-card"/);
    assert.ok(liveDemoMatch, "Expected #live-demo section before architecture diagram");
    assert.match(
      liveDemoMatch[0],
      /<details class="glossary-panel">/,
      "Expected collapsible <details class=\"glossary-panel\"> inside #live-demo"
    );
  });

  it("uses plain technical prose with zero anthropomorphism and zero airlock-proxy in lockfile", () => {
    const anthroRe = /\b(thinks|believes|knows|understands|wants|learns|remembers|brain)\b/i;
    for (const rel of [
      "public/index.html",
      "public/app.js",
      "public/lib/dpu-stream.js",
      "src/worker.ts",
      "src/stream-engine.ts",
      "README.md",
    ]) {
      const text = fs.readFileSync(path.join(root, rel), "utf8");
      assert.equal(anthroRe.test(text), false, `Anthropomorphic term found in ${rel}`);
    }

    const lockfile = fs.readFileSync(path.join(root, "package-lock.json"), "utf8");
    assert.equal(/airlock-proxy/i.test(lockfile), false, "package-lock.json must not reference airlock-proxy");
  });
});
