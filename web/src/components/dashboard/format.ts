// "Runs out in ~5 days", in the words a storekeeper uses.
export function coverText(days: number): string {
  if (days < 1) return "less than a day";
  const n = Math.round(days);
  return `~${n} ${n === 1 ? "day" : "days"}`;
}
