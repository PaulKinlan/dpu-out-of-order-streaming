/**
 * Declarative Partial Updates (WICG DPU) streaming parser, safe HTML allowlist
 * sanitizer (native setHTML() when available, DOMParser + importNode fallback),
 * surgical Comment-range DOM patcher, and telemetry utilities.
 *
 * Security invariant: ZERO unsafe string-to-HTML or dynamic-code sinks.
 */

export const ALLOWED_ELEMENTS = new Set([
  "article",
  "section",
  "header",
  "footer",
  "div",
  "span",
  "p",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "ul",
  "ol",
  "li",
  "dl",
  "dt",
  "dd",
  "table",
  "thead",
  "tbody",
  "tr",
  "th",
  "td",
  "pre",
  "code",
  "strong",
  "em",
  "b",
  "i",
  "small",
  "mark",
  "blockquote",
  "time",
  "a",
  "label",
  "input",
  "img",
]);

export const ALWAYS_DROP_WITH_CHILDREN = new Set([
  "script",
  "style",
  "iframe",
  "object",
  "embed",
  "noscript",
  "template",
]);

/** @type {Record<string, Set<string>>} */
const ELEMENT_EXTRA_ATTRS = {
  a: new Set(["href", "title", "target", "rel"]),
  img: new Set(["src", "alt", "width", "height"]),
  label: new Set(["for"]),
  input: new Set(["type", "placeholder", "autocomplete", "value", "aria-label"]),
  time: new Set(["datetime"]),
};

const GLOBAL_SAFE_ATTRS = new Set([
  "id",
  "class",
  "role",
  "title",
  "tabindex",
  "aria-label",
  "aria-live",
  "aria-hidden",
]);

const SAFE_DATA_ATTR_PREFIX = "data-";
const SAFE_DATA_ATTR_PATTERN = /^data-[a-z0-9-]+$/;
const SAFE_DATA_IMAGE_URI = /^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/;

/**
 * Strip ASCII control characters and whitespace before inspecting URL schemes.
 * @param {string} raw
 * @returns {string}
 */
function normalizeUrlForCheck(raw) {
  return String(raw || "").replace(/[\u0000-\u0020\u007f]+/g, "").trim();
}

/**
 * Validate whether an anchor href is safe (blocks javascript:, vbscript:, data:).
 * @param {string} rawHref
 * @returns {{ safe: boolean, reason: string }}
 */
export function validateHref(rawHref) {
  const cleaned = normalizeUrlForCheck(rawHref);
  if (!cleaned) {
    return { safe: false, reason: "empty-href" };
  }
  const lower = cleaned.toLowerCase();
  if (
    lower.startsWith("javascript:") ||
    lower.startsWith("vbscript:") ||
    lower.startsWith("data:")
  ) {
    const scheme = lower.slice(0, lower.indexOf(":") + 1);
    return { safe: false, reason: scheme };
  }
  if (
    lower.startsWith("https://") ||
    lower.startsWith("http://") ||
    cleaned.startsWith("/") ||
    cleaned.startsWith("#")
  ) {
    return { safe: true, reason: "allowed" };
  }
  return { safe: false, reason: "non-allowlisted-scheme" };
}

/**
 * Validate whether an image src is safe (only explicit https:// or data:image/* base64).
 * Prevents broken relative probe URLs like src=x from triggering network requests.
 * @param {string} rawSrc
 * @returns {{ safe: boolean, reason: string }}
 */
export function validateImgSrc(rawSrc) {
  const cleaned = normalizeUrlForCheck(rawSrc);
  if (!cleaned) {
    return { safe: false, reason: "empty-src" };
  }
  const lower = cleaned.toLowerCase();
  if (lower.startsWith("javascript:") || lower.startsWith("vbscript:")) {
    return { safe: false, reason: lower.slice(0, lower.indexOf(":") + 1) };
  }
  if (lower.startsWith("https://") || SAFE_DATA_IMAGE_URI.test(cleaned)) {
    return { safe: true, reason: "allowed" };
  }
  return { safe: false, reason: "non-allowlisted-img-src" };
}

/**
 * Honest feature detection for native Sanitizer API / setHTML(), native WICG DPU,
 * ReadableStream, and PerformanceObserver entry types.
 * @param {any} [win]
 */
