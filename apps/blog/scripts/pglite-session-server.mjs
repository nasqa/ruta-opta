// PGlite is one Postgres session. pglite-socket serves several connections over it by queueing their messages one by one, so one client's Parse,
// Bind and Execute can land between another's: Bind then finds the other client's unnamed statement and runs it with the wrong parameters ("bind
// message supplies 1 parameters", 'portal "" cannot be run', or a statement that quietly does something else). Here a connection owns the session
// from its first message until the server answers ReadyForQuery as idle, as a Postgres backend serves it: one command cycle, or one transaction,
// at a time and nobody else's message in between. The socket package's handler still frames the wire protocol; only its queue is replaced.
import { createServer } from 'node:net';
import { PGLiteSocketHandler } from '@electric-sql/pglite-socket';

const queryMessage = 0x51;
const syncMessage = 0x53;
const readyForQuery = 0x5a;
const idle = 0x49;

// The messages the server answers with ReadyForQuery: a simple Query, a Sync, and the startup message (no type byte, so its first length byte is 0)
const closesACycle = (message) => message[0] === queryMessage || message[0] === syncMessage || message[0] === 0;

const createSessionQueue = (db) => {
  let owner = null;
  let midCycle = false;
  const waiting = [];

  const hand = () => {
    const next = waiting.shift();
    owner = next?.handlerId ?? null;
    next?.go();
  };
  const acquire = (handlerId) => {
    if (owner === handlerId) return undefined;
    if (owner === null) {
      owner = handlerId;
      return undefined;
    }
    return new Promise((go, fail) => waiting.push({ handlerId, go, fail }));
  };

  return {
    enqueue: async (handlerId, message, onData) => {
      await acquire(handlerId);
      let size = 0;
      let tail = Buffer.alloc(0);
      try {
        await db.runExclusive(() =>
          db.execProtocolRawStream(message, {
            onRawData: (data) => {
              size += data.length;
              tail = Buffer.concat([tail, data]).subarray(-6);
              onData(data);
            },
          }),
        );
      } catch (error) {
        midCycle = false;
        hand();
        throw error;
      }
      midCycle = !closesACycle(message);
      // The session stays with the connection while its transaction is open ('T') or failed ('E'); any other answer ends the cycle
      if (closesACycle(message) && !(tail[0] === readyForQuery && tail.length === 6 && tail[5] !== idle)) hand();
      return size;
    },
    clearQueueForHandler: (handlerId) => {
      for (let index = waiting.length - 1; index >= 0; index--)
        if (waiting[index].handlerId === handlerId) waiting.splice(index, 1)[0].fail(new Error('Handler disconnected'));
    },
    // A connection that leaves with a command or a transaction open must not leave it to the next one
    clearTransactionIfNeeded: async (handlerId) => {
      if (owner !== handlerId) return;
      if (midCycle || db.isInTransaction()) await db.exec('ROLLBACK');
      midCycle = false;
      hand();
    },
    getQueueLength: () => waiting.length,
  };
};

export const startSessionServer = async ({ db, port, host = '127.0.0.1' }) => {
  await db.waitReady;
  const queryQueue = createSessionQueue(db);
  const handlers = new Set();
  const server = createServer((socket) => {
    const handler = new PGLiteSocketHandler({ queryQueue, closeOnDetach: true });
    handlers.add(handler);
    for (const event of ['close', 'error']) handler.addEventListener(event, () => handlers.delete(handler));
    handler.attach(socket).catch(() => socket.destroy());
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, resolve);
  });

  return {
    port: server.address().port,
    stop: async () => {
      await Promise.all([...handlers].map((handler) => handler.detach(true)));
      await new Promise((resolve) => server.close(resolve));
    },
  };
};
