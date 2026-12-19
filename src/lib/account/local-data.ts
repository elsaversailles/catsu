import { imageStore } from "@/lib/image-store";
import type { PortfolioData } from "@/lib/labs/types";
import { readLocalSnapshot } from "@/lib/progress/lab-snapshot";
import type { LabSnapshot } from "@/lib/progress/lab-snapshot";

/** Browser storage keys that hold a visitor's own work. */
export const PORTFOLIO_KEY = "portfolio-labs:portfolio:v1";
export const BACKUP_KEY = "portfolio-labs:portfolio:backup";
export const UNCLAIMED_KEY = "portfolio-labs:portfolio:unclaimed";
export const OWNER_KEY = "portfolio-labs:owner";
export const LAB_KEY_PREFIX = "portfolio-labs:lab:";
export const CHANGE_EVENT = "portfolio-labs:change";

function storage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function readOwner(): string | null {
  try {
    return storage()?.getItem(OWNER_KEY) ?? null;
  } catch {
    return null;
  }
}

export function writeOwner(userId: string): void {
  try {
    storage()?.setItem(OWNER_KEY, userId);
  } catch {
    // Storage is blocked; the marker is only a hint.
  }
}

function labKeys(): string[] {
  const store = storage();
  if (!store) {
    return [];
  }
  const keys: string[] = [];
  for (let index = 0; index < store.length; index += 1) {
    const key = store.key(index);
    if (key?.startsWith(LAB_KEY_PREFIX)) {
      keys.push(key);
    }
  }
  return keys;
}

/** Every lab snapshot saved in this browser. Unreadable ones are skipped. */
export function readLocalLabSnapshots(): LabSnapshot[] {
  const snapshots: LabSnapshot[] = [];
  for (const key of labKeys()) {
    const [, , labId, provider] = key.split(":");
    if (provider === "aws" || provider === "azure") {
      const snapshot = readLocalSnapshot(labId as LabSnapshot["labId"], provider);
      if (snapshot) {
        snapshots.push(snapshot);
      }
    }
  }
  return snapshots;
}

export function removeLocalLabSnapshots(): void {
  const store = storage();
  for (const key of labKeys()) {
    try {
      store?.removeItem(key);
    } catch {
      // Nothing to remove.
    }
  }
}

export function hasLocalLabSnapshots(): boolean {
  return labKeys().length > 0;
}

/** Whether the stored portfolio holds anything beyond the empty default. */
export function hasLocalPortfolioData(portfolio: PortfolioData, empty: PortfolioData): boolean {
  return (
    portfolio.projects.length > 0 ||
    portfolio.profile.displayName !== empty.profile.displayName ||
    portfolio.profile.headline !== empty.profile.headline
  );
}

/** Removes this browser's copies of account data, so the next person starts clean. */
export async function clearLocalAccountData(): Promise<void> {
  const store = storage();
  for (const key of [PORTFOLIO_KEY, BACKUP_KEY, UNCLAIMED_KEY, OWNER_KEY]) {
    try {
      store?.removeItem(key);
    } catch {
      // Nothing to remove.
    }
  }
  removeLocalLabSnapshots();
  await imageStore.clear().catch(() => {});
  window.dispatchEvent(new Event(CHANGE_EVENT));
}