export declare const ALLOWED_ELEMENTS: Set<string>;
export declare const ALWAYS_DROP_WITH_CHILDREN: Set<string>;

export interface UrlValidationResult {
  safe: boolean;
  reason: string;
}

export interface DpuCapabilities {
  nativeSetHtml: boolean;
  nativeDpu: boolean;
  readableStream: boolean;
  domParser: boolean;
  layoutShiftApi: boolean;
  loafApi: boolean;
}

export interface VectorScanResult {
  hasVectors: boolean;
  strippedElements: string[];
  strippedAttributes: string[];
  strippedProtocols: string[];
}

export interface SanitizeTelemetry {
  engine: string;
  strippedElements: string[];
  strippedAttributes: string[];
  strippedProtocols: string[];
  keptElements?: number;
  totalStripped: number;
}

export interface DpuMarker {
  id: string;
  startIndex: number;
  endIndex: number;
  placeholderHtml: string;
}

export interface SkeletonStreamEvent {
  type: "skeleton";
  html: string;
  markers: DpuMarker[];
  byteLength: number;
}

export interface PatchStreamEvent {
  type: "patch";
  targetId: string;
  patchMode: "replace" | "append" | "prepend";
  seq: number;
  orderIndex: number;
  delayMs: number;
  serverEmittedMs: number;
  isXssProbe: boolean;
  rawHtml: string;
  byteLength: number;
}

export type DpuStreamEvent = SkeletonStreamEvent | PatchStreamEvent;

export interface DpuStreamParser {
  push(chunkText: string): DpuStreamEvent[];
  flush(): {
    events: DpuStreamEvent[];
    stats: {
      totalBytes: number;
      skeletonBytes: number;
      patchCount: number;
      maxBufferBytes: number;
      outOfOrderInversions: number;
    };
  };
}

export interface DpuCommentRange {
  id: string;
  startNode: Comment;
  endNode: Comment;
  parent: Node;
}

export interface ApplyPatchResult {
  ok: boolean;
  targetId: string;
  engineUsed: string;
  nodesRemoved: number;
  nodesInserted: number;
  durationMs: number;
  telemetry: SanitizeTelemetry;
}

export interface StreamMetricsSummary {
  ttfbMs: number;
  firstSectionMs: number;
  completeMs: number;
  streamingAdvantageMs: number;
  outOfOrderInversions: number;
  arrivalOrder: string[];
  canonicalOrder: string[];
  orderPreserved: boolean;
}

export declare function validateHref(rawHref: string): UrlValidationResult;
export declare function validateImgSrc(rawSrc: string): UrlValidationResult;
export declare function detectDpuCapabilities(win?: unknown): DpuCapabilities;
export declare function inspectRawHtmlVectors(rawHtml: string): VectorScanResult;
export declare function sanitizeHtmlStringForTests(rawHtml: string): {
  sanitizedHtml: string;
  telemetry: SanitizeTelemetry;
};
export declare function sanitizeHtmlToFragment(
  targetDoc: Document,
  rawHtml: string,
  options?: { engineMode?: "auto" | "native" | "polyfill" }
): {
  fragment: DocumentFragment;
  telemetry: SanitizeTelemetry;
};
export declare function parseDpuMarkers(html: string): DpuMarker[];
export declare function createDpuStreamParser(): DpuStreamParser;
export declare function countOrderInversions(arrivalOrderIndices: readonly number[]): number;
export declare function computeStreamMetrics(summary: {
  skeletonAtMs: number;
  patches: ReadonlyArray<{
    targetId: string;
    orderIndex: number;
    receivedAtMs: number;
    delayMs: number;
    byteLength: number;
  }>;
  domOrderIds?: readonly string[];
}): StreamMetricsSummary;
export declare function findDpuCommentRanges(root: ParentNode): Map<string, DpuCommentRange>;
export declare function applyDpuPatch(
  root: Element,
  patch: {
    targetId: string;
    patchMode: "replace" | "append" | "prepend";
    rawHtml: string;
  },
  options?: { engineMode?: "auto" | "native" | "polyfill" }
): ApplyPatchResult;
export declare function renderEagerBaselineFullSubtree(
  container: Element,
  slots: Array<{ id: string; title: string; delayMs: number; html: string | null }>,
  options: {
    reserveHeights: boolean;
    focusValue?: string;
    preserveInputValue?: boolean;
    inputId?: string;
    focusLabel?: string;
    focusPlaceholder?: string;
    statusText?: string;
    statusDanger?: boolean;
    clobberCount?: number;
  }
): {
  nodesRemoved: number;
  nodesInserted: number;
  durationMs: number;
  focusLost: boolean;
};
