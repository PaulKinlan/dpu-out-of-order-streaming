import {
  ARTICLE_SECTIONS,
  STREAM_PRESETS,
  createArticleStream,
  parseStreamConfig,
} from "./stream-engine.ts";

const CSP_HEADER = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "font-src 'self'",
  "img-src 'self' data:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'self' https://aifoc.us https://*.aifoc.us http://localhost:* http://127.0.0.1:*",
].join("; ");

function applySecurityHeaders(headers: Headers, isHtml = false): void {
  headers.delete("X-Frame-Options");
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("Referrer-Policy", "no-referrer");
  headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  if (isHtml) {
    headers.set("Content-Security-Policy", CSP_HEADER);
  }
}

function jsonResponse(
  body: unknown,
  status: number,
  extraHeaders: Record<string, string> = {},
  method = "GET"
): Response {
  const headers = new Headers({
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    ...extraHeaders,
  });
  applySecurityHeaders(headers, false);
  const serialized = method === "HEAD" ? null : JSON.stringify(body, null, 2);
  return new Response(serialized, { status, headers });
}

export default {
  async fetch(
    request: Request,
    env: Env,
    ctx?: ExecutionContext
  ): Promise<Response> {
    try {
      const url = new URL(request.url);
      const { pathname } = url;

      if (pathname === "/" || pathname === "/index.html") {
        if (request.method !== "GET" && request.method !== "HEAD") {
          return jsonResponse(
            { ok: false, error: "Method not allowed" },
            405,
            { Allow: "GET, HEAD" }
          );
        }
        const assetRequest = new Request(
          new URL("/index.html", url.origin).toString(),
          {
            method: request.method,
            headers: request.headers,
          }
        );
        const assetResponse = await env.ASSETS.fetch(assetRequest);
        const headers = new Headers(assetResponse.headers);
        headers.set("Cache-Control", "no-cache");
        applySecurityHeaders(headers, true);
        return new Response(
          request.method === "HEAD" ? null : assetResponse.body,
          {
            status: assetResponse.status,
            statusText: assetResponse.statusText,
            headers,
          }
        );
      }

      if (pathname === "/stream/article") {
        if (request.method !== "GET" && request.method !== "HEAD") {
          return jsonResponse(
            { ok: false, error: "Method not allowed; use GET /stream/article" },
            405,
            { Allow: "GET, HEAD" }
          );
        }

        const config = parseStreamConfig(url.searchParams);
        const headers = new Headers({
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "no-cache, no-transform",
          "X-Accel-Buffering": "no",
          "X-DPU-Stream-Mode": config.mode === "blocking" ? "blocking-ssr" : "out-of-order",
          "X-DPU-Format": config.format,
          "X-DPU-Sections": String(config.sections.length),
          "X-DPU-Delays": config.sections.map((s) => `${s.id}:${s.delayMs}ms`).join(","),
          "X-DPU-XSS-Probe": config.xssEnabled ? "enabled" : "disabled",
        });
        applySecurityHeaders(headers, true);

        if (request.method === "HEAD") {
          return new Response(null, { status: 200, headers });
        }

        const { readable, done } = createArticleStream(config);
        if (ctx && typeof ctx.waitUntil === "function") {
          ctx.waitUntil(done);
        }
        return new Response(readable, { status: 200, headers });
      }

      if (pathname === "/api/health") {
        if (request.method !== "GET" && request.method !== "HEAD") {
          return jsonResponse(
            { ok: false, error: "Method not allowed" },
            405,
            { Allow: "GET, HEAD" }
          );
        }
        return jsonResponse(
          {
            ok: true,
            service: "dpu-out-of-order-streaming",
            runtime: "cloudflare-workers",
            streamEndpoint: "/stream/article",
            sections: ARTICLE_SECTIONS.map((sec) => ({
              id: sec.id,
              key: sec.key,
              title: sec.title,
              defaultDelayMs: sec.defaultDelayMs,
              reservedHeightPx: sec.reservedHeightPx,
            })),
            supports: ["TransformStream", "out-of-order-dpu", "blocking-ssr", "xss-probe"],
            timestamp: new Date().toISOString(),
          },
          200,
          {},
          request.method
        );
      }

      if (pathname === "/api/presets") {
        if (request.method !== "GET" && request.method !== "HEAD") {
          return jsonResponse(
            { ok: false, error: "Method not allowed" },
            405,
            { Allow: "GET, HEAD" }
          );
        }
        return jsonResponse(
          {
            ok: true,
            presets: STREAM_PRESETS,
          },
          200,
          {},
          request.method
        );
      }

      if (pathname.startsWith("/api/") || pathname.startsWith("/stream/")) {
        return jsonResponse(
          { ok: false, error: "Unknown endpoint", path: pathname },
          404,
          {},
          request.method
        );
      }

      const assetResponse = await env.ASSETS.fetch(request);
      const headers = new Headers(assetResponse.headers);
      applySecurityHeaders(headers, false);
      if (
        pathname === "/app.js" ||
        pathname === "/styles.css" ||
        (pathname.startsWith("/lib/") && pathname.endsWith(".js"))
      ) {
        headers.set("Cache-Control", "no-cache");
      }
      return new Response(
        request.method === "HEAD" ? null : assetResponse.body,
        {
          status: assetResponse.status,
          statusText: assetResponse.statusText,
          headers,
        }
      );
    } catch (error) {
      console.error(
        JSON.stringify({
          message: "unhandled worker error",
          error: error instanceof Error ? error.message : String(error),
        })
      );
      return jsonResponse({ ok: false, error: "Internal server error" }, 500);
    }
  },
} satisfies ExportedHandler<Env>;