export function detectDpuCapabilities(win) {
  const targetWin = win || (typeof window !== "undefined" ? window : null);
  const ElementCtor = targetWin && targetWin.Element ? targetWin.Element : null;
  const DocumentCtor = targetWin && targetWin.Document ? targetWin.Document : null;
  const PerfObs = targetWin && targetWin.PerformanceObserver ? targetWin.PerformanceObserver : null;
  const supportedTypes =
    PerfObs && Array.isArray(PerfObs.supportedEntryTypes)
      ? PerfObs.supportedEntryTypes
      : [];

  const nativeSetHtml = Boolean(
    ElementCtor &&
      ElementCtor.prototype &&
      "setHTML" in ElementCtor.prototype &&
      typeof targetWin.Sanitizer === "function"
  );

  const nativeDpu = Boolean(
    (ElementCtor &&
      ElementCtor.prototype &&
      ("patchSelf" in ElementCtor.prototype ||
        "streamHTML" in ElementCtor.prototype)) ||
      (DocumentCtor &&
        DocumentCtor.prototype &&
        "patchAll" in DocumentCtor.prototype)
  );

  const readableStream = Boolean(
    targetWin &&
      typeof targetWin.ReadableStream === "function" &&
      typeof TextDecoder === "function"
  );

  const domParser = Boolean(targetWin && typeof targetWin.DOMParser === "function");

  return {
    nativeSetHtml,
    nativeDpu,
    readableStream,
    domParser,
    layoutShiftApi: supportedTypes.includes("layout-shift"),
    loafApi: supportedTypes.includes("long-animation-frame"),
  };
}

/**
 * Pure static inspection of raw HTML chunks for executable vectors.
 * Works identically in Node tests and browser telemetry reporting.
 * @param {string} rawHtml
 */
export function inspectRawHtmlVectors(rawHtml) {
  const source = String(rawHtml || "");
  /** @type {string[]} */
  const strippedElements = [];
  /** @type {string[]} */
  const strippedAttributes = [];
  /** @type {string[]} */
  const strippedProtocols = [];

  const scriptRe = /<\s*(script|iframe|object|embed|style)\b[^>]*>/gi;
  let m;
  while ((m = scriptRe.exec(source)) !== null) {
    strippedElements.push(m[1].toLowerCase());
  }

  const eventAttrRe = /\s(on[a-z]+)\s*=/gi;
  while ((m = eventAttrRe.exec(source)) !== null) {
    strippedAttributes.push(m[1].toLowerCase());
  }

  const jsProtoRe = /\b(href|src)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi;
  while ((m = jsProtoRe.exec(source)) !== null) {
    const attrName = m[1].toLowerCase();
    const attrVal = m[2] ?? m[3] ?? m[4] ?? "";
    if (attrName === "href") {
      const check = validateHref(attrVal);
      if (!check.safe) {
        strippedProtocols.push(`href:${check.reason}`);
      }
    } else if (attrName === "src") {
      const check = validateImgSrc(attrVal);
      if (!check.safe) {
        strippedProtocols.push(`src:${check.reason}`);
      }
    }
  }

  return {
    hasVectors:
      strippedElements.length > 0 ||
      strippedAttributes.length > 0 ||
      strippedProtocols.length > 0,
    strippedElements,
    strippedAttributes,
    strippedProtocols,
  };
}

/**
 * Pure string-level allowlist sanitizer for Node environments without DOMParser.
 * Removes dangerous elements with contents, strips on* attributes and unsafe
 * javascript:/vbscript:/data: URLs while preserving safe text and markup.
 * @param {string} rawHtml
 */
