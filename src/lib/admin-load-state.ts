export type AdminLoadState = "loading" | "ready" | "stale" | "error" | "unavailable";

export function adminLoadState(hasData: boolean, hasError: boolean, loading: boolean): AdminLoadState {
  if (hasData) return hasError ? "stale" : "ready";
  if (hasError) return "error";
  return loading ? "loading" : "unavailable";
}

export function financeDataMatchesDate(selectedDate: string, dataDate: string | undefined): boolean {
  return Boolean(dataDate && dataDate === selectedDate);
}
