import type { EditorError, SaveResult } from './dto';
import type { Missing } from './readiness';

export type SaveState = 'saved' | 'saving' | 'unsaved' | 'failed' | 'conflict';
export type Report = { state?: SaveState; error?: EditorError | null; missing?: Missing[] };
type Save<Draft> = (draft: Draft, version: string) => Promise<SaveResult>;

// Debounced saves, one at a time. Typing marks the draft unsaved and starts a timer; when it fires, the newest draft goes to the server with the
// version the last save returned, and what was typed meanwhile goes in the next round. A refused save keeps the draft dirty and tries again after
// a pause, except when the post cannot be saved at all (someone else changed it, the session ended, the person lost access): that stops, because
// every later save would overwrite or fail the same way. Plain closures, no React: the hook only turns reports into state.
const stopping: EditorError[] = ['conflict', 'signIn', 'forbidden', 'notFound'];

export const createAutosave = <Draft>({
  save,
  initialVersion,
  delay,
  retryDelay,
  report,
}: {
  save: Save<Draft>;
  initialVersion: string;
  delay: number;
  retryDelay: number;
  report: (change: Report) => void;
}) => {
  let version = initialVersion;
  let latest: Draft | null = null;
  let dirty = false;
  let stopped = false;
  let running: Promise<void> | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;

  function clear() {
    if (timer) clearTimeout(timer);
    timer = null;
  }

  async function drain() {
    while (dirty && latest !== null && !stopped) {
      const draft = latest;
      dirty = false;
      report({ state: 'saving' });
      const result = await save(draft, version).catch((): SaveResult => ({ status: 'error', error: 'unavailable' }));
      if (result.status === 'ok') {
        version = result.version;
        report({ error: null, missing: result.missing, ...(dirty ? {} : { state: 'saved' as const }) });
        continue;
      }
      if (stopping.includes(result.error)) {
        stopped = true;
        report({ state: 'conflict', error: result.error });
        return;
      }
      dirty = true;
      report({ state: 'failed', error: result.error });
      timer = setTimeout(() => void run(), retryDelay);
      return;
    }
  }

  function run() {
    clear();
    running ??= drain().finally(() => {
      running = null;
    });

    return running;
  }

  return {
    schedule: (draft: Draft) => {
      if (stopped) return;
      latest = draft;
      dirty = true;
      report({ state: 'unsaved' });
      clear();
      timer = setTimeout(() => void run(), delay);
    },
    // Saves now; true when everything typed has reached the server
    flush: async () => {
      if (dirty) await run();
      else if (running) await running;

      return !dirty && !stopped;
    },
    // A step that changes the post (submit, publish) returns the version it produced: later saves start from it
    adopt: (next: string) => {
      version = next;
    },
    version: () => version,
    isDirty: () => dirty,
    leave: () => {
      if (dirty) void run();
    },
    dispose: clear,
  };
};
