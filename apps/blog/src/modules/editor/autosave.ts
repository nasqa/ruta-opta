import type { Conflict, EditorError, SaveResult } from './dto';

export type SaveState = 'saved' | 'saving' | 'unsaved' | 'failed' | 'conflict' | 'signedOut' | 'trashed';
export type Report = { state?: SaveState; error?: EditorError | null; conflict?: Conflict | null; droppedImages?: number };
type Save<Draft> = (draft: Draft, version: string | null, options: { overOther: boolean }) => Promise<SaveResult>;

// Debounced saves, one at a time. Typing marks the draft unsaved and starts a timer; when it fires, the newest draft goes to the server with the
// version the last save returned, and what was typed meanwhile goes in the next round. A refused save keeps the draft dirty and tries again after
// a pause, except when trying again cannot help: someone else changed the post, the session ended, or the person lost access. Then it stops, still holding
// the newest text, and resume() goes on from there. Plain closures, no React: the hook only turns reports into state.
const stopping: Partial<Record<EditorError, SaveState>> = { conflict: 'conflict', signIn: 'signedOut', trashed: 'trashed', forbidden: 'failed', notFound: 'failed' };

export const createAutosave = <Draft>({
  save,
  initialVersion,
  delay,
  retryDelay,
  report,
  onFirstSave,
  onSaved,
}: {
  save: Save<Draft>;
  // Null for a post that does not exist yet
  initialVersion: string | null;
  delay: number;
  retryDelay: number;
  report: (change: Report) => void;
  onFirstSave?: () => void;
  onSaved?: (draft: Draft) => void;
}) => {
  let version = initialVersion;
  let latest: Draft | null = null;
  let dirty = false;
  let stopped = false;
  let overOther = false;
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
      const result = await save(draft, version, { overOther }).catch((): SaveResult => ({ status: 'error', error: 'unavailable' }));
      if (result.status === 'ok') {
        const first = version === null;
        version = result.version;
        overOther = false;
        report({ error: null, conflict: null, ...(result.droppedImages > 0 ? { droppedImages: result.droppedImages } : {}), ...(dirty ? {} : { state: 'saved' as const }) });
        onSaved?.(draft);
        if (first) onFirstSave?.();
        continue;
      }
      dirty = true;
      const stop = stopping[result.error];
      report({ state: stop ?? 'failed', error: result.error, ...(result.conflict ? { conflict: result.conflict } : {}) });
      if (stop) stopped = true;
      else timer = setTimeout(() => void run(), retryDelay);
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
      latest = draft;
      dirty = true;
      if (stopped) return;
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
    // After a stop: the person signed in again, or chose their own text over the one that is saved (then with that one's version, and the server keeps it)
    resume: async (over?: string) => {
      stopped = false;
      if (over) [version, overOther] = [over, true];
      await run();

      return !dirty && !stopped;
    },
    // The person chose the text that is saved over their own (which the server has in the history)
    discard: () => {
      dirty = false;
      clear();
    },
    // A step that changes the post (submit, publish) returns the version it produced: later saves start from it
    adopt: (next: string) => {
      version = next;
    },
    version: () => version,
    isDirty: () => dirty,
    leave: () => {
      if (dirty && !stopped) void run();
    },
    dispose: clear,
  };
};
