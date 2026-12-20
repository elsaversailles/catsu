"use client";

import { driver, type Driver, type DriveStep } from "driver.js";
import "driver.js/dist/driver.css";
import { useCallback, useEffect, useRef } from "react";
import type { Spot } from "@/lib/labs/scripts";

/*
 * The interactive guide: a driver.js spotlight that dims and blurs every
 * part of the screen except the control the learner needs next.
 *
 * driver.js draws its overlay as one SVG path with a cutout. To blur the
 * page behind it, the overlay gets a backdrop-filter (see globals.css), and
 * the same path, with the even-odd rule, becomes its clip-path so the
 * cutout stays sharp. A MutationObserver keeps the clip-path in step as the
 * cutout moves.
 */

function syncBlur() {
  document.querySelectorAll<SVGSVGElement>("svg.driver-overlay").forEach((svg) => {
    const d = svg.querySelector("path")?.getAttribute("d");
    if (!d) {
      return;
    }
    // CSS strings can't hold raw newlines, and driver.js puts one in the path.
    const clip = `path(evenodd, "${d.replace(/\s+/g, " ").trim()}")`;
    svg.style.clipPath = clip;
    svg.style.setProperty("-webkit-clip-path", clip);
  });
}

function attachBlur(): () => void {
  const observer = new MutationObserver(syncBlur);
  observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["d"] });
  syncBlur();
  return () => observer.disconnect();
}

function accessibleName(element: Element): string {
  return (element.getAttribute("aria-label") ?? element.textContent ?? "").replace(/\s+/g, " ").trim().toLowerCase();
}

function isVisible(element: Element): boolean {
  // Cloudscape's top navigation renders a hidden copy of itself to measure space; skip it.
  return element.getClientRects().length > 0 && !element.closest('[hidden], [aria-hidden="true"]');
}

/**
 * Finds the control a spot points at by its accessible name: in the console
 * first, then the service navigation. Exact matches beat prefix matches.
 */
export function findSpotTarget(targets: string[]): Element | undefined {
  const roots = [
    document.querySelector('[data-capture="main"]'),
    document.querySelector('nav[aria-label$=" navigation"]'),
    // The AWS console's Cloudscape side navigation.
    document.querySelector('[data-tour="service-nav"]'),
  ].filter((root): root is Element => Boolean(root));
  for (const target of targets) {
    const want = target.toLowerCase();
    for (const exact of [true, false]) {
      for (const root of roots) {
        const match = [...root.querySelectorAll('button, a, [role="tab"], [role="menuitem"]')].find((element) => {
          const name = accessibleName(element);
          return isVisible(element) && (exact ? name === want : name.startsWith(want));
        });
        if (match) {
          return match;
        }
      }
    }
  }
  return undefined;
}

/** The search bar, or the service's tile on Home when the search bar is hidden (small screens). */
function entryTarget(serviceId: string): Element | undefined {
  const search = [...document.querySelectorAll('[data-tour="service-search"]')].find(isVisible);
  if (search) {
    return search;
  }
  return document.querySelector(`[data-service-tile="${serviceId}"]`) ?? undefined;
}

const BASE = {
  popoverClass: "td-tour",
  overlayColor: "#0b1b32",
  overlayOpacity: 0.32,
  stagePadding: 6,
  stageRadius: 10,
  smoothScroll: true,
  showButtons: ["next", "previous", "close"] as ("next" | "previous" | "close")[],
  nextBtnText: "Next",
  prevBtnText: "Back",
  doneBtnText: "Got it",
};

export interface TourTask {
  id: string;
  title: string;
}

/*
 * The task a "Show me where" spotlight is open on, kept for the tab so a
 * reload, an accidental navigation or Back/Forward brings the spotlight back.
 * It is cleared when the learner closes or finishes the spotlight.
 */
const STORAGE_PREFIX = "catsu:tour:";

function readRemembered(key: string): string | null {
  try {
    return window.sessionStorage.getItem(STORAGE_PREFIX + key);
  } catch {
    return null;
  }
}

function remember(key: string, taskId: string | null) {
  try {
    if (taskId) {
      window.sessionStorage.setItem(STORAGE_PREFIX + key, taskId);
    } else {
      window.sessionStorage.removeItem(STORAGE_PREFIX + key);
    }
  } catch {
    // Storage blocked (private mode): the spotlight just won't survive a reload.
  }
}

/**
 * Runs the spotlight for a lab: an intro when the lab opens, the way into
 * the service, and a "Show me" spotlight for any task.
 */
