const full = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });
const plain = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 1 });

const trim = (n: number): string => String(Number(n.toFixed(1)));

// ₹1,24,800 in tooltips and tables.
export const formatInr = (n: number): string => full.format(n);

// 1.2L, 3.4Cr, 12k on axes and small cards. Under a thousand the number is shown as it is.
export function formatCompactInr(n: number): string {
  const abs = Math.abs(n);
  const sign = n < 0 ? "-" : "";
  if (abs >= 1e7) return `${sign}₹${trim(abs / 1e7)}Cr`;
  if (abs >= 1e5) return `${sign}₹${trim(abs / 1e5)}L`;
  if (abs >= 1e3) return `${sign}₹${trim(abs / 1e3)}k`;
  return `${sign}₹${trim(abs)}`;
}

// 1,24,800 for counts.
export const formatCount = (n: number): string => plain.format(n);

export const formatPercent = (n: number): string => `${trim(n)}%`;
