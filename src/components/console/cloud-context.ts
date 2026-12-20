"use client";

import { createContext, useContext, type ReactNode } from "react";
import type { CloudService } from "@/lib/cloud/services";
import type { LabScript } from "@/lib/labs/scripts";
import type { LabId, Provider } from "@/lib/labs/types";
import type { LabSnapshot } from "@/lib/progress/lab-snapshot";

/**
 * "saved"/"failed" describe this browser. The rest only occur when signed in:
 * "saving" and "synced" for the account, "offline" when it can't be reached,
 * "conflict" when another tab or device saved newer work, "unauthorized" when
 * the session ended.
 */
export type SaveStatus = "idle" | "saved" | "failed" | "saving" | "synced" | "offline" | "conflict" | "unauthorized";

/** One part of a lab reporting its state: the sim, the write-up, or the place in the console. */
export type ProgressPart = Partial<
  Pick<LabSnapshot, "sim" | "answers" | "reflection" | "startedAt" | "captured" | "place" | "recent">
>;

/** Saved progress for the lab on screen. Absent when a console renders without a saving lab. */
export interface LabProgress {
  /** The snapshot found when the lab opened (null for a new lab). */
  initial: LabSnapshot | null;
  /** The snapshot parts should restore from. Null once it has been discarded or cleared. */
  restored(): LabSnapshot | null;
  report(part: ProgressPart): void;
  /** Deletes the snapshot and stops saving, without remounting. */
  clear(): void;
  /** Deletes the snapshot and remounts the lab fresh. */
  reset(): void;
  /** The saved copy can't be used: delete it and tell the learner why. */
  discard(reason: string): void;
  /**
   * After a "conflict": "load" remounts the lab from the other version (and
   * returns it), "keep" saves this version over it.
   */
  resolveConflict(choice: "load" | "keep"): LabSnapshot | null;
  /**
   * Whether the last save worked, and why a saved copy was dropped. Read it
   * with `useSyncExternalStore`, so a save re-renders only what shows it.
   */
  saveState(): SaveState;
  subscribeSaveState(listener: () => void): () => void;
}

export interface SaveState {
  status: SaveStatus;
  notice: string | null;
}

/**
 * Set by the unified console (`/console/aws` and `/console/azure`). When a
 * lab's service console renders inside it, the console starts on Console
 * Home, and only the services in the lab script can be opened. Without this
 * context, each service console still works on its own (as in its tests).
 */
export interface CloudContextValue {
  labId: LabId;
  provider: Provider;
  script: LabScript;
  /** The service the learner opened last. Its official icon shows in the header. */
  currentService: CloudService | null;
  /** "home" while Console Home shows; the service console stays mounted underneath. */
  place: "home" | "service";
  /**
   * The service console registers how to open each service it simulates.
   * The handler receives a service id and moves the console to that page.
   */
  registerEntry: (handler: (serviceId: string) => void) => () => void;
  openService: (service: CloudService) => void;
  goHome: () => void;
  /** The Home page for this provider. */
  home: ReactNode;
  /** A message for a service the lab doesn't allow. */
  notice: string | null;
  clearNotice: () => void;
  /** Turns the spotlight tour on, including the "Show me" buttons. Off in tests. */
  tour: boolean;
  /** Plays the intro when the lab opens. Off when the learner is coming back to saved progress. */
  intro?: boolean;
  /** Saved progress for this lab. */
  progress?: LabProgress;
  /**
   * Leaves the lab for `href` (its launcher page) in place of the console's
   * history entry, so the Back button can't return to the console. Unset when
   * there is no router (tests); Exit lab is then an ordinary link.
   */
  exitLab?: (href: string) => void;
}

export const CloudContext = createContext<CloudContextValue | null>(null);

export function useCloud(): CloudContextValue | null {
  return useContext(CloudContext);
}
