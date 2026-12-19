"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { LabProgress, ProgressPart, SaveState } from "@/components/console/cloud-context";
import type { LabId, Provider } from "@/lib/labs/types";
import {
  isStale,
  LAB_STATE_VERSION,
  readLocalSnapshot,
  removeLocalSnapshot,
  UPDATED_NOTICE,
  writeLocalSnapshot,
  type LabSnapshot,
} from "@/lib/progress/lab-snapshot";

/** Where snapshots are kept. Phase 1 has only the browser; an account backend can implement this too. */
export interface ProgressBackend {
  read(): LabSnapshot | null;
  /** Returns false when the snapshot could not be stored. */
  write(snapshot: LabSnapshot): boolean;
  remove(): void;
}

export function localBackend(labId: LabId, provider: Provider): ProgressBackend {
  return {
    read: () => readLocalSnapshot(labId, provider),
    write: writeLocalSnapshot,
    remove: () => removeLocalSnapshot(labId, provider),
  };
}

const WRITE_DELAY_MS = 300;

/**
 * The save line's state lives outside React state so a save re-renders only
 * the line, never the console (a re-render mid-typing can drop keystrokes).
 */
function createSaveStore(initial: SaveState) {
  let state = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => state,
    set(next: Partial<SaveState>) {
      if (Object.entries(next).every(([key, value]) => state[key as keyof SaveState] === value)) {
        return;
      }
      state = { ...state, ...next };
      listeners.forEach((listener) => listener());
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

/**
 * Holds one lab's saved progress. Parts of the lab (the sim, the write-up, the
 * place in the console) report changes; the controller merges them into a
 * snapshot and writes it after a short pause, and again when the tab hides.
 */
export function useLabProgress(labId: LabId, provider: Provider) {
  const backend = useMemo(() => localBackend(labId, provider), [labId, provider]);
  // A copy from another version of the lab is dropped before anything restores from it.
  const [{ initial, stale }] = useState(() => {
    const found = backend.read();
    if (found && isStale(found, labId, provider)) {
      backend.remove();
      return { initial: null, stale: true };
    }
    return { initial: found, stale: false };
  });
  const [saveStore] = useState(() => createSaveStore({ status: "idle", notice: stale ? UPDATED_NOTICE : null }));
  // What parts read while mounting. `discard` empties it without a re-render.
  const restoredRef = useRef<LabSnapshot | null>(initial);
  const draft = useRef<Partial<LabSnapshot>>({});
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pending = useRef(false);
  const stopped = useRef(false);
  const [attempt, setAttempt] = useState(0);
  const [start, setStart] = useState<LabSnapshot | null>(initial);

  const flush = useCallback(() => {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    if (!pending.current || stopped.current) {
      return;
    }
    pending.current = false;
    const base = restoredRef.current;
    const merged = { ...base, ...draft.current };
    if (merged.sim === undefined) {
      return;
    }
    const snapshot: LabSnapshot = {
      format: 1,
      labId,
      provider,
      stateVersion: LAB_STATE_VERSION[labId][provider],
      sim: merged.sim,
      answers: merged.answers ?? {},
      reflection: merged.reflection ?? { intro: "", hardest: "", rewarding: "" },
      startedAt: merged.startedAt ?? Date.now(),
      captured: merged.captured ?? [],
      place: merged.place ?? "home",
      recent: merged.recent ?? [],
      updatedAt: Date.now(),
      revision: base?.revision ?? 0,
      dirty: true,
    };
    saveStore.set({ status: backend.write(snapshot) ? "saved" : "failed" });
  }, [backend, labId, provider, saveStore]);

  const report = useCallback(
    (part: ProgressPart) => {
      if (stopped.current) {
        return;
      }
      draft.current = { ...draft.current, ...part };
      pending.current = true;
      if (timer.current) {
        clearTimeout(timer.current);
      }
      timer.current = setTimeout(flush, WRITE_DELAY_MS);
    },
    [flush],
  );

  const drop = useCallback(() => {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    pending.current = false;
    draft.current = {};
    restoredRef.current = null;
    backend.remove();
  }, [backend]);

  /** Deletes the snapshot and stops saving. The lab stays on screen (it just finished). */
  const clear = useCallback(() => {
    drop();
    stopped.current = true;
    saveStore.set({ status: "idle" });
  }, [drop, saveStore]);

  /** Deletes the snapshot and remounts the lab from the beginning. */
  const reset = useCallback(() => {
    drop();
    stopped.current = false;
    saveStore.set({ status: "idle", notice: null });
    setStart(null);
    setAttempt((count) => count + 1);
  }, [drop, saveStore]);

  /** The saved copy can't be used. Safe to call while rendering. */
  const discard = useCallback(
    (reason: string) => {
      drop();
      queueMicrotask(() => saveStore.set({ notice: reason }));
    },
    [drop, saveStore],
  );

  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === "hidden") {
        flush();
      }
    };
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", flush);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, [flush]);

  const progress = useMemo<LabProgress>(
    () => ({
      initial: start,
      restored: () => restoredRef.current,
      report,
      clear,
      reset,
      discard,
      saveState: saveStore.get,
      subscribeSaveState: saveStore.subscribe,
    }),
    [clear, discard, report, reset, saveStore, start],
  );

  return { progress, attempt };
}
