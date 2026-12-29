import { hydrate } from "@tanstack/router-core/ssr/client";
import { startInstance } from "#tanstack-start-entry";
import { getRouter } from "#tanstack-router-entry";
import { createClientRpc } from "@/lib/client-rpc";

type Win = typeof window & {
  __TSS_START_OPTIONS__?: { serializationAdapters?: unknown[]; defaultSsr?: boolean };
  $_TSR?: { h?: () => void };
};
const SERVER_FUNCTION = Symbol.for("TSS_SERVER_FUNCTION");

async function hydrateClient() {
  const router = await getRouter();
  const win = window as Win;
  let serializationAdapters: unknown[];
  if (startInstance) {
    const startOptions = await startInstance.getOptions();
    startOptions.serializationAdapters = startOptions.serializationAdapters ?? [];
    win.__TSS_START_OPTIONS__ = startOptions;
    serializationAdapters = startOptions.serializationAdapters;
    router.options.defaultSsr = startOptions.defaultSsr;
  } else {
    serializationAdapters = [];
    win.__TSS_START_OPTIONS__ = { serializationAdapters };
  }
  serializationAdapters.push({
    key: "$TSS/serverfn",
    test: (v: unknown) =>
      typeof v === "function" && SERVER_FUNCTION in v && Boolean((v as unknown as Record<symbol, unknown>)[SERVER_FUNCTION]),
    toSerializable: ({ serverFnMeta }: { serverFnMeta: { id: string } }) => ({
      functionId: serverFnMeta.id,
    }),
    fromSerializable: ({ functionId }: { functionId: string }) => createClientRpc(functionId),
  });
  if (router.options.serializationAdapters) {
    serializationAdapters.push(...router.options.serializationAdapters);
  }
  router.update({
    basepath: process.env["TSS_ROUTER_BASEPATH"],
    serializationAdapters,
  });
  if (!router.stores.ids.get().length) await hydrate(router);
  return router;
}

export async function hydrateStart() {
  return hydrateClient().finally(() => (window as Win).$_TSR?.h?.());
}
