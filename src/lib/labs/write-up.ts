import { getLabContent } from "./catalog";
import type { LabId, ProjectWriteUp, Provider, TaskQuestion } from "./types";

export type { TaskQuestion };

export const MIN_ANSWER_LENGTH = 20;

export type ReflectionKey = "intro" | "hardest" | "rewarding";
export type Reflection = Record<ReflectionKey, string>;

export const REFLECTION_QUESTIONS: Array<{ key: ReflectionKey; heading: string; question: string; placeholder: string }> = [
  {
    key: "intro",
    heading: "Introducing the project",
    question: "In your own words, what did you build in this project, and why?",
    placeholder: "In this project, I built...",
  },
  {
    key: "hardest",
    heading: "The most challenging part",
    question: "What was the most challenging part, and how did you work through it?",
    placeholder: "The hardest part was...",
  },
  {
    key: "rewarding",
    heading: "The most rewarding part",
    question: "What was the most rewarding part?",
    placeholder: "It was most rewarding to...",
  },
];

export function taskQuestions(labId: LabId, provider: Provider): Record<string, TaskQuestion> {
  return getLabContent(labId, provider).questions;
}

export function isAnswerValid(value: string | undefined): boolean {
  return (value ?? "").trim().length >= MIN_ANSWER_LENGTH;
}

export function draftImageKey(labId: LabId, provider: Provider, taskId: string): string {
  return `draft:${labId}:${provider}:${taskId}`;
}

export function projectImageKey(projectId: string, taskId: string): string {
  return `project:${projectId}:${taskId}`;
}

export type GuideFocus = { kind: "task"; index: number } | { kind: "answer"; index: number } | { kind: "reflection" };

/**
 * Where the guide is. A finished task's question must be answered before the
 * guide moves on to the next task.
 */
export function guideFocus(tasks: Array<{ id: string; done: boolean }>, answers: Record<string, string>): GuideFocus {
  for (let index = 0; index < tasks.length; index += 1) {
    const task = tasks[index];
    if (!task.done) {
      return { kind: "task", index };
    }
    if (!isAnswerValid(answers[task.id])) {
      return { kind: "answer", index };
    }
  }
  return { kind: "reflection" };
}

export function isWriteUpComplete(
  tasks: Array<{ id: string; done: boolean }>,
  answers: Record<string, string>,
  reflection: Reflection,
): boolean {
  return (
    guideFocus(tasks, answers).kind === "reflection" &&
    REFLECTION_QUESTIONS.every((item) => isAnswerValid(reflection[item.key]))
  );
}

export function elapsedMinutes(startedAt: number, finishedAt: number): number {
  return Math.max(1, Math.round((finishedAt - startedAt) / 60000));
}

export function buildWriteUp(input: {
  labId: LabId;
  provider: Provider;
  projectId: string;
  taskIds: string[];
  answers: Record<string, string>;
  reflection: Reflection;
  minutes: number;
  capturedTaskIds: string[];
}): ProjectWriteUp {
  const content = getLabContent(input.labId, input.provider);
  const questions = content.questions;
  return {
    intro: input.reflection.intro.trim(),
    hardest: input.reflection.hardest.trim(),
    rewarding: input.reflection.rewarding.trim(),
    minutes: input.minutes,
    services: [...content.services],
    concepts: [...content.concepts],
    sections: input.taskIds.map((taskId) => ({
      taskId,
      heading: questions[taskId]?.heading ?? taskId,
      question: questions[taskId]?.question ?? "",
      answer: (input.answers[taskId] ?? "").trim(),
      imageKey: input.capturedTaskIds.includes(taskId) ? projectImageKey(input.projectId, taskId) : null,
    })),
  };
}
