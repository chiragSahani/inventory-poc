import { Types } from "mongoose";
import request from "supertest";
import { describe, expect, it } from "vitest";

import { app } from "../app.js";
import { bearer } from "../test/route-helpers.js";
import { Counter } from "../models/Counter.js";
import { Part } from "../models/Part.js";
import { StockMove } from "../models/StockMove.js";
import { buildXlsx } from "../test/sheet-fixtures.js";
import { commitImport } from "./part-import.service.js";
import { importRegister } from "./register-import.service.js";

const ROUNDS = 5;
const MAPPING = { headerRow: 1, fields: { name: 0, partNo: 1, qty: 2 } };
const userId = new Types.ObjectId().toHexString();

async function reset(): Promise<void> {
  await Promise.all([
    Part.deleteMany({}),
    StockMove.deleteMany({}),
    Counter.deleteMany({}),
  ]);
}

function newPartsFile(n: number): Buffer {
  const rows: unknown[][] = [["Name", "Part No", "Qty"]];
  for (let i = 1; i <= n; i++) rows.push([`Item ${i}`, `PN-${i}`, i]);
  return buildXlsx(rows);
}

const input = (buffer: Buffer) => ({
  buffer,
  kind: "xlsx" as const,
  mapping: MAPPING,
  userId,
});

describe("race: two concurrent commits of the same file", () => {
  it("should create each part once with contiguous codes", async () => {
    for (let round = 0; round < ROUNDS; round++) {
      await reset();
      const file = newPartsFile(6);
      const settled = await Promise.allSettled([
        commitImport(input(file)),
        commitImport(input(file)),
      ]);
      const parts = await Part.find().sort({ _id: 1 }).lean();
      const names = parts.map((p) => `${p.name}|${p.part_no}`);
      expect(new Set(names).size, `round ${round}`).toBe(names.length);
      expect(
        parts.map((p) => p._id),
        `round ${round}`,
      ).toEqual([
        "SP-0001",
        "SP-0002",
        "SP-0003",
        "SP-0004",
        "SP-0005",
        "SP-0006",
      ]);
      const moves = await StockMove.countDocuments();
      expect(moves, `round ${round}`).toBe(6);
      const ok = settled.filter((s) => s.status === "fulfilled");
      for (const s of settled) {
        if (s.status === "rejected") {
          const code = (s.reason as { code?: string }).code;
          expect(code, `round ${round} ${String(s.reason)}`).toBe(
            "IMPORT_CONFLICT",
          );
        }
      }
      expect(ok.length).toBeGreaterThanOrEqual(1);
      if (ok.length === 2) {
        const counts = ok.map(
          (s) =>
            (
              s as PromiseFulfilledResult<
                Awaited<ReturnType<typeof commitImport>>
              >
            ).value.counts,
        );
        const adders = counts.filter((c) => c.add === 6);
        expect(adders.length, `round ${round}`).toBe(1);
        expect(counts.find((c) => c.add === 0)?.update).toBe(6);
      }
    }
  });
});

describe("race: commit versus manual create with a colliding code", () => {
  it("should end with 409 and nothing written, or no clash", async () => {
    const token = await bearer("admin");
    for (let round = 0; round < ROUNDS; round++) {
      await reset();
      const file = newPartsFile(5);
      const [commit, manual] = await Promise.allSettled([
        commitImport(input(file)),
        request(app)
          .post("/api/parts")
          .set("Authorization", token)
          .send({ sku: "SP-0003", name: "Manual part" }),
      ]);
      const parts = await Part.find().lean();
      const ids = parts.map((p) => p._id);
      expect(new Set(ids).size).toBe(ids.length);
      const manualOk =
        manual.status === "fulfilled" && manual.value.status === 201;
      if (commit.status === "rejected") {
        const code = (commit.reason as { code?: string }).code;
        expect(code, `round ${round}`).toBe("IMPORT_CONFLICT");
        expect(parts.length, `round ${round}`).toBe(manualOk ? 1 : 0);
        expect(await StockMove.countDocuments()).toBe(0);
      } else {
        expect(parts.length, `round ${round}`).toBe(manualOk ? 6 : 5);
        expect(await StockMove.countDocuments()).toBe(5);
        const mine = parts.filter((p) => p.name !== "Manual part");
        expect(mine.length).toBe(5);
      }
      if (manual.status === "fulfilled" && manual.value.status !== 201)
        expect([409, 400], `round ${round}`).toContain(manual.value.status);
    }
  });
});

function registerFile(rows: number): Buffer {
  const header = [
    "Sr.No",
    "Parts Name",
    "Parts Number",
    "Quantity",
    "16.06.26",
    "Final",
  ];
  const aoa: unknown[][] = [header];
  for (let i = 1; i <= rows; i++) aoa.push([i, `Reg ${i}`, `R${i}`, 10, -3, 7]);
  return buildXlsx(aoa);
}

describe("race: two concurrent register imports", () => {
  it("should create each part once", async () => {
    for (let round = 0; round < ROUNDS; round++) {
      await reset();
      const file = registerFile(8);
      const settled = await Promise.allSettled([
        importRegister(file, { dryRun: false }),
        importRegister(file, { dryRun: false }),
      ]);
      const rejected = settled.filter((s) => s.status === "rejected");
      expect(
        rejected.map((r) => String((r as PromiseRejectedResult).reason)),
        `round ${round}`,
      ).toEqual([]);
      expect(await Part.countDocuments(), `round ${round}`).toBe(8);
      expect(await StockMove.countDocuments(), `round ${round}`).toBe(16);
    }
  });
});

describe("register after bulk import", () => {
  it("should keep the part_seq counter untouched and a later bulk import skip register codes", async () => {
    await importRegister(registerFile(5), { dryRun: false });
    expect(await Counter.findById("part_seq")).toBeNull();
    const result = await commitImport(input(newPartsFile(2)));
    expect(result.rows.map((r) => r.sku)).toEqual(["SP-0006", "SP-0007"]);
  });
});
