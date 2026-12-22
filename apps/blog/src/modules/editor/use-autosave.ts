'use client';

import { useEffect, useState } from 'react';
import { type Report, type SaveState, createAutosave } from './autosave';
import { autosaveDelayMs } from './constants';
import type { Conflict, EditorError, SaveResult } from './dto';

const retryAfterMs = 5000;

type Options<Draft> = {
  initialVersion: string | null;
  onFirstSave: () => void;
  onSaved: (draft: Draft) => void;
  // Something else that would be lost by leaving: a photo that is still going up
  alsoBusy: () => boolean;
};

// `save` and the options are read once, when the hook mounts: pass functions that do not close over state (the draft carries the post's id)
export const useAutosave = <Draft,>(save: (draft: Draft, version: string | null, options: { overOther: boolean }) => Promise<SaveResult>, { initialVersion, onFirstSave, onSaved, alsoBusy }: Options<Draft>) => {
  const [state, setState] = useState<SaveState>('saved');
  const [error, setError] = useState<EditorError | null>(null);
  const [conflict, setConflict] = useState<(Conflict & { seenAt: string }) | null>(null);
  const [droppedImages, setDroppedImages] = useState(0);
  const [busy] = useState(() => alsoBusy);
  const [saver] = useState(() =>
    createAutosave<Draft>({
      save,
      initialVersion,
      delay: autosaveDelayMs,
      retryDelay: retryAfterMs,
      onFirstSave,
      onSaved,
      report: (change: Report) => {
        if (change.state) setState(change.state);
        if (change.error !== undefined) setError(change.error);
        if (change.conflict !== undefined) setConflict(change.conflict && { ...change.conflict, seenAt: new Date().toISOString() });
        if (change.droppedImages) setDroppedImages(change.droppedImages);
      },
    }),
  );

  // Leaving the tab or the page is the last chance to send what was typed
  useEffect(() => {
    const hide = () => document.visibilityState === 'hidden' && saver.leave();
    const warn = (event: BeforeUnloadEvent) => (saver.isDirty() || busy()) && event.preventDefault();
    document.addEventListener('visibilitychange', hide);
    window.addEventListener('beforeunload', warn);

    return () => {
      document.removeEventListener('visibilitychange', hide);
      window.removeEventListener('beforeunload', warn);
      saver.dispose();
    };
  }, [saver, busy]);

  return { state, error, conflict, droppedImages, schedule: saver.schedule, flush: saver.flush, resume: saver.resume, discard: saver.discard, adopt: saver.adopt, version: saver.version };
};
