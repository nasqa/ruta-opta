import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import type { CachePurgePort } from './ports';

// The purge for dev and e2e: nothing leaves the machine. Each call is written as JSON to <dir>/purge/, like the stand-in mailer's outbox, so a
// test in another process (the e2e specs read it) can see that the port was called and with which URLs
export const createStandInCachePurge = (dir: string, now: () => number = Date.now): CachePurgePort => {
  const folder = join(resolve(dir), 'purge');
  let counter = 0;

  return {
    purgeUrls: async (urls) => {
      if (urls.length === 0) return;
      await mkdir(folder, { recursive: true });
      counter += 1;
      // The process id keeps two servers on one folder apart; the time and the counter keep the files in the order they were made
      await writeFile(join(folder, `${String(now()).padStart(15, '0')}-${process.pid}-${String(counter).padStart(6, '0')}.json`), JSON.stringify({ urls }));
    },
  };
};
