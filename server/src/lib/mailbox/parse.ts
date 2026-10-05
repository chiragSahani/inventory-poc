export interface MailFile {
  filename: string;
  contentType: string;
  content: Buffer;
}

export interface Candidate {
  supplier: string;
  invoiceNo: string;
  kind: "tax" | "proforma";
  file: MailFile;
}

export interface Mail {
  fromName: string;
  fromAddress: string;
  subject: string;
  files: MailFile[];
}

const NUMBER_RE = /(?:invoice|inv|bill|proforma|pi)[\s.:#/-]*(?:no\.?|number|#)?[\s.:#-]*([A-Z0-9][A-Z0-9/_-]{2,29})/i;
const WORDS = /^(invoice|inv|bill|proforma|pi|no|number|copy|attached|for|from|tax|re|fwd)$/i;
const COMPANY_SUFFIX = /\b(pvt|private|ltd|limited|llp|inc|corp|co|india|industries)\b\.?/gi;

/** The invoice number, looked for in the subject first and then in the file's name. */
export function findInvoiceNumber(subject: string, filename: string): string | null {
  const stem = filename.replace(/\.[a-z0-9]+$/i, "");
  const subjectHit = NUMBER_RE.exec(subject.replace(/_/g, " "));
  if (subjectHit && !WORDS.test(subjectHit[1]) && /\d/.test(subjectHit[1])) return subjectHit[1].toUpperCase();
  // A file named like a number (INV-1042.pdf, 2026-0412.pdf) is that number.
  if (/^[A-Za-z]{0,5}[-_/]?\d[A-Za-z0-9/_-]*$/.test(stem)) return stem.toUpperCase();
  for (const text of [stem]) {
    const m = NUMBER_RE.exec(text.replace(/_/g, " "));
    if (m && !WORDS.test(m[1]) && /\d/.test(m[1])) return m[1].toUpperCase();
  }
  const bare = filename.replace(/\.[a-z0-9]+$/i, "").match(/\d[A-Z0-9/-]{2,}/i);
  return bare ? bare[0].toUpperCase() : null;
}

export const kindOf = (subject: string, filename: string): "tax" | "proforma" =>
  /proforma|pro-forma|quotation|quote/i.test(`${subject} ${filename}`) ? "proforma" : "tax";

const norm = (s: string): string => s.toLowerCase().replace(COMPANY_SUFFIX, " ").replace(/[^a-z0-9]+/g, " ").trim();

/** The supplier a mail is from: a known vendor whose name matches the sender, else the sender's own name. */
export function supplierOf(mail: Pick<Mail, "fromName" | "fromAddress">, known: string[]): string {
  const sender = norm(mail.fromName);
  const domain = norm((mail.fromAddress.split("@")[1] ?? "").split(".")[0] ?? "");
  const hit = known.find((k) => {
    const n = norm(k);
    return n.length > 1 && (n === sender || (sender && (sender.includes(n) || n.includes(sender))) || (domain.length > 2 && n.replace(/ /g, "").includes(domain)));
  });
  if (hit) return hit;
  return mail.fromName.trim() || mail.fromAddress.split("@")[0] || "Unknown sender";
}

const OK_TYPES = new Set(["application/pdf", "image/png", "image/jpeg", "image/webp"]);

/** One candidate invoice per attachment that is a PDF or a photo and has a number we can read. */
export function candidatesFrom(mail: Mail, known: string[]): { candidates: Candidate[]; skipped: string[] } {
  const candidates: Candidate[] = [];
  const skipped: string[] = [];
  for (const file of mail.files) {
    if (!OK_TYPES.has(file.contentType)) continue;
    const invoiceNo = findInvoiceNumber(mail.subject, file.filename);
    if (!invoiceNo) {
      skipped.push(file.filename);
      continue;
    }
    // One mail often has the same number on several files (the invoice, its logo, a copy): keep the first.
    if (candidates.some((c) => c.invoiceNo === invoiceNo)) continue;
    candidates.push({ supplier: supplierOf(mail, known), invoiceNo, kind: kindOf(mail.subject, file.filename), file });
  }
  return { candidates, skipped };
}
