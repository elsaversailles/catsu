import { describe, expect, it } from "vitest";
import {
  buildWriteUp,
  elapsedMinutes,
  guideFocus,
  isWriteUpComplete,
  projectImageKey,
  taskQuestions,
} from "./write-up";

const answer = "This is a long enough answer for the check.";
const reflection = { intro: answer, hardest: answer, rewarding: answer };

describe("guideFocus", () => {
  it("points at the first unfinished task", () => {
    expect(guideFocus([{ id: "a", done: false }, { id: "b", done: false }], {})).toEqual({ kind: "task", index: 0 });
  });

  it("holds on a finished task until its question is answered", () => {
    const tasks = [
      { id: "a", done: true },
      { id: "b", done: true },
    ];
    expect(guideFocus(tasks, {})).toEqual({ kind: "answer", index: 0 });
    expect(guideFocus(tasks, { a: "too short" })).toEqual({ kind: "answer", index: 0 });
    expect(guideFocus(tasks, { a: answer })).toEqual({ kind: "answer", index: 1 });
    expect(guideFocus(tasks, { a: answer, b: answer })).toEqual({ kind: "reflection" });
  });

  it("goes back to a task that becomes unfinished again", () => {
    const tasks = [
      { id: "a", done: true },
      { id: "b", done: false },
    ];
    expect(guideFocus(tasks, { a: answer, b: answer })).toEqual({ kind: "task", index: 1 });
  });
});

describe("isWriteUpComplete", () => {
  const tasks = [{ id: "a", done: true }];

  it("needs every answer and every reflection question", () => {
    expect(isWriteUpComplete(tasks, {}, reflection)).toBe(false);
    expect(isWriteUpComplete(tasks, { a: answer }, { ...reflection, hardest: "" })).toBe(false);
    expect(isWriteUpComplete(tasks, { a: answer }, reflection)).toBe(true);
  });
});

describe("buildWriteUp", () => {
  it("pairs each task's question and answer with its screenshot", () => {
    const taskIds = Object.keys(taskQuestions("static-website", "aws"));
    const writeUp = buildWriteUp({
      labId: "static-website",
      provider: "aws",
      projectId: "static-website-aws",
      taskIds,
      answers: Object.fromEntries(taskIds.map((id) => [id, `  ${answer}  `])),
      reflection,
      minutes: 24,
      capturedTaskIds: ["create-bucket"],
    });

    expect(writeUp.sections).toHaveLength(6);
    expect(writeUp.sections[0]).toEqual({
      taskId: "create-bucket",
      heading: "Creating an S3 bucket",
      question: taskQuestions("static-website", "aws")["create-bucket"].question,
      answer,
      imageKey: projectImageKey("static-website-aws", "create-bucket"),
    });
    expect(writeUp.sections[1].imageKey).toBeNull();
    expect(writeUp).toMatchObject({ minutes: 24, services: ["Amazon S3"] });
  });
});

describe("elapsedMinutes", () => {
  it("rounds to whole minutes and never reports zero", () => {
    expect(elapsedMinutes(0, 10_000)).toBe(1);
    expect(elapsedMinutes(0, 25 * 60_000 + 20_000)).toBe(25);
  });
});
