import { ImapFlow } from "imapflow";

import { config } from "../env.js";

export interface RawMail {
  uid: number;
  source: Buffer;
}

export interface MailboxClient {
  fetchUnseen: (limit: number) => Promise<RawMail[]>;
  markSeen: (uids: number[]) => Promise<void>;
  close: () => Promise<void>;
}

export const mailboxConfigured = (): boolean =>
  Boolean(config.MAILBOX_HOST && config.MAILBOX_USER && config.MAILBOX_PASSWORD);

/** Connects to the invoice mailbox over IMAP (TLS). Throws if it can't sign in. */
export async function openMailbox(): Promise<MailboxClient> {
  const client = new ImapFlow({
    host: config.MAILBOX_HOST as string,
    port: config.MAILBOX_PORT,
    secure: config.MAILBOX_PORT === 993,
    auth: { user: config.MAILBOX_USER as string, pass: config.MAILBOX_PASSWORD as string },
    logger: false,
  });
  await client.connect();
  const lock = await client.getMailboxLock(config.MAILBOX_FOLDER);
  return {
    async fetchUnseen(limit) {
      const uids = ((await client.search({ seen: false }, { uid: true })) || []).slice(0, limit);
      const out: RawMail[] = [];
      for (const uid of uids) {
        const msg = await client.fetchOne(String(uid), { source: true }, { uid: true });
        if (msg && msg.source) out.push({ uid, source: msg.source });
      }
      return out;
    },
    async markSeen(uids) {
      if (uids.length > 0) await client.messageFlagsAdd(uids, ["\\Seen"], { uid: true });
    },
    async close() {
      lock.release();
      await client.logout().catch(() => undefined);
    },
  };
}
