"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import type {
  CompletedProject,
  PortfolioData,
  PortfolioProfile,
} from "./labs/types";
import { ImportProgressDialog } from "@/components/import-progress-dialog";
import { useAccount } from "./account/account-provider";
import {
  BACKUP_KEY,
  CHANGE_EVENT,
  hasLocalLabSnapshots,
  hasLocalPortfolioData,
  PORTFOLIO_KEY as STORAGE_KEY,
  readLocalLabSnapshots,
  readOwner,
  removeLocalLabSnapshots,
  UNCLAIMED_KEY,
  writeOwner,
} from "./account/local-data";
import {
  deleteRemotePortfolio,
  fetchPortfolio,
  importPortfolio,
  putProfile,
  putProject,
} from "./account/portfolio-api";
import { imageStore } from "./image-store";

export const emptyPortfolio: PortfolioData = {
  version: 1,
  profile: {
    displayName: "Your name",
    headline: "Aspiring cloud professional",
  },
  projects: [],
};

function isPortfolioData(value: unknown): value is PortfolioData {
  if (!value || typeof value !== "object") {
    return false;
  }

  const candidate = value as Partial<PortfolioData>;
  return (
    candidate.version === 1 &&
    typeof candidate.profile?.displayName === "string" &&
    typeof candidate.profile?.headline === "string" &&
    Array.isArray(candidate.projects)
  );
}

export function readPortfolio(raw: string | null): PortfolioData {
  if (!raw) {
    return emptyPortfolio;
  }

  try {
    const parsed: unknown = JSON.parse(raw);
    return isPortfolioData(parsed) ? parsed : emptyPortfolio;
  } catch {
    return emptyPortfolio;
  }
}

function getStoredPortfolio(): string | null {
  try {
    return window.localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

function getServerPortfolio(): null {
  return null;
}

function subscribeToPortfolio(onStoreChange: () => void): () => void {
  window.addEventListener(CHANGE_EVENT, onStoreChange);
  window.addEventListener("storage", onStoreChange);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onStoreChange);
    window.removeEventListener("storage", onStoreChange);
  };
}

function writePortfolio(portfolio: PortfolioData) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(portfolio));
    window.dispatchEvent(new Event(CHANGE_EVENT));
  } catch {
    // The prototype can still run in memory when browser storage is blocked.
  }
}

function backupAndClearPortfolio(): PortfolioData | null {
  try {
    const current = getStoredPortfolio();
    if (current) {
      window.localStorage.setItem(BACKUP_KEY, current);
      window.localStorage.removeItem(STORAGE_KEY);
      window.dispatchEvent(new Event(CHANGE_EVENT));
      return readPortfolio(current);
    }
  } catch {
    // The prototype can still run in memory when browser storage is blocked.
  }
  return null;
}

function restorePortfolio(): boolean {
  try {
    const backup = window.localStorage.getItem(BACKUP_KEY);
    if (backup) {
      window.localStorage.setItem(STORAGE_KEY, backup);
      window.localStorage.removeItem(BACKUP_KEY);
      window.dispatchEvent(new Event(CHANGE_EVENT));
      return true;
    }
  } catch {
    // Storage might be blocked
  }
  return false;
}

function clearBackup() {
  try {
    window.localStorage.removeItem(BACKUP_KEY);
  } catch {
    // Storage might be blocked
  }
}

function subscribeToHydration(): () => void {
  return () => {};
}

interface PortfolioContextValue {
  portfolio: PortfolioData;
  hydrated: boolean;
  saveProject: (project: CompletedProject) => void;
  updateProfile: (profile: Partial<PortfolioProfile>) => void;
  clearPortfolio: () => { cleared: PortfolioData | null; undo: () => boolean };
}

const PortfolioContext = createContext<PortfolioContextValue | null>(null);

/** What the portfolio page needs to know about syncing with the account. */
interface PortfolioSyncValue {
  /** Work from before sign-in was set aside and can still be added to the account. */
  unclaimed: boolean;
  /** The last change to the portfolio did not reach the account. */
  syncError: boolean;
  openImport: () => void;
  retry: () => void;
}

const PortfolioSyncContext = createContext<PortfolioSyncValue>({
  unclaimed: false,
  syncError: false,
  openImport: () => {},
  retry: () => {},
});

export function usePortfolioSync(): PortfolioSyncValue {
  return useContext(PortfolioSyncContext);
}

interface ImportPrompt {
  source: "local" | "unclaimed";
  projects: number;
  labs: number;
}

