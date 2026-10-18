import { useSearchParams } from "react-router-dom";
import { DEPARTMENTS } from "../lib/departments";
import { DEFAULT_PARAMS, FILTERS, SORTS, type PartsParams } from "../lib/parts";

export type ChangeParams = (changes: Record<string, string | null>) => void;

const asFilter = (v: string | null): PartsParams["filter"] => FILTERS.find((f) => f === v) ?? DEFAULT_PARAMS.filter;
const asSort = (v: string | null): PartsParams["sort"] => SORTS.find((s) => s === v) ?? DEFAULT_PARAMS.sort;

/** Search, filter, category, sort and page live in the URL, so a refresh or a shared link shows the same list. */
export function usePartsParams(): [PartsParams, ChangeParams] {
  const [search, setSearch] = useSearchParams();
  const params: PartsParams = {
    q: search.get("q") ?? "",
    filter: asFilter(search.get("filter")),
    category: search.get("category") ?? "",
    department: DEPARTMENTS.find((d) => d === search.get("department")) ?? "",
    vendor: search.get("vendor") ?? "",
    sort: asSort(search.get("sort")),
    dir: search.get("dir") === "desc" ? "desc" : "asc",
    page: Math.max(1, Number(search.get("page")) || 1),
  };
  // Anything but a page change goes back to page 1. Empty values leave the URL tidy.
  const change: ChangeParams = (changes) =>
    setSearch(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (!("page" in changes)) next.delete("page");
        for (const [key, value] of Object.entries(changes)) {
          if (value === null || value === "") next.delete(key);
          else next.set(key, value);
        }
        return next;
      },
      { replace: true },
    );
  return [params, change];
}
