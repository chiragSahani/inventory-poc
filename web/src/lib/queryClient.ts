import { QueryClient } from "@tanstack/react-query";

// Data stays fresh for 30s, so moving between pages does not refetch what was just fetched. Mutations
// invalidate by key, and live lists set their own staleTime.
export const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 30_000 } } });
