"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import type {
  CompletedProject,
  PortfolioData,
  PortfolioProfile,
} from "./labs/types";
import { imageStore } from "./image-store";

const STORAGE_KEY = "portfolio-labs:portfolio:v1";
const BACKUP_KEY = "portfolio-labs:portfolio:backup";
const CHANGE_EVENT = "portfolio-labs:change";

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

export function PortfolioProvider({ children }: { children: ReactNode }) {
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

  const saveProject = useCallback((project: CompletedProject) => {
    const current = readPortfolio(getStoredPortfolio());
    const projects = current.projects.filter(
      (existing) => existing.id !== project.id,
    );
    writePortfolio({
      ...current,
      projects: [project, ...projects],
    });
  }, []);

  const updateProfile = useCallback((profile: Partial<PortfolioProfile>) => {
    const current = readPortfolio(getStoredPortfolio());
    writePortfolio({
      ...current,
      profile: { ...current.profile, ...profile },
    });
  }, []);

  const clearPortfolio = useCallback(() => {
    const cleared = backupAndClearPortfolio();
    void imageStore.clear();
    return {
      cleared,
      undo: () => restorePortfolio(),
    };
  }, []);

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

  return (
    <PortfolioContext.Provider value={value}>
      {children}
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
