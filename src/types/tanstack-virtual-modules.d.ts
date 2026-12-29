declare module "#tanstack-start-entry" {
  export const startInstance:
    | {
        getOptions: () => Promise<{
          serializationAdapters?: unknown[];
          defaultSsr?: boolean;
          [key: string]: unknown;
        }>;
      }
    | undefined;
}

declare module "#tanstack-router-entry" {
  import type { Router } from "@tanstack/react-router";
  export function getRouter(): Promise<Router> | Router;
}
