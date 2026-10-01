import { readFile } from "node:fs/promises";
import { parseArgs } from "node:util";

import { connect, disconnect } from "../src/lib/db.js";
import { logger } from "../src/lib/logger.js";
import { importRegister } from "../src/services/register-import.service.js";
import type { RegisterReport } from "../src/types/register-import.types.js";

function out(line: string): void {
  process.stdout.write(`${line}\n`);
}

function printReport(report: RegisterReport): void {
  out(report.dryRun ? "Dry run: nothing was written." : "Register imported.");
  out(`Header row: ${report.headerRow}`);
  out(`Date columns: ${report.dateColumns.join(", ")}`);
  out(`Created: ${report.created.length}`);
  out(`Already there: ${report.existing.length}`);
  out(`Moves created: ${report.movesCreated}`);
  for (const c of report.conflicts)
    out(
      `Conflict  Row ${c.row}  ${c.sku}: sheet says "${c.name}", app has "${c.existingName}"`,
    );
  for (const e of report.rowErrors) out(`Error  Row ${e.row}: ${e.message}`);
  for (const m of report.mismatches)
    out(
      `Row ${m.row}  ${m.sku}  ${m.name}: opening ${m.opening} + moves ${m.moves} = ${m.opening + m.moves}, final says ${m.final}`,
    );
  for (const w of report.warnings) out(`Warning  ${w}`);
}

function hasProblems(report: RegisterReport): boolean {
  return (
    report.rowErrors.length > 0 ||
    report.conflicts.length > 0 ||
    report.mismatches.length > 0
  );
}

async function main(): Promise<number> {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { "dry-run": { type: "boolean", default: false } },
  });
  const path = positionals[0];
  if (!path)
    throw new Error("Usage: import:register -- <file.xlsx> [--dry-run]");
  const buf = await readFile(path);
  await connect();
  try {
    const report = await importRegister(buf, { dryRun: values["dry-run"] });
    printReport(report);
    return hasProblems(report) ? 2 : 0;
  } finally {
    await disconnect();
  }
}

main()
  .then((code) => process.exit(code))
  .catch((err: unknown) => {
    logger.error({ err }, "Register import failed");
    process.exit(1);
  });
