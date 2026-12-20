import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { newId } from '../db/ids';
import type { MailPort } from './ports';

// Writes each message as JSON to <dir>/outbox/, named by time and id so a reader can take the newest one for an address. e2e polls this
// folder for the sign-in code; nothing leaves the machine
export const createStandInMail = (dir: string): MailPort => ({
  send: async (message) => {
    const outbox = join(resolve(dir), 'outbox');
    await mkdir(outbox, { recursive: true });
    await writeFile(join(outbox, `${Date.now()}-${newId()}.json`), JSON.stringify(message, null, 2));
  },
});