export function sanitizeHtmlStringForTests(rawHtml) {
  const source = String(rawHtml || "");
  /** @type {string[]} */
  const strippedElements = [];
  /** @type {string[]} */
  const strippedAttributes = [];
  /** @type {string[]} */
  const strippedProtocols = [];

  // 1. Remove dangerous block elements and their inner contents
  let cleaned = source.replace(
    /<\s*(script|style|iframe|object|embed|noscript)\b[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi,
    (_full, tag) => {
      strippedElements.push(String(tag).toLowerCase());
      return "";
    }
  );
  // Also catch unclosed/self-closing dangerous elements
  cleaned = cleaned.replace(
    /<\s*(script|style|iframe|object|embed|noscript)\b[^>]*\/?>/gi,
    (_full, tag) => {
      strippedElements.push(String(tag).toLowerCase());
      return "";
    }
  );

  // 2. Filter attributes on remaining start tags
  cleaned = cleaned.replace(
    /<(\/?)([a-zA-Z][a-zA-Z0-9-]*)(\s[^>]*)?>/g,
    (_full, slash, rawTag, rawAttrs) => {
      const tag = String(rawTag).toLowerCase();
      if (!ALLOWED_ELEMENTS.has(tag)) {
        if (!slash) {
          strippedElements.push(tag);
        }
        return "";
      }
      if (slash) {
        return `</${tag}>`;
      }
      if (!rawAttrs) {
        return `<${tag}>`;
      }

      const extraAllowed = ELEMENT_EXTRA_ATTRS[tag] || new Set();
      /** @type {string[]} */
      const keptAttrs = [];
      const attrRe =
        /([a-zA-Z_:][a-zA-Z0-9_.:-]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
      let am;
      while ((am = attrRe.exec(rawAttrs)) !== null) {
        const name = am[1].toLowerCase();
        const val = am[2] ?? am[3] ?? am[4] ?? "";

        if (name.startsWith("on")) {
          strippedAttributes.push(`${tag}[${name}]`);
          continue;
        }
        const isSafeData =
          name.startsWith(SAFE_DATA_ATTR_PREFIX) && SAFE_DATA_ATTR_PATTERN.test(name);
        if (!GLOBAL_SAFE_ATTRS.has(name) && !extraAllowed.has(name) && !isSafeData) {
          strippedAttributes.push(`${tag}[${name}]`);
          continue;
        }
        if (tag === "input" && name === "type" && val.toLowerCase() !== "text") {
          strippedAttributes.push(`${tag}[type=${val}]`);
          continue;
        }
        if (name === "href") {
          const check = validateHref(val);
          if (!check.safe) {
            strippedProtocols.push(`${tag}[href=${check.reason}]`);
            continue;
          }
        }
        if (name === "src") {
          const check = validateImgSrc(val);
          if (!check.safe) {
            strippedProtocols.push(`${tag}[src=${check.reason}]`);
            continue;
          }
        }
        const escapedVal = val.replace(/"/g, "&quot;");
        keptAttrs.push(`${name}="${escapedVal}"`);
      }

      return keptAttrs.length > 0 ? `<${tag} ${keptAttrs.join(" ")}>` : `<${tag}>`;
    }
  );

  return {
    sanitizedHtml: cleaned,
    telemetry: {
      engine: "string-allowlist",
      strippedElements,
      strippedAttributes,
      strippedProtocols,
      totalStripped:
        strippedElements.length +
        strippedAttributes.length +
        strippedProtocols.length,
    },
  };
}

/**
 * Recursively copy only allowlisted elements, attributes, text, and DPU marker
 * comments from an inert DOMParser document into a live DocumentFragment.
 * Never touches unsafe string-to-HTML sinks.
 *
 * @param {Document} targetDoc
 * @param {Node} sourceNode
 * @param {Node} destParent
 * @param {{
 *   strippedElements: string[],
 *   strippedAttributes: string[],
 *   strippedProtocols: string[],
 *   keptElements: number
 * }} stats
 */
function importSanitizedNode(targetDoc, sourceNode, destParent, stats) {
  // Node.TEXT_NODE === 3
  if (sourceNode.nodeType === 3) {
    destParent.appendChild(targetDoc.createTextNode(sourceNode.nodeValue || ""));
    return;
  }

  // Node.COMMENT_NODE === 8 — preserve WICG DPU <?start ...?> and <?end?> comments
  if (sourceNode.nodeType === 8) {
    const val = sourceNode.nodeValue || "";
    if (/^\?start\s+id="[a-zA-Z0-9_-]+"\?$/.test(val) || val === "?end?") {
      destParent.appendChild(targetDoc.createComment(val));
    }
    return;
  }

  // Node.ELEMENT_NODE === 1
  if (sourceNode.nodeType !== 1) {
    return;
  }

  const el = /** @type {Element} */ (sourceNode);
  const tag = el.tagName.toLowerCase();

  if (ALWAYS_DROP_WITH_CHILDREN.has(tag)) {
    stats.strippedElements.push(tag);
    return;
  }

  if (!ALLOWED_ELEMENTS.has(tag)) {
    stats.strippedElements.push(tag);
    // Unwrap safe text/children for non-executable unknown wrappers
    for (let i = 0; i < el.childNodes.length; i += 1) {
      importSanitizedNode(targetDoc, el.childNodes[i], destParent, stats);
    }
    return;
  }

  const cleanEl = targetDoc.createElement(tag);
  const extraAllowed = ELEMENT_EXTRA_ATTRS[tag] || new Set();

  for (let i = 0; i < el.attributes.length; i += 1) {
    const attr = el.attributes[i];
    const name = attr.name.toLowerCase();
    const val = attr.value;

    if (name.startsWith("on")) {
      stats.strippedAttributes.push(`${tag}[${name}]`);
      continue;
    }
    const isSafeData =
      name.startsWith(SAFE_DATA_ATTR_PREFIX) && SAFE_DATA_ATTR_PATTERN.test(name);
    if (!GLOBAL_SAFE_ATTRS.has(name) && !extraAllowed.has(name) && !isSafeData) {
      stats.strippedAttributes.push(`${tag}[${name}]`);
      continue;
    }
    if (tag === "input" && name === "type" && val.toLowerCase() !== "text") {
      stats.strippedAttributes.push(`${tag}[type=${val}]`);
      continue;
    }
    if (name === "href") {
      const check = validateHref(val);
      if (!check.safe) {
        stats.strippedProtocols.push(`${tag}[href=${check.reason}]`);
        continue;
      }
      if (val.startsWith("http://") || val.startsWith("https://")) {
        cleanEl.setAttribute("rel", "noopener noreferrer");
        cleanEl.setAttribute("target", "_blank");
      }
    }
    if (name === "src") {
      const check = validateImgSrc(val);
      if (!check.safe) {
        stats.strippedProtocols.push(`${tag}[src=${check.reason}]`);
        continue;
      }
    }
    cleanEl.setAttribute(name, val);
  }

  if (tag === "img" && !cleanEl.hasAttribute("src")) {
    cleanEl.setAttribute("alt", "[sanitized img: unsafe src/handler stripped]");
    cleanEl.classList.add("dpu-sanitized-img-stub");
  }

  stats.keptElements += 1;
  destParent.appendChild(cleanEl);

  for (let i = 0; i < el.childNodes.length; i += 1) {
    importSanitizedNode(targetDoc, el.childNodes[i], cleanEl, stats);
  }
}

/**
 * Convert raw HTML into a sanitized DocumentFragment.
 * Calls native Element.prototype.setHTML() ONLY when natively present AND
 * requested ("auto" or "native"); otherwise parses with DOMParser("text/html")
 * and imports allowlisted nodes via safe Document node creation.
 *
 * @param {Document} targetDoc
 * @param {string} rawHtml
 * @param {{ engineMode?: "auto" | "native" | "polyfill" }} [options]
 */
export function sanitizeHtmlToFragment(targetDoc, rawHtml, options = {}) {
  const mode = options.engineMode || "auto";
  const win = targetDoc.defaultView || (typeof window !== "undefined" ? window : null);
  const caps = detectDpuCapabilities(win);
  const fragment = targetDoc.createDocumentFragment();
  const vectorScan = inspectRawHtmlVectors(rawHtml);

  const shouldUseNative =
    caps.nativeSetHtml && (mode === "native" || mode === "auto");

  if (shouldUseNative) {
    const tempHost = targetDoc.createElement("div");
    const SanitizerCtor = /** @type {any} */ (win).Sanitizer;
    /** @type {any} */ (tempHost).setHTML(rawHtml, {
      sanitizer: new SanitizerCtor(),
    });
    // Strip broken relative img src=x if native setHTML preserved img without onerror
    const imgs = tempHost.querySelectorAll("img");
    for (let i = 0; i < imgs.length; i += 1) {
      const img = imgs[i];
      const src = img.getAttribute("src") || "";
      if (!validateImgSrc(src).safe) {
        img.removeAttribute("src");
        img.setAttribute("alt", "[sanitized img: unsafe src/handler stripped]");
      }
    }
    let keptElements = 0;
    while (tempHost.firstChild) {
      if (tempHost.firstChild.nodeType === 1) {
        keptElements += 1;
      }
      fragment.appendChild(targetDoc.importNode(tempHost.firstChild, true));
      tempHost.removeChild(tempHost.firstChild);
    }
    return {
      fragment,
      telemetry: {
        engine: "native-setHTML",
        strippedElements: vectorScan.strippedElements,
        strippedAttributes: vectorScan.strippedAttributes,
        strippedProtocols: vectorScan.strippedProtocols,
        keptElements,
        totalStripped:
          vectorScan.strippedElements.length +
          vectorScan.strippedAttributes.length +
          vectorScan.strippedProtocols.length,
      },
    };
  }

  const ParserCtor =
    (win && win.DOMParser) ||
    (typeof DOMParser !== "undefined" ? DOMParser : null);
  if (!ParserCtor) {
    throw new Error("DOMParser is unavailable in this environment");
  }

  const parser = new ParserCtor();
  const inertDoc = parser.parseFromString(rawHtml, "text/html");
  const stats = {
    strippedElements: /** @type {string[]} */ ([]),
    strippedAttributes: /** @type {string[]} */ ([]),
    strippedProtocols: /** @type {string[]} */ ([]),
    keptElements: 0,
  };

  const body = inertDoc.body;
  if (body) {
    for (let i = 0; i < body.childNodes.length; i += 1) {
      importSanitizedNode(targetDoc, body.childNodes[i], fragment, stats);
    }
  }

  return {
    fragment,
    telemetry: {
      engine: "polyfill-domparser-allowlist",
      strippedElements: stats.strippedElements,
      strippedAttributes: stats.strippedAttributes,
      strippedProtocols: stats.strippedProtocols,
      keptElements: stats.keptElements,
      totalStripped:
        stats.strippedElements.length +
        stats.strippedAttributes.length +
        stats.strippedProtocols.length,
    },
  };
}

/**
 * Parse WICG DPU processing-instruction markers <?start id="..."?>...<?end?> from HTML.
 * @param {string} html
 */
export function parseDpuMarkers(html) {
  const source = String(html || "");
  const startRe = /<\?start\s+id="([a-zA-Z0-9_-]+)"\?>/g;
  /** @type {Array<{ id: string, startIndex: number, endIndex: number, placeholderHtml: string }>} */
  const markers = [];
  let match;
  while ((match = startRe.exec(source)) !== null) {
    const id = match[1];
    const bodyStart = match.index + match[0].length;
    const endIdx = source.indexOf("<?end?>", bodyStart);
    if (endIdx === -1) {
      continue;
    }
    markers.push({
      id,
      startIndex: match.index,
      endIndex: endIdx + "<?end?>".length,
      placeholderHtml: source.slice(bodyStart, endIdx).trim(),
    });
  }
  return markers;
}

/**
 * Parse attributes from a <template ...> opening tag.
 * @param {string} openTag
 * @returns {Record<string, string>}
 */
function parseTemplateAttributes(openTag) {
  /** @type {Record<string, string>} */
  const attrs = {};
  const attrRe = /([a-zA-Z0-9_-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g;
  let match;
  while ((match = attrRe.exec(openTag)) !== null) {
    attrs[match[1].toLowerCase()] = match[2] ?? match[3] ?? match[4] ?? "";
  }
  return attrs;
}

/**
 * Incremental parser for an HTTP stream emitting:
 * 1) Initial HTML skeleton containing <?start id="..."?>...<?end?> markers
 * 2) Out-of-order <template for="..." patch-mode="replace">...</template> chunks
 *
 * Handles arbitrary TCP / ReadableStream chunk boundaries cleanly.
 */
export function createDpuStreamParser() {
  let buffer = "";
  let skeletonEmitted = false;
  let totalBytes = 0;
  let skeletonBytes = 0;
  let maxBufferBytes = 0;
  let patchCount = 0;
  /** @type {number[]} */
  const arrivalOrderIndices = [];

  /**
   * @param {string} chunkText
   * @returns {Array<
   *   | { type: "skeleton", html: string, markers: ReturnType<typeof parseDpuMarkers>, byteLength: number }
   *   | {
   *       type: "patch",
   *       targetId: string,
   *       patchMode: "replace" | "append" | "prepend",
   *       seq: number,
   *       orderIndex: number,
   *       delayMs: number,
   *       serverEmittedMs: number,
   *       isXssProbe: boolean,
   *       rawHtml: string,
   *       byteLength: number
   *     }
   * >}
   */
  function push(chunkText) {
    const text = String(chunkText || "");
    const chunkBytes = new TextEncoder().encode(text).byteLength;
    totalBytes += chunkBytes;
    buffer += text;
    const currentBufferBytes = new TextEncoder().encode(buffer).byteLength;
    if (currentBufferBytes > maxBufferBytes) {
      maxBufferBytes = currentBufferBytes;
    }

    /** @type {any[]} */
    const events = [];

    if (!skeletonEmitted) {
      const templateIdx = buffer.search(/<template\b/i);
      const shellCloseMarker = "</div>";
      const shellStart = buffer.indexOf('<div class="dpu-article-shell"');
      let skeletonEnd = -1;

      if (templateIdx !== -1) {
        skeletonEnd = templateIdx;
      } else if (shellStart !== -1) {
        // Skeleton ends at the outer dpu-article-shell closing </div> after the last </section>
        const lastSectionClose = buffer.lastIndexOf("</section>");
        if (lastSectionClose !== -1) {
          const closeDivAfter = buffer.indexOf(shellCloseMarker, lastSectionClose);
          if (closeDivAfter !== -1) {
            skeletonEnd = closeDivAfter + shellCloseMarker.length;
          }
        }
      }

      if (skeletonEnd !== -1) {
        const skeletonHtml = buffer.slice(0, skeletonEnd).trim();
        buffer = buffer.slice(skeletonEnd);
        skeletonEmitted = true;
        skeletonBytes = new TextEncoder().encode(skeletonHtml).byteLength;
        events.push({
          type: "skeleton",
          html: skeletonHtml,
          markers: parseDpuMarkers(skeletonHtml),
          byteLength: skeletonBytes,
        });
      }
    }

    if (skeletonEmitted) {
      while (true) {
        const openMatch = /<template\b[^>]*>/i.exec(buffer);
        if (!openMatch) {
          break;
        }
        const openStart = openMatch.index;
        const openEnd = openStart + openMatch[0].length;
        const closeIdx = buffer.indexOf("</template>", openEnd);
        if (closeIdx === -1) {
          break;
        }

        const openTag = openMatch[0];
        const rawHtml = buffer.slice(openEnd, closeIdx).trim();
        const fullChunk = buffer.slice(openStart, closeIdx + "</template>".length);
        buffer = buffer.slice(closeIdx + "</template>".length);

        const attrs = parseTemplateAttributes(openTag);
        const targetId = attrs["for"] || "";
        if (!targetId) {
          continue;
        }

        const rawMode = (attrs["patch-mode"] || "replace").toLowerCase();
        /** @type {"replace" | "append" | "prepend"} */
        const patchMode =
          rawMode === "append" || rawMode === "prepend" ? rawMode : "replace";

        patchCount += 1;
        const seq = Number(attrs["data-seq"] || patchCount);
        const orderIndex = Number(attrs["data-order-index"] ?? patchCount - 1);
        const delayMs = Number(attrs["data-delay-ms"] || 0);
        const serverEmittedMs = Number(attrs["data-emitted-ms"] || 0);
        const isXssProbe = attrs["data-xss-probe"] === "1";

        arrivalOrderIndices.push(orderIndex);

        events.push({
          type: "patch",
          targetId,
          patchMode,
          seq,
          orderIndex,
          delayMs,
          serverEmittedMs,
          isXssProbe,
          rawHtml,
          byteLength: new TextEncoder().encode(fullChunk).byteLength,
        });
      }
    }

    return events;
  }

  function flush() {
    /** @type {any[]} */
    const trailingEvents = [];
    if (!skeletonEmitted && buffer.trim().length > 0) {
      const skeletonHtml = buffer.trim();
      skeletonEmitted = true;
      skeletonBytes = new TextEncoder().encode(skeletonHtml).byteLength;
      trailingEvents.push({
        type: "skeleton",
        html: skeletonHtml,
        markers: parseDpuMarkers(skeletonHtml),
        byteLength: skeletonBytes,
      });
      buffer = "";
    }

    return {
      events: trailingEvents,
      stats: {
        totalBytes,
        skeletonBytes,
        patchCount,
        maxBufferBytes,
        outOfOrderInversions: countOrderInversions(arrivalOrderIndices),
      },
    };
  }

  return { push, flush };
}

/**
 * Count how many pairs arrived out of canonical document reading order.
 * @param {readonly number[]} arrivalOrderIndices
 * @returns {number}
 */
export function countOrderInversions(arrivalOrderIndices) {
  let inversions = 0;
  for (let i = 0; i < arrivalOrderIndices.length; i += 1) {
    for (let j = i + 1; j < arrivalOrderIndices.length; j += 1) {
      if (arrivalOrderIndices[i] > arrivalOrderIndices[j]) {
        inversions += 1;
      }
    }
  }
  return inversions;
}

/**
 * Compute streaming latency and out-of-order arrival metrics from recorded events.
 * @param {{
 *   skeletonAtMs: number,
 *   patches: ReadonlyArray<{
 *     targetId: string,
 *     orderIndex: number,
 *     receivedAtMs: number,
 *     delayMs: number,
 *     byteLength: number
 *   }>,
 *   domOrderIds?: readonly string[]
 * }} summary
 */
export function computeStreamMetrics(summary) {
  const patches = summary.patches || [];
  const ttfbMs = Math.max(0, Math.round(summary.skeletonAtMs || 0));
  const firstSectionMs =
    patches.length > 0
      ? Math.round(Math.min(...patches.map((p) => p.receivedAtMs)))
      : ttfbMs;
  const completeMs =
    patches.length > 0
      ? Math.round(Math.max(...patches.map((p) => p.receivedAtMs)))
      : ttfbMs;
  const arrivalOrder = patches.map((p) => p.targetId);
  const canonicalOrder = [...patches]
    .sort((a, b) => a.orderIndex - b.orderIndex)
    .map((p) => p.targetId);
  const inversions = countOrderInversions(patches.map((p) => p.orderIndex));
  const domOrder = summary.domOrderIds ? [...summary.domOrderIds] : canonicalOrder;
  const orderPreserved =
    domOrder.length === canonicalOrder.length &&
    domOrder.every((id, idx) => id === canonicalOrder[idx]);

  return {
    ttfbMs,
    firstSectionMs,
    completeMs,
    streamingAdvantageMs: Math.max(0, completeMs - firstSectionMs),
    outOfOrderInversions: inversions,
    arrivalOrder,
    canonicalOrder,
    orderPreserved,
  };
}

/**
 * Locate live WICG DPU Comment marker pairs (?start id="..."? ... ?end?) in a DOM subtree.
 * @param {ParentNode} root
 */
export function findDpuCommentRanges(root) {
  const doc = root.ownerDocument || /** @type {Document} */ (root);
  /** @type {Map<string, { id: string, startNode: Comment, endNode: Comment, parent: Node }>} */
  const ranges = new Map();
  if (!doc || typeof doc.createTreeWalker !== "function") {
    return ranges;
  }

  const walker = doc.createTreeWalker(root, 128); // NodeFilter.SHOW_COMMENT === 128
  /** @type {Comment | null} */
  let current = /** @type {Comment | null} */ (walker.nextNode());
  while (current) {
    const text = (current.nodeValue || "").trim();
    const startMatch = /^\?start\s+id="([a-zA-Z0-9_-]+)"\?$/.exec(text);
    if (startMatch && current.parentNode) {
      const id = startMatch[1];
      let sib = current.nextSibling;
      while (sib) {
        if (sib.nodeType === 8 && (sib.nodeValue || "").trim() === "?end?") {
          ranges.set(id, {
            id,
            startNode: current,
            endNode: /** @type {Comment} */ (sib),
            parent: current.parentNode,
          });
          break;
        }
        sib = sib.nextSibling;
      }
    }
    current = /** @type {Comment | null} */ (walker.nextNode());
  }
  return ranges;
}

/**
 * Surgically patch a Comment-bounded DPU slot in place without touching sibling nodes
 * (preserving focus inside any active <input> outside the patched range).
 *
 * @param {Element} root
 * @param {{
 *   targetId: string,
 *   patchMode: "replace" | "append" | "prepend",
 *   rawHtml: string
 * }} patch
 * @param {{ engineMode?: "auto" | "native" | "polyfill" }} [options]
 */
export function applyDpuPatch(root, patch, options = {}) {
  const started = typeof performance !== "undefined" ? performance.now() : Date.now();
  const doc = root.ownerDocument;
  const ranges = findDpuCommentRanges(root);
  const range = ranges.get(patch.targetId);

  if (!range || !doc) {
    return {
      ok: false,
      targetId: patch.targetId,
      engineUsed: "none",
      nodesRemoved: 0,
      nodesInserted: 0,
      durationMs: 0,
      telemetry: {
        engine: "none",
        strippedElements: [],
        strippedAttributes: [],
        strippedProtocols: [],
        keptElements: 0,
        totalStripped: 0,
      },
    };
  }

  const { fragment, telemetry } = sanitizeHtmlToFragment(doc, patch.rawHtml, options);
  const nodesInserted = fragment.childNodes.length;
  let nodesRemoved = 0;

  if (patch.patchMode === "replace") {
    let cursor = range.startNode.nextSibling;
    while (cursor && cursor !== range.endNode) {
      const next = cursor.nextSibling;
      range.parent.removeChild(cursor);
      nodesRemoved += 1;
      cursor = next;
    }
    range.parent.insertBefore(fragment, range.endNode);
  } else if (patch.patchMode === "prepend") {
    range.parent.insertBefore(fragment, range.startNode.nextSibling);
  } else {
    range.parent.insertBefore(fragment, range.endNode);
  }

  if (range.parent instanceof Element) {
    range.parent.classList.remove("dpu-slot-pending");
    range.parent.classList.add("dpu-slot-patched");
    range.parent.setAttribute("data-patched", "1");
  }

  const ended = typeof performance !== "undefined" ? performance.now() : Date.now();

  return {
    ok: true,
    targetId: patch.targetId,
    engineUsed: telemetry.engine,
    nodesRemoved,
    nodesInserted,
    durationMs: Number((ended - started).toFixed(3)),
    telemetry,
  };
}

/**
 * Eager JS Signal-like full-container re-render baseline.
 * Rebuilds the entire container DOM tree on every chunk update so the demo
 * can directly compare DOM churn, task time, and focus disruption against DPU.
 *
 * @param {Element} container
 * @param {Array<{ id: string, title: string, delayMs: number, html: string | null }>} slots
 * @param {{
 *   reserveHeights: boolean,
 *   focusValue?: string,
 *   preserveInputValue?: boolean,
 *   inputId?: string,
 *   focusLabel?: string,
 *   focusPlaceholder?: string,
 *   statusText?: string,
 *   statusDanger?: boolean,
 *   clobberCount?: number
 * }} options
 */
export function renderEagerBaselineFullSubtree(container, slots, options) {
  const started = typeof performance !== "undefined" ? performance.now() : Date.now();
  const doc = container.ownerDocument;
  const activeBefore = doc.activeElement;
  const hadFocusInside = Boolean(activeBefore && container.contains(activeBefore));

  let nodesRemoved = 0;
  while (container.firstChild) {
    container.removeChild(container.firstChild);
    nodesRemoved += 1;
  }

  const shell = doc.createElement("div");
  shell.className = "dpu-article-shell dpu-baseline-shell";
  shell.setAttribute("data-reserve", options.reserveHeights ? "1" : "0");

  const inputId = options.inputId || "baseline-focus-input";
  const preserveValue = options.preserveInputValue !== false;

  let nodesInserted = 1;
  for (let i = 0; i < slots.length; i += 1) {
    const slot = slots[i];
    if (slot.id === "sec-conclusion") {
      const focusBar = doc.createElement("div");
      focusBar.className = options.statusDanger
        ? "dpu-focus-probe-slot dpu-focus-clobbered"
        : "dpu-focus-probe-slot";
      focusBar.setAttribute("data-focus-anchor", "1");

      const head = doc.createElement("div");
      head.className = "dpu-focus-head";

      const lbl = doc.createElement("label");
      lbl.className = "dpu-focus-label";
      lbl.setAttribute("for", inputId);
      lbl.textContent =
        options.focusLabel || "Type your Lisbon packing note while it loads";

      const pill = doc.createElement("span");
      pill.id = "packing-note-status";
      pill.className = options.statusDanger
        ? "dpu-focus-pill dpu-focus-pill-danger"
        : "dpu-focus-pill";
      pill.textContent =
        options.statusText || "Full-Page JS Replace · Re-mounted on every chunk";

      head.appendChild(lbl);
      head.appendChild(pill);

      const inp = doc.createElement("input");
      inp.id = inputId;
      inp.className = "dpu-focus-input";
      inp.type = "text";
      inp.value = preserveValue ? options.focusValue || "" : "";
      inp.placeholder =
        options.focusPlaceholder ||
        "e.g., Walking shoes for Alfama hills, Navegante card, light jacket...";
      inp.setAttribute("autocomplete", "off");

      focusBar.appendChild(head);
      focusBar.appendChild(inp);
      shell.appendChild(focusBar);
      nodesInserted += 5;
    }

    const sectionEl = doc.createElement("section");
    sectionEl.className = slot.html
      ? "dpu-slot dpu-slot-patched"
      : "dpu-slot dpu-slot-pending";
    sectionEl.setAttribute("data-slot-id", slot.id);

    if (slot.html) {
      const { fragment } = sanitizeHtmlToFragment(doc, slot.html, {
        engineMode: "polyfill",
      });
      nodesInserted += fragment.querySelectorAll("*").length + 1;
      sectionEl.appendChild(fragment);
    } else {
      const ph = doc.createElement("div");
      ph.className = "dpu-placeholder";
      const phHead = doc.createElement("div");
      phHead.className = "dpu-placeholder-head";
      const titleSpan = doc.createElement("span");
      titleSpan.className = "dpu-placeholder-title";
      titleSpan.textContent = slot.title;
      const metaSpan = doc.createElement("span");
      metaSpan.className = "dpu-placeholder-meta";
      metaSpan.textContent = `Waiting for JS full-DOM replace (${slot.delayMs} ms)…`;
      phHead.appendChild(titleSpan);
      phHead.appendChild(metaSpan);
      ph.appendChild(phHead);

      const bars = doc.createElement("div");
      bars.className = "dpu-skeleton-bars";
      bars.setAttribute("aria-hidden", "true");
      for (const cls of ["dpu-skel-wide", "dpu-skel-med", "dpu-skel-short"]) {
        const line = doc.createElement("span");
        line.className = `dpu-skel-line ${cls}`;
        bars.appendChild(line);
      }
      ph.appendChild(bars);
      sectionEl.appendChild(ph);
      nodesInserted += 8;
    }

    shell.appendChild(sectionEl);
  }

  container.appendChild(shell);
  const ended = typeof performance !== "undefined" ? performance.now() : Date.now();
  const focusLost = hadFocusInside && doc.activeElement !== activeBefore;

  return {
    nodesRemoved,
    nodesInserted,
    durationMs: Number((ended - started).toFixed(3)),
    focusLost,
  };
}
