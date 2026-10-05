const startsWith = (buf: Buffer, bytes: number[], at = 0): boolean =>
  bytes.every((b, i) => buf[at + i] === b);

// The type comes from the file's first bytes, never from its name or the browser's claim.
export function sniffInvoiceFile(buf: Buffer): string | null {
  if (startsWith(buf, [0x25, 0x50, 0x44, 0x46])) return "application/pdf";
  if (startsWith(buf, [0x89, 0x50, 0x4e, 0x47])) return "image/png";
  if (startsWith(buf, [0xff, 0xd8, 0xff])) return "image/jpeg";
  if (startsWith(buf, [0x52, 0x49, 0x46, 0x46]) && startsWith(buf, [0x57, 0x45, 0x42, 0x50], 8))
    return "image/webp";
  return null;
}

