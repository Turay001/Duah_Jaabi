import { lazy, type ComponentType, type ReactNode } from "react";
import type { QueryClient } from "@tanstack/react-query";

type Props = { client?: QueryClient; children: ReactNode };

let resolved: ComponentType<Props> | undefined;
let pending: Promise<void> | undefined;

/** Resolve the provider before SSR/hydration so both trees render identically. */
export function preloadQueryProvider(): Promise<void> {
  pending ??= import("@/components/query-provider").then((mod) => {
    resolved = mod.QueryProvider as ComponentType<Props>;
  });
  return pending;
}

export const LazyQueryProvider = lazy<ComponentType<Props>>(() =>
  resolved
    ? Promise.resolve({ default: resolved })
    : preloadQueryProvider().then(() => ({ default: resolved! })),
);