export function useLabTour({
  available,
  enabled,
  storageKey,
  currentTask,
  place,
  serviceId,
  serviceName,
  searchHint,
  homeName,
  spots,
  firstTask,
}: {
  /** The "Show me" spotlight can run, and comes back after a reload. */
  available: boolean;
  /** Plays the intro when the lab opens. */
  enabled: boolean;
  /** Identifies the lab and provider, for remembering an open spotlight. */
  storageKey: string;
  /** The task the learner is on, or undefined when none is left. */
  currentTask: TourTask | undefined;
  place: "home" | "service";
  serviceId: string;
  serviceName: string;
  searchHint: string;
  homeName: string;
  spots: Record<string, Spot>;
  firstTask: TourTask | undefined;
}) {
  const active = useRef<Driver | null>(null);
  const detachBlur = useRef<(() => void) | null>(null);
  // True while the lab unmounts, so leaving isn't read as the learner closing the spotlight.
  const leaving = useRef(false);

  const stop = useCallback(() => {
    active.current?.destroy();
    active.current = null;
  }, []);

  const run = useCallback(
    (steps: DriveStep[], rememberTaskId?: string) => {
      stop();
      remember(storageKey, rememberTaskId ?? null);
      detachBlur.current?.();
      detachBlur.current = attachBlur();
      const tour = driver({
        ...BASE,
        showProgress: steps.length > 1,
        progressText: "{{current}} of {{total}}",
        steps,
        onDestroyed: () => {
          detachBlur.current?.();
          detachBlur.current = null;
          if (active.current === tour) {
            active.current = null;
            if (!leaving.current) {
              remember(storageKey, null);
            }
          }
        },
      });
      active.current = tour;
      tour.drive();
    },
    [stop, storageKey],
  );

  const entryStep = useCallback(
    (): DriveStep => ({
      element: () => entryTarget(serviceId) ?? document.body,
      data: { kind: "entry" },
      allowedElements: ['[data-tour="search-results"]', `[data-service-tile="${serviceId}"]`],
      focus: "element",
      popover: {
        title: `Open ${serviceName}`,
        description: `Every lab starts on ${homeName}. Find the service you need, the same way you would in a real account.`,
        instruction: `Type <b>${searchHint}</b> in the search bar and choose <b>${serviceName}</b>, or pick it on ${homeName}.`,
        // To the side, so the search results below stay visible.
        side: "right",
        align: "start",
      },
    }),
    [homeName, searchHint, serviceId, serviceName],
  );

  const taskStep = useCallback(
    (task: TourTask): DriveStep => {
      const spot = spots[task.id];
      return {
        element: () => findSpotTarget(spot?.targets ?? []) ?? document.body,
        waitForElement: 1200,
        advanceOn: "click",
        data: { kind: "task" },
        popover: {
          title: task.title,
          description: spot?.text ?? "Follow the task in the lab guide.",
          instruction: "Click the highlighted control to continue.",
          side: "bottom",
          align: "start",
        },
      };
    },
    [spots],
  );

  /** Spotlights where a task starts. On Home, it points the way into the service first. */
  const showTask = useCallback(
    (task: TourTask) => {
      run(place === "home" ? [entryStep(), taskStep(task)] : [taskStep(task)], task.id);
    },
    [entryStep, place, run, taskStep],
  );

  const showEntry = useCallback(() => run([entryStep()]), [entryStep, run]);

  // The intro, once, when the lab opens on Home. Read the latest steps from
  // a ref so re-renders don't cancel the pending start.
  const latest = useRef({ entryStep, taskStep, firstTask, run, showTask, currentTask });
  useEffect(() => {
    latest.current = { entryStep, taskStep, firstTask, run, showTask, currentTask };
  });

  // Bring back a "Show me where" spotlight that was open when the page was
  // left or reloaded, if the learner is still on that task.
  const currentTaskId = currentTask?.id;
  useEffect(() => {
    if (!available) {
      return;
    }
    const remembered = readRemembered(storageKey);
    if (!remembered) {
      return;
    }
    if (remembered !== currentTaskId) {
      // The task was finished or the lab restarted since.
      remember(storageKey, null);
      return;
    }
    const timer = window.setTimeout(() => {
      const { showTask: show, currentTask: task } = latest.current;
      if (task && task.id === remembered && !active.current) {
        show(task);
      }
    }, 500);
    return () => window.clearTimeout(timer);
  }, [available, currentTaskId, storageKey]);

  useEffect(() => {
    // Only where the guide sits beside the console (the xl layout). On
    // smaller screens it's far below, and the learner can use Show me.
    if (!enabled || !window.matchMedia?.("(min-width: 1280px)").matches) {
      return;
    }
    const timer = window.setTimeout(() => {
      const { entryStep: entry, taskStep: task, firstTask: first, run: start, currentTask: current } = latest.current;
      // A spotlight left open on this task comes back instead of the intro.
      if (current && readRemembered(storageKey) === current.id) {
        return;
      }
      const steps: DriveStep[] = [
        {
          element: '[data-tour="lab-guide"]',
          popover: {
            title: "Your lab guide",
            description:
              "Your tasks, hints and write-up questions live here. Finish a task, answer its question, and the next one unlocks. Choose <b>Show me where</b> on a task to see where it starts.",
            side: "left",
            align: "start",
          },
        },
        entry(),
      ];
      if (first) {
        steps.push(task(first));
      }
      start(steps);
    }, 500);
    return () => window.clearTimeout(timer);
  }, [enabled, storageKey]);

  // Opening the service completes the entry step.
  useEffect(() => {
    const tour = active.current;
    if (place === "service" && tour?.isActive() && tour.getActiveStep()?.data?.kind === "entry") {
      tour.moveNext();
    }
  }, [place]);

  useEffect(() => {
    leaving.current = false;
    return () => {
      leaving.current = true;
      active.current?.destroy();
      detachBlur.current?.();
    };
  }, []);

  return { showTask, showEntry, stop };
}
