import { useEffect } from "react";

// Sends a paged list back to its last page when the page asked for is past the end: after deletes, a narrower
// filter, or an old link. Without it the list shows nothing while the total says there are rows.
export function usePageInRange(page: number, pageSize: number, total: number | undefined, go: (page: number) => void): void {
  const last = Math.max(1, Math.ceil((total ?? 0) / pageSize));
  useEffect(() => {
    if (total !== undefined && page > last) go(last);
  }, [page, last, total, go]);
}
