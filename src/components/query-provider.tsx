import {
  QueryClient,
  QueryClientProvider,
  type QueryClient as Client,
} from "@tanstack/react-query";
import { useState, type ReactNode } from "react";

/** Loaded only on routes that use react-query, keeping public first loads small. */
export function QueryProvider({ client, children }: { client?: Client; children: ReactNode }) {
  const [fallback] = useState(() => client ?? new QueryClient());
  return <QueryClientProvider client={client ?? fallback}>{children}</QueryClientProvider>;
}