const PROFILE_DELAY_MS = 1000;

function readUnclaimed(): PortfolioData {
  try {
    return readPortfolio(window.localStorage.getItem(UNCLAIMED_KEY));
  } catch {
    return emptyPortfolio;
  }
}

export function PortfolioProvider({ children }: { children: ReactNode }) {
  const account = useAccount();
  const userId = account.status === "signed-in" ? (account.user?.id ?? null) : null;
  const storedPortfolio = useSyncExternalStore(
    subscribeToPortfolio,
    getStoredPortfolio,
    getServerPortfolio,
  );
  const hydrated = useSyncExternalStore(
    subscribeToHydration,
    () => true,
    () => false,
  );
  const portfolio = useMemo(
    () => readPortfolio(storedPortfolio),
    [storedPortfolio],
  );
  const [prompt, setPrompt] = useState<ImportPrompt | null>(null);
  const [importing, setImporting] = useState(false);
  const [importFailed, setImportFailed] = useState(false);
  const [unclaimed, setUnclaimed] = useState(false);
  const [syncError, setSyncError] = useState(false);
  /** The user whose account data this browser has been brought in line with. Null until then. */
  const readyFor = useRef<string | null>(null);
  const currentUser = useRef<string | null>(null);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const profileTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  /** Runs account requests one after another, so a clear is never overtaken by an earlier save. */
  const enqueue = useCallback((send: () => Promise<boolean>) => {
    queue.current = queue.current
      .then(send)
      .then((ok) => {
        if (!ok) {
          setSyncError(true);
        }
      })
      .catch(() => setSyncError(true));
  }, []);

  const online = useCallback(
    () => readyFor.current !== null && readyFor.current === currentUser.current,
    [],
  );

  /** Account data replaces what this browser holds. */
  const pull = useCallback(async (id: string): Promise<boolean> => {
    const remote = await fetchPortfolio();
    if (!remote || currentUser.current !== id) {
      return false;
    }
    const current = readPortfolio(getStoredPortfolio());
    writePortfolio({ version: 1, profile: remote.profile ?? current.profile, projects: remote.projects });
    writeOwner(id);
    readyFor.current = id;
    try {
      setUnclaimed(window.localStorage.getItem(UNCLAIMED_KEY) !== null);
    } catch {
      setUnclaimed(false);
    }
    setSyncError(false);
    return true;
  }, []);

  const startSync = useCallback(
    async (id: string) => {
      const owner = readOwner();
      const local = readPortfolio(getStoredPortfolio());
      if (owner === id) {
        if (!(await pull(id))) {
          setSyncError(true);
        }
        return;
      }
      if (!owner && (hasLocalPortfolioData(local, emptyPortfolio) || hasLocalLabSnapshots())) {
        setPrompt({ source: "local", projects: local.projects.length, labs: readLocalLabSnapshots().length });
        return;
      }
      if (owner) {
        // Someone else's data (the session ended without the menu): don't carry it over.
        removeLocalLabSnapshots();
        await imageStore.clear();
      }
      if (!(await pull(id))) {
        setSyncError(true);
      }
    },
    [pull],
  );

  useEffect(() => {
    currentUser.current = userId;
    if (!userId) {
      readyFor.current = null;
      return;
    }
    void Promise.resolve().then(() => startSync(userId));
  }, [startSync, userId]);

  useEffect(() => {
    // Profile edits are sent after a pause; send a pending one when the tab goes away.
    const sendNow = () => {
      if (profileTimer.current) {
        clearTimeout(profileTimer.current);
        profileTimer.current = null;
        if (online()) {
          void putProfile(readPortfolio(getStoredPortfolio()).profile, true);
        }
      }
    };
    window.addEventListener("pagehide", sendNow);
    return () => window.removeEventListener("pagehide", sendNow);
  }, [online]);

  const pushAll = useCallback(async () => {
    const current = readPortfolio(getStoredPortfolio());
    let ok = await putProfile(current.profile);
    for (const project of current.projects) {
      ok = (await putProject(project)) && ok;
    }
    return ok;
  }, []);

  const addToAccount = useCallback(async () => {
    const id = currentUser.current;
    if (!prompt || !id) {
      return;
    }
    setImporting(true);
    setImportFailed(false);
    const source = prompt.source === "unclaimed" ? readUnclaimed() : readPortfolio(getStoredPortfolio());
    const hasProfile =
      source.profile.displayName !== emptyPortfolio.profile.displayName ||
      source.profile.headline !== emptyPortfolio.profile.headline;
    const sent = await importPortfolio({
      profile: hasProfile ? source.profile : undefined,
      projects: source.projects,
      labs: readLocalLabSnapshots(),
    });
    if (!sent) {
      setImportFailed(true);
      setImporting(false);
      return;
    }
    for (const project of source.projects) {
      for (const section of project.writeUp?.sections ?? []) {
        if (section.imageKey) {
          await imageStore.upload(section.imageKey);
        }
      }
    }
    // The account now holds these labs; opening one loads it from there.
    removeLocalLabSnapshots();
    if (prompt.source === "unclaimed") {
      try {
        window.localStorage.removeItem(UNCLAIMED_KEY);
      } catch {
        // Nothing to remove.
      }
    }
    writeOwner(id);
    if (!(await pull(id))) {
      setSyncError(true);
    }
    setPrompt(null);
    setImporting(false);
  }, [prompt, pull]);

  const skipImport = useCallback(async () => {
    const id = currentUser.current;
    if (!prompt || !id) {
      return;
    }
    if (prompt.source === "local") {
      // Keep the browser's work so it isn't lost, then show the account's.
      try {
        const raw = window.localStorage.getItem(STORAGE_KEY);
        if (raw) {
          window.localStorage.setItem(UNCLAIMED_KEY, raw);
        }
      } catch {
        // Storage is blocked; nothing to keep.
      }
      writeOwner(id);
      if (!(await pull(id))) {
        setSyncError(true);
      }
    }
    setPrompt(null);
  }, [prompt, pull]);

  const openImport = useCallback(() => {
    setPrompt({ source: "unclaimed", projects: readUnclaimed().projects.length, labs: readLocalLabSnapshots().length });
  }, []);

  const retry = useCallback(() => {
    const id = currentUser.current;
    if (!id) {
      return;
    }
    if (!online()) {
      void startSync(id);
      return;
    }
    setSyncError(false);
    enqueue(pushAll);
  }, [enqueue, online, pushAll, startSync]);

  const saveProject = useCallback((project: CompletedProject) => {
    const current = readPortfolio(getStoredPortfolio());
    const projects = current.projects.filter(
      (existing) => existing.id !== project.id,
    );
    writePortfolio({
      ...current,
      projects: [project, ...projects],
    });
    if (online()) {
      enqueue(() => putProject(project));
    }
  }, [enqueue, online]);

  const updateProfile = useCallback((profile: Partial<PortfolioProfile>) => {
    const current = readPortfolio(getStoredPortfolio());
    writePortfolio({
      ...current,
      profile: { ...current.profile, ...profile },
    });
    if (online()) {
      // The dashboard calls this on every keystroke.
      if (profileTimer.current) {
        clearTimeout(profileTimer.current);
      }
      profileTimer.current = setTimeout(() => {
        profileTimer.current = null;
        enqueue(() => putProfile(readPortfolio(getStoredPortfolio()).profile));
      }, PROFILE_DELAY_MS);
    }
  }, [enqueue, online]);

  const clearPortfolio = useCallback(() => {
    const cleared = backupAndClearPortfolio();
    void imageStore.clear();
    if (online()) {
      enqueue(deleteRemotePortfolio);
    }
    return {
      cleared,
      undo: () => {
        const restored = restorePortfolio();
        if (restored && online()) {
          enqueue(pushAll);
        }
        return restored;
      },
    };
  }, [enqueue, online, pushAll]);

  const value = useMemo(
    () => ({
      portfolio,
      hydrated,
      saveProject,
      updateProfile,
      clearPortfolio,
    }),
    [portfolio, hydrated, saveProject, updateProfile, clearPortfolio],
  );
  const sync = useMemo(
    () => ({ unclaimed, syncError, openImport, retry }),
    [unclaimed, syncError, openImport, retry],
  );
  return (
    <PortfolioContext.Provider value={value}>
      <PortfolioSyncContext.Provider value={sync}>
        {children}
        {prompt && (
          <ImportProgressDialog
            projects={prompt.projects}
            labs={prompt.labs}
            busy={importing}
            failed={importFailed}
            onAdd={() => void addToAccount()}
            onSkip={() => void skipImport()}
          />
        )}
      </PortfolioSyncContext.Provider>
    </PortfolioContext.Provider>
  );
}
export function usePortfolio(): PortfolioContextValue {
  const context = useContext(PortfolioContext);
  if (!context) {
    throw new Error("usePortfolio must be used inside PortfolioProvider.");
  }
  return context;
}
