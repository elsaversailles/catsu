"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { LabProgress, ProgressPart, SaveState } from "@/components/console/cloud-context";
import { useAccount } from "@/lib/account/account-provider";
import { readOwner } from "@/lib/account/local-data";
import { deleteRemote, loadRemote, saveRemote, type LoadResult } from "@/lib/account/progress-api";
import type { LabId, Provider } from "@/lib/labs/types";
import {
  isStale,
  LAB_STATE_VERSION,
  pickNewer,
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
const REMOTE_DELAY_MS = 2000;
const RETRY_MS = 15000;
export const OFFLINE_NOTICE =
  "Couldn't reach your account. Your work is saved on this browser and will sync when you're back online.";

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
 * When signed in it also keeps the account's copy up to date and, on opening,
 * resumes from whichever copy is newer. `loading` is true until that is known.
 */
export function useLabProgress(labId: LabId, provider: Provider) {
  const account = useAccount();
  const userId = account.status === "signed-in" ? (account.user?.id ?? null) : null;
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
  // Account side. `remoteOn` is true once the account's copy has been loaded for this user.
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const loading = account.status === "loading" || (userId !== null && loadedFor !== userId);
  const remoteOn = useRef(false);
  const latest = useRef<LabSnapshot | null>(initial);
  const revision = useRef(initial?.revision ?? 0);
  const paused = useRef<"conflict" | "unauthorized" | null>(null);
  const conflict = useRef<{ snapshot: LabSnapshot | null; revision: number } | null>(null);
  const inFlight = useRef<Promise<void> | null>(null);
  const remoteTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** Bumped when the snapshot is deleted, so a late reply from an older save is ignored. */
  const generation = useRef(0);
  useEffect(() => {
    if (userId === null) {
      remoteOn.current = false;
    }
  }, [userId]);
  // Timers call the latest pushRemote, which can't name itself while it is being defined.
  const pushLater = useRef<(keepalive: boolean) => Promise<void>>(async () => {});
  const clearRemoteTimer = useCallback(() => {
    if (remoteTimer.current) {
      clearTimeout(remoteTimer.current);
      remoteTimer.current = null;
    }
  }, []);
  const markSynced = useCallback(() => {
    const offline = saveStore.get().notice === OFFLINE_NOTICE;
    saveStore.set({ status: "synced", ...(offline ? { notice: null } : {}) });
  }, [saveStore]);
  const pushRemote = useCallback(
    async (keepalive: boolean): Promise<void> => {
      clearRemoteTimer();
      const sent = latest.current;
      if (!remoteOn.current || paused.current || inFlight.current || !sent?.dirty) {
        return;
      }
      const startedIn = generation.current;
      const run = (async () => {
        const result = await saveRemote(sent, revision.current, keepalive);
        if (!remoteOn.current || generation.current !== startedIn || !latest.current) {
          return;
        }
        if (result.status === "ok") {
          revision.current = result.revision;
          const changed = latest.current !== sent;
          const next: LabSnapshot = { ...latest.current, revision: result.revision, dirty: changed };
          latest.current = next;
          backend.write(next);
          if (changed) {
            saveStore.set({ status: "saving" });
            remoteTimer.current = setTimeout(() => void pushLater.current(false), REMOTE_DELAY_MS);
          } else {
            markSynced();
          }
        } else if (result.status === "conflict") {
          paused.current = "conflict";
          conflict.current = { snapshot: result.snapshot, revision: result.revision };
          saveStore.set({ status: "conflict" });
        } else if (result.status === "unauthorized") {
          paused.current = "unauthorized";
          saveStore.set({ status: "unauthorized" });
        } else if (!keepalive) {
          saveStore.set({ status: "offline", notice: OFFLINE_NOTICE });
          remoteTimer.current = setTimeout(() => void pushLater.current(false), RETRY_MS);
        }
      })().finally(() => {
        inFlight.current = null;
      });
      inFlight.current = run;
      await run;
    },
    [backend, clearRemoteTimer, markSynced, saveStore],
  );
  useEffect(() => {
    pushLater.current = pushRemote;
  }, [pushRemote]);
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
      revision: revision.current,
      dirty: true,
    };
    const written = backend.write(snapshot);
    if (written) {
      latest.current = snapshot;
    }
    if (!written) {
      saveStore.set({ status: "failed" });
    } else if (remoteOn.current && !paused.current) {
      saveStore.set({ status: "saving" });
      clearRemoteTimer();
      remoteTimer.current = setTimeout(() => void pushLater.current(false), REMOTE_DELAY_MS);
    } else if (!paused.current) {
      saveStore.set({ status: "saved" });
    }
  }, [backend, clearRemoteTimer, labId, provider, saveStore]);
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
    clearRemoteTimer();
    pending.current = false;
    draft.current = {};
    restoredRef.current = null;
    latest.current = null;
    backend.remove();
  }, [backend, clearRemoteTimer]);
  /** Deletes the account's copy, after any save that is still on its way. */
  const removeRemote = useCallback(async () => {
    generation.current += 1;
    paused.current = null;
    conflict.current = null;
    if (!remoteOn.current) {
      return;
    }
    await inFlight.current;
    revision.current = 0;
    await deleteRemote(labId, provider);
  }, [labId, provider]);
  /** Deletes the snapshot and stops saving. The lab stays on screen (it just finished). */
  const clear = useCallback(() => {
    drop();
    stopped.current = true;
    saveStore.set({ status: "idle" });
    void removeRemote();
  }, [drop, removeRemote, saveStore]);
  /** Deletes the snapshot and remounts the lab from the beginning. */
  const reset = useCallback(() => {
    drop();
    stopped.current = false;
    saveStore.set({ status: "idle", notice: null });
    setStart(null);
    setAttempt((count) => count + 1);
    void removeRemote();
  }, [drop, removeRemote, saveStore]);
  /** The saved copy can't be used. Safe to call while rendering. */
  const discard = useCallback(
    (reason: string) => {
      drop();
      queueMicrotask(() => saveStore.set({ notice: reason }));
    },
    [drop, saveStore],
  );
  const resolveConflict = useCallback(
    (choice: "load" | "keep"): LabSnapshot | null => {
      const other = conflict.current;
      paused.current = null;
      conflict.current = null;
      if (choice === "keep") {
        flush();
        revision.current = other?.revision ?? revision.current;
        saveStore.set({ status: "saving" });
        void pushRemote(false);
        return null;
      }
      drop();
      stopped.current = false;
      revision.current = other?.revision ?? 0;
      const theirs =
        other?.snapshot && !isStale(other.snapshot, labId, provider)
          ? { ...other.snapshot, revision: revision.current, dirty: false }
          : null;
      if (theirs) {
        backend.write(theirs);
        restoredRef.current = theirs;
        latest.current = theirs;
      }
      setStart(theirs);
      setAttempt((count) => count + 1);
      saveStore.set({ status: "synced" });
      return theirs;
    },
    [backend, drop, flush, labId, provider, pushRemote, saveStore],
  );
  /** Chooses what to resume from once the account's copy is known. */
  const apply = useCallback(
    (id: string, result: LoadResult) => {
      let local = backend.read();
      const owner = readOwner();
      if (local && ((owner && owner !== id) || isStale(local, labId, provider))) {
        // Work from another account's session, or from another version of the lab.
        backend.remove();
        local = null;
      }
      let remote: LabSnapshot | null = null;
      let remoteRevision = 0;
      let remoteStale = false;
      if (result.status === "found") {
        remoteRevision = result.revision;
        if (isStale(result.snapshot, labId, provider)) {
          remoteStale = true;
        } else {
          remote = { ...result.snapshot, revision: result.revision, dirty: false };
        }
      }
      const chosen = pickNewer(local, remote);
      if (chosen === remote && remote) {
        revision.current = remoteRevision;
        backend.write(remote);
      } else if (chosen) {
        revision.current = remoteStale || result.status === "none" ? remoteRevision : chosen.revision;
        chosen.revision = revision.current;
      } else {
        revision.current = remoteRevision;
      }
      restoredRef.current = chosen;
      latest.current = chosen;
      setStart(chosen);
      remoteOn.current = true;
      if (result.status === "unauthorized") {
        paused.current = "unauthorized";
        saveStore.set({ status: "unauthorized" });
      } else if (result.status === "error") {
        saveStore.set({ status: "offline", notice: OFFLINE_NOTICE });
        remoteTimer.current = setTimeout(() => void pushLater.current(false), RETRY_MS);
      } else if (remoteStale && !chosen) {
        saveStore.set({ notice: UPDATED_NOTICE });
      } else if (chosen) {
        if (chosen.dirty) {
          void pushRemote(false);
        } else {
          markSynced();
        }
      }
    },
    [backend, labId, markSynced, provider, pushRemote, saveStore],
  );
  useEffect(() => {
    if (userId === null || loadedFor === userId) {
      return;
    }
    let cancelled = false;
    void loadRemote(labId, provider).then((result) => {
      if (!cancelled) {
        apply(userId, result);
        setLoadedFor(userId);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [apply, labId, loadedFor, provider, userId]);
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === "hidden") {
        flush();
        void pushRemote(true);
      }
    };
    const onPageHide = () => {
      flush();
      void pushRemote(true);
    };
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", onPageHide);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", onPageHide);
      flush();
      void pushRemote(true);
      clearRemoteTimer();
    };
  }, [clearRemoteTimer, flush, pushRemote]);
  const progress = useMemo<LabProgress>(
    () => ({
      initial: start,
      restored: () => restoredRef.current,
      report,
      clear,
      reset,
      discard,
      resolveConflict,
      saveState: saveStore.get,
      subscribeSaveState: saveStore.subscribe,
    }),
    [clear, discard, report, reset, resolveConflict, saveStore, start],
  );
  return { progress, attempt, loading };
}