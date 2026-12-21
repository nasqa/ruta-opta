'use client';

import { useEffect, useState } from 'react';
import { autosaveDelayMs } from './constants';
import { type Report, type SaveState, createAutosave } from './autosave';
import type { EditorError, SaveResult } from './dto';
import type { Missing } from './readiness';

const retryAfterMs = 5000;

// `save` is read once, when the hook mounts: pass a function that does not close over props or state (the draft carries the post's id)
export const useAutosave = <Draft,>(save: (draft: Draft, version: string) => Promise<SaveResult>, initialVersion: string) => {
  const [state, setState] = useState<SaveState>('saved');
  const [error, setError] = useState<EditorError | null>(null);
  const [missing, setMissing] = useState<Missing[] | null>(null);
  const [saver] = useState(() =>
    createAutosave<Draft>({
      save,
      initialVersion,
      delay: autosaveDelayMs,
      retryDelay: retryAfterMs,
      report: (change: Report) => {
        if (change.state) setState(change.state);
        if (change.error !== undefined) setError(change.error);
        if (change.missing) setMissing(change.missing);
      },
    }),
  );

  // Leaving the tab or the page is the last chance to send what was typed
  useEffect(() => {
    const hide = () => document.visibilityState === 'hidden' && saver.leave();
    const warn = (event: BeforeUnloadEvent) => saver.isDirty() && event.preventDefault();
    document.addEventListener('visibilitychange', hide);
    window.addEventListener('beforeunload', warn);

    return () => {
      document.removeEventListener('visibilitychange', hide);
      window.removeEventListener('beforeunload', warn);
      saver.dispose();
    };
  }, [saver]);

  return { state, error, missing, schedule: saver.schedule, flush: saver.flush, adopt: saver.adopt, version: saver.version };
};
