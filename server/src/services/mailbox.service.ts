import { simpleParser } from "mailparser";

import { logger } from "../lib/logger.js";
import { mailboxConfigured, openMailbox, type MailboxClient } from "../lib/mailbox/imap.js";
import { candidatesFrom, type Mail } from "../lib/mailbox/parse.js";
import { sniffInvoiceFile } from "../lib/sniff.js";
import { Supplier } from "../models/Supplier.js";
import { listSupplierNames } from "../repositories/invoice.repository.js";
import { claimLease, findSettingValue, saveSettingValue } from "../repositories/setting.repository.js";
import { AppError } from "../util/app-error.js";
import { readInBackground } from "./invoice-read.service.js";
import { uploadInvoice } from "./invoice.service.js";

const BATCH = 25;
const MAX_FILE = 10 * 1024 * 1024;

export interface PollResult {
  mails: number;
  added: number;
  duplicates: number;
  unreadable: number;
}

async function knownSuppliers(): Promise<string[]> {
  const [vendors, seen] = await Promise.all([Supplier.find({}, { name: 1 }).lean<{ name: string }[]>(), listSupplierNames()]);
  return [...new Set([...vendors.map((v) => v.name), ...seen])];
}

async function toMail(source: Buffer): Promise<Mail> {
  const parsed = await simpleParser(source);
  const from = parsed.from?.value[0];
  return {
    fromName: from?.name ?? "",
    fromAddress: from?.address ?? "",
    subject: parsed.subject ?? "",
    files: parsed.attachments.map((a) => ({ filename: a.filename ?? "attachment", contentType: a.contentType, content: a.content })),
  };
}

/** Turns one mail into staged invoices. Never throws on a bad mail: it is counted and left for a person. */
export async function ingestMail(source: Buffer, known: string[]): Promise<Omit<PollResult, "mails">> {
  const out = { added: 0, duplicates: 0, unreadable: 0 };
  const { candidates, skipped } = candidatesFrom(await toMail(source), known);
  out.unreadable += skipped.length;
  for (const c of candidates) {
    const type = sniffInvoiceFile(c.file.content);
    if (!type || c.file.content.length > MAX_FILE) {
      out.unreadable += 1;
      continue;
    }
    try {
      const made = await uploadInvoice({ supplier: c.supplier, invoiceNo: c.invoiceNo, type: c.kind, file: { buffer: c.file.content, type, name: c.file.filename }, source: "mailbox" });
      readInBackground(made.id);
      out.added += 1;
    } catch (err) {
      if (err instanceof AppError && err.code === "INVOICE_DUPLICATE") out.duplicates += 1;
      else throw err;
    }
  }
  return out;
}

async function recordStatus(connected: boolean, error?: string): Promise<void> {
  await saveSettingValue("mailbox", { connected, last_checked_at: new Date(), last_error: error ?? null });
}

export async function pollMailbox(client: MailboxClient): Promise<PollResult> {
  const result: PollResult = { mails: 0, added: 0, duplicates: 0, unreadable: 0 };
  const known = await knownSuppliers();
  const mails = await client.fetchUnseen(BATCH);
  const done: number[] = [];
  for (const m of mails) {
    const r = await ingestMail(m.source, known);
    result.mails += 1;
    result.added += r.added;
    result.duplicates += r.duplicates;
    result.unreadable += r.unreadable;
    done.push(m.uid);
  }
  await client.markSeen(done);
  return result;
}

const NOT_SET_UP = new AppError("MAILBOX_NOT_CONFIGURED", 409, "The mailbox isn't set up on the server yet. Ask whoever looks after the server to add its details.");

/** Opens the mailbox, reads what is new, and records whether it worked. Used by the timer and "Check now". */
export async function checkMailbox(open: () => Promise<MailboxClient> = openMailbox, configured = mailboxConfigured()): Promise<PollResult> {
  if (!configured) throw NOT_SET_UP;
  let client: MailboxClient | undefined;
  try {
    client = await open();
    const result = await pollMailbox(client);
    await recordStatus(true);
    if (result.added > 0) logger.info({ event: "mailbox.polled", ...result }, "mailbox.polled");
    return result;
  } catch (err) {
    await recordStatus(false, err instanceof Error ? err.message : "Could not reach the mailbox.");
    logger.warn({ err }, "mailbox.failed");
    throw new AppError("MAILBOX_UNREACHABLE", 502, "Couldn't reach the mailbox. Check the address and password the server was given, then try again.");
  } finally {
    await client?.close().catch(() => undefined);
  }
}

export const pollMessage = (r: PollResult): string => {
  if (r.added === 0 && r.mails === 0) return "Nothing new in the mailbox.";
  const parts = [`${r.added} new ${r.added === 1 ? "invoice" : "invoices"}`];
  if (r.duplicates > 0) parts.push(`${r.duplicates} already here`);
  if (r.unreadable > 0) parts.push(`${r.unreadable} attachment${r.unreadable === 1 ? "" : "s"} skipped`);
  return `${parts.join(", ")}.`;
};

export async function mailboxError(): Promise<string | null> {
  const v = (await findSettingValue("mailbox")) as { last_error?: string | null } | undefined;
  return v?.last_error ?? null;
}

export interface MailboxJob {
  stop: () => void;
}

// Every process runs the timer; a lease in the settings collection lets one of them do each round.
export async function pollIfLeader(minutes: number, check: () => Promise<unknown> = checkMailbox): Promise<boolean> {
  const ttl = Math.max(30_000, minutes * 60_000 - 5_000);
  if (!(await claimLease("mailbox-lease", ttl))) return false;
  await check();
  return true;
}

export function startMailboxJob(minutes: number): MailboxJob | null {
  if (!mailboxConfigured()) return null;
  const run = (): void => void pollIfLeader(minutes).catch(() => undefined);
  const timer = setInterval(run, minutes * 60_000);
  timer.unref();
  run();
  return { stop: () => clearInterval(timer) };
}
