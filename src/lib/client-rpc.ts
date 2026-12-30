import type { AnySerializationAdapter } from "@tanstack/router-core/ssr/client";
import type { Plugin, SerovalNode } from "seroval";

const SERVER_FUNCTION = Symbol.for("TSS_SERVER_FUNCTION");
type Win = typeof window & {
  __TSS_START_OPTIONS__?: {
    serverFns?: { fetch?: typeof fetch };
    serializationAdapters?: AnySerializationAdapter[];
  };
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

let pluginsPromise: Promise<Plugin<any, any>[]> | undefined;

// Matches the server's plugin set (start serialization adapters + router default
// plugins, including $TSR/Error) so thrown server errors and custom types revive
// into real Error instances and adapters on both sides of the wire.
function loadPlugins(): Promise<Plugin<any, any>[]> {
  pluginsPromise ??= import("@tanstack/router-core/ssr/client").then((mod) => {
    const adapters =
      (typeof window !== "undefined"
        ? (window as Win).__TSS_START_OPTIONS__?.serializationAdapters
        : undefined) ?? [];
    return [
      ...adapters.map((adapter) => mod.makeSerovalPlugin(adapter)),
      ...mod.defaultSerovalDeserializerPlugins,
    ];
  });
  return pluginsPromise;
}

async function deserializeSerialized(payload: unknown) {
  const [{ fromCrossJSON }, plugins] = await Promise.all([import("seroval"), loadPlugins()]);
  return fromCrossJSON(payload as SerovalNode, { refs: new Map(), plugins });
}

function checkResult(value: unknown, response: Response): void {
  if (value instanceof Error) throw value;
  if (value && typeof value === "object") {
    const maybe = value as Record<string, unknown>;
    if (
      maybe["isSerializedRedirect"] === true ||
      ("href" in maybe && "statusCode" in maybe && "headers" in maybe)
    ) {
      throw value;
    }
    if (maybe["isNotFound"] === true) throw value;
  }
  if (!response.ok) {
    const message =
      value &&
      typeof value === "object" &&
      typeof (value as Record<string, unknown>)["message"] === "string"
        ? String((value as Record<string, unknown>)["message"])
        : typeof value === "string" && value
          ? value
          : `Request failed (${response.status})`;
    throw new Error(message);
  }
}

// Seroval's toJSONAsync produces { t: { t: <tag>, ... }, f: <features>, m: [...] }.
// Plain JSON results share the x-tss-serialized header, so only pay for the
// Seroval chunk when the payload actually needs it.
function isSerovalCrossJSON(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== "object") return false;
  const obj = value as Record<string, unknown>;
  const root = obj["t"];
  return (
    typeof obj["f"] === "number" &&
    Array.isArray(obj["m"]) &&
    !!root &&
    typeof root === "object" &&
    typeof (root as Record<string, unknown>)["t"] === "number"
  );
}

async function getResult(response: Response) {
  if (response.headers.get("x-tss-raw") === "true") return response;
  const contentType = response.headers.get("content-type") ?? "";
  const serialized = !!response.headers.get("x-tss-serialized");
  if (serialized && contentType.includes("application/json")) {
    const payload: unknown = await response.json();
    const result = isSerovalCrossJSON(payload) ? await deserializeSerialized(payload) : payload;
    checkResult(result, response);
    return result;
  }
  if (contentType.includes("application/json")) {
    const json: unknown = await response.json();
    checkResult(json, response);
    return json;
  }
  if (!response.ok) throw new Error(await response.text());
  return response;
}

async function serializePayload(first: { data?: unknown; context?: Record<string, unknown> }) {
  let payload: Record<string, unknown> | undefined;
  if (first.data !== undefined) payload = { data: first.data };
  if (first.context && hasOwnProperties(first.context)) (payload ??= {})["context"] = first.context;
  if (!payload) return undefined;
  const [{ toJSONAsync }, plugins] = await Promise.all([import("seroval"), loadPlugins()]);
  return JSON.stringify(await toJSONAsync(payload, { plugins }));
}

/**
 * Lightweight client RPC. Keeps seroval out of the initial bundle by loading it
 * only when a server function response is actually deserialized.
 */
export function createClientRpc(functionId: string) {
  const url = `${globalThis.process?.env?.["TSS_SERVER_FN_BASE"] || "/_serverFn/"}${functionId}`;
  const serverFnMeta = { id: functionId };
  const clientFn = async (...args: unknown[]) => {
    const win = window as Win;
    const startFetch = win.__TSS_START_OPTIONS__?.serverFns?.fetch ?? fetch;
    const first = (args[0] ?? {}) as {
      method?: string;
      data?: unknown;
      context?: Record<string, unknown>;
      headers?: HeadersInit;
      signal?: AbortSignal;
      fetch?: typeof fetch;
    };
    const headers = new Headers(first.headers);
    headers.set("x-tsr-serverFn", "true");
    let requestUrl = url;
    const method = first.method ?? "GET";
    const init: RequestInit & { signal?: AbortSignal } = {
      method,
      headers,
    };
    if (first.signal) init.signal = first.signal;
    if (method === "GET") {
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
    const response = await (first.fetch ?? startFetch)(requestUrl, init);
    return getResult(response);
  };
  return Object.assign(clientFn, {
    url,
    serverFnMeta,
    [SERVER_FUNCTION]: true,
  });
}
