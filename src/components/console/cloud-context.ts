"use client";

import { createContext, useContext, type ReactNode } from "react";
import type { CloudService } from "@/lib/cloud/services";
import type { LabScript } from "@/lib/labs/scripts";
import type { LabId, Provider } from "@/lib/labs/types";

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
  /** Turns the spotlight tour on. Off in tests. */
  tour: boolean;
}

export const CloudContext = createContext<CloudContextValue | null>(null);

export function useCloud(): CloudContextValue | null {
  return useContext(CloudContext);
}
