"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { captureElement, captureTarget } from "@/lib/capture";
import { imageStore } from "@/lib/image-store";
import { getLabContent } from "@/lib/labs/catalog";
import type { LabId, ProjectWriteUp, Provider } from "@/lib/labs/types";
import {
  buildWriteUp,
  draftImageKey,
  elapsedMinutes,
  isWriteUpComplete,
  projectImageKey,
  type Reflection,
  type ReflectionKey,
} from "@/lib/labs/write-up";
import { useCloud } from "./cloud-context";

interface Task {
  id: string;
  done: boolean;
}

const nextFrame = (callback: () => void) => {
  if (typeof window.requestAnimationFrame === "function") {
    window.requestAnimationFrame(() => callback());
  } else {
    setTimeout(callback, 16);
  }
};

/**
 * Collects the NextWork-style write-up while a learner works through a lab:
 * one answer per finished task, a screenshot taken when each task finishes,
 * the closing reflection, and how long the lab took.
 */
export function useWriteUp(labId: LabId, provider: Provider, tasks: Task[]) {
  const progress = useCloud()?.progress;
  // Read once: a discarded or finished lab has nothing to restore.
  const [saved] = useState(() => progress?.restored() ?? null);
  const [answers, setAnswers] = useState<Record<string, string>>(() => saved?.answers ?? {});
  const [reflection, setReflection] = useState<Reflection>(
    () => saved?.reflection ?? { intro: "", hardest: "", rewarding: "" },
  );
  const [captured, setCaptured] = useState<string[]>(() => saved?.captured ?? []);
  // Set after mount: reading the clock during render would block prerendering.
  const startedAt = useRef<number | null>(saved?.startedAt ?? null);
  // Tasks already done in a restored lab must not take new screenshots.
  const previouslyDone = useRef<Set<string>>(
    new Set(saved ? tasks.filter((task) => task.done).map((task) => task.id) : []),
  );
  const start = useRef({ answers, reflection, captured });

  useEffect(() => {
    startedAt.current ??= Date.now();
  }, []);

  const report = progress?.report;
  useEffect(() => {
    const first = start.current;
    if (report && (answers !== first.answers || reflection !== first.reflection || captured !== first.captured)) {
      report({ answers, reflection, captured, startedAt: startedAt.current ?? Date.now() });
    }
  }, [answers, captured, reflection, report]);

  useEffect(() => {
    const done = tasks.filter((task) => task.done).map((task) => task.id);
    const newlyDone = done.filter((id) => !previouslyDone.current.has(id));
    previouslyDone.current = new Set(done);
    if (newlyDone.length === 0) {
      return;
    }
    // Wait for the finished state to paint, then capture what the learner sees.
    nextFrame(() => {
      void (async () => {
        const target = captureTarget();
        const image = target ? await captureElement(target) : null;
        if (!image) {
          return;
        }
        await Promise.all(newlyDone.map((id) => imageStore.put(draftImageKey(labId, provider, id), image)));
        setCaptured((current) => [...new Set([...current, ...newlyDone])]);
      })();
    });
  }, [labId, provider, tasks]);

  const saveAnswer = useCallback((taskId: string, text: string) => {
    setAnswers((current) => ({ ...current, [taskId]: text }));
  }, []);

  const updateReflection = useCallback((key: ReflectionKey, text: string) => {
    setReflection((current) => ({ ...current, [key]: text }));
  }, []);

  /** Moves the draft screenshots onto the saved project and returns its write-up. */
  const finalize = useCallback(
    async (projectId: string): Promise<{ rationale: string; writeUp: ProjectWriteUp }> => {
      const taskIds = tasks.map((task) => task.id);
      const kept: string[] = [];
      for (const taskId of taskIds) {
        const target = projectImageKey(projectId, taskId);
        if (captured.includes(taskId) && (await imageStore.copy(draftImageKey(labId, provider, taskId), target))) {
          kept.push(taskId);
          void imageStore.upload(target);
        } else {
          // Don't leave a screenshot from an earlier attempt on this project.
          await imageStore.remove(target);
        }
      }
      return {
        rationale: answers[getLabContent(labId, provider).rationaleTask] ?? "",
        writeUp: buildWriteUp({
          labId,
          provider,
          projectId,
          taskIds,
          answers,
          reflection,
          minutes: elapsedMinutes(startedAt.current ?? Date.now(), Date.now()),
          capturedTaskIds: kept,
        }),
      };
    },
    [answers, captured, labId, provider, reflection, tasks],
  );

  return {
    answers,
    reflection,
    capturedCount: captured.length,
    complete: isWriteUpComplete(tasks, answers, reflection),
    saveAnswer,
    updateReflection,
    finalize,
  };
}
