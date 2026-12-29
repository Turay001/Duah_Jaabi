const SERVER_FUNCTION = Symbol.for("TSS_SERVER_FUNCTION");
type Win = typeof window & {
  __TSS_START_OPTIONS__?: { serverFns?: { fetch?: typeof fetch } };
};

// Protocol constants re-exported for the server build, which imports them from
// the aliased module path (mirrors @tanstack/start-client-core's constants).
export const FRAME_HEADER_SIZE = 9;
export const FRAME_TYPE_JSON = 0;
export const FRAME_TYPE_CHUNK = 1;
export const FRAME_TYPE_END = 2;
export const FRAME_TYPE_ERROR = 3;
export const MAX_FRAME_PAYLOAD_SIZE = 16777216;
export const MAX_FRAMED_STREAMS = 1024;
export const MAX_UNREAD_RAW_STREAM_BYTES = 134217728;

function hasOwnProperties(obj: object) {
  for (const _ in obj) if (Object.prototype.hasOwnProperty.call(obj, _)) return true;
  return false;
}

async function deserializeSerialized(payload: unknown) {
  const { fromCrossJSON } = await import("seroval");
  return fromCrossJSON(payload as never, { refs: new Map(), plugins: [] } as never);
}

async function getResult(response: Response) {
  if (response.headers.get("x-tss-raw") === "true") return response;
  const contentType = response.headers.get("content-type") ?? "";
  const serialized = !!response.headers.get("x-tss-serialized");
  if (serialized && contentType.includes("application/json")) {
    const result = await deserializeSerialized(await response.json());
    if (result instanceof Error) throw result;
    if (result && typeof result === "object") {
      const maybe = result as Record<string, unknown>;
      if ("href" in maybe && "statusCode" in maybe && "headers" in maybe) throw result;
      if ("isNotFound" in maybe && maybe["isNotFound"] === true) throw result;
    }
    return result;
  }
  if (contentType.includes("application/json")) {
    const json = await response.json();
    if (json && typeof json === "object") {
      const maybe = json as Record<string, unknown>;
      if ("href" in maybe && "statusCode" in maybe && "headers" in maybe) throw json;
      if ("isNotFound" in maybe && maybe["isNotFound"] === true) throw json;
    }
    if (!response.ok) throw json;
    return json;
  }
  if (!response.ok) throw new Error(await response.text());
  return response;
}

async function serializePayload(first: { data?: unknown; context?: Record<string, unknown> }) {
  let payload: Record<string, unknown> | undefined;
  if (first.data !== undefined) payload = { data: first.data };
  if (first.context && hasOwnProperties(first.context)) (payload ??= {}).context = first.context;
  if (!payload) return undefined;
  const { toJSONAsync } = await import("seroval");
  return JSON.stringify(await toJSONAsync(payload as never));
}

/**
 * Lightweight client RPC. Keeps seroval out of the initial bundle by loading it
 * only when a server function response is actually deserialized.
 */
export function createClientRpc(functionId: string) {
  const url = `${process.env["TSS_SERVER_FN_BASE"] ?? "/_serverFn/"}${functionId}`;
  const serverFnMeta = { id: functionId };
  const clientFn = async (...args: unknown[]) => {
    const startFetch = (window as Win).__TSS_START_OPTIONS__?.serverFns?.fetch ?? fetch;
    const first = (args[0] ?? {}) as {
      method?: string;
      data?: unknown;
      context?: Record<string, unknown>;
      headers?: HeadersInit;
      signal?: AbortSignal;
    };
    const headers = new Headers(first.headers);
    headers.set("x-tsr-serverFn", "true");
    let requestUrl = url;
    const init: RequestInit & { signal?: AbortSignal } = {
      method: first.method ?? "GET",
      headers,
    };
    if (first.signal) init.signal = first.signal;
    if (init.method === "GET") {
      const serializedPayload = await serializePayload(first);
      if (serializedPayload !== undefined) {
        const encoded = encodeURIComponent(serializedPayload);
        requestUrl += `${requestUrl.includes("?") ? "&" : "?"}payload=${encoded}`;
      }
    } else {
      headers.set("accept", "application/json");
      const body = await serializePayload(first);
      if (typeof body === "string") {
        headers.set("content-type", "application/json");
        init.body = body;
      }
    }
    const response = await startFetch(requestUrl, init);
    return getResult(response);
  };
  return Object.assign(clientFn, {
    url,
    serverFnMeta,
    [SERVER_FUNCTION]: true,
  });
}
