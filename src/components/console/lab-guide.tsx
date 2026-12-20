"use client";

import { useState, type ReactNode } from "react";
import {
  guideFocus,
  isAnswerValid,
  MIN_ANSWER_LENGTH,
  REFLECTION_QUESTIONS,
  type Reflection,
  type ReflectionKey,
  type TaskQuestion,
} from "@/lib/labs/write-up";
import { parseGuideText } from "@/lib/labs/guide-text";
import { CheckIcon } from "./icons";
import { Button } from "./ui";

export interface GuideTask {
  id: string;
  title: string;
  detail: string;
  done: boolean;
  hint: string | null;
}

/** Guide text with its dynamic parts (see `dyn`) in bold. */
export function GuideText({ text }: { text: string }) {
  return (
    <>
      {parseGuideText(text).map((part, index) =>
        part.bold ? <strong key={index} className="font-semibold">{part.text}</strong> : <span key={index}>{part.text}</span>,
      )}
    </>
  );
}

const textareaClass =
  "mt-1.5 block w-full rounded-md border border-[#8e8e97] bg-white px-2.5 py-2 text-[13px] leading-5 outline-none focus:border-[#2453d4] focus:ring-2 focus:ring-[#2453d4]/20 disabled:bg-[#f5f7fb]";

function CharacterCount({ value }: { value: string }) {
  const length = value.trim().length;
  return (
    <p className={`mt-1 text-[12px] ${length >= MIN_ANSWER_LENGTH ? "text-[#007048]" : "text-[#536780]"}`}>
      {length}/{MIN_ANSWER_LENGTH} characters minimum. This goes into your project PDF.
    </p>
  );
}

function AnswerForm({
  taskId,
  question,
  initial,
  submitLabel,
  onSave,
  onCancel,
}: {
  taskId: string;
  question: TaskQuestion;
  initial: string;
  submitLabel: string;
  onSave: (text: string) => void;
  onCancel?: () => void;
}) {
  const [text, setText] = useState(initial);
  const id = `answer-${taskId}`;
  return (
    <form
      className="mt-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (isAnswerValid(text)) {
          onSave(text);
        }
      }}
    >
      <label htmlFor={id} className="block text-[12.5px] font-semibold leading-5 text-[#142d4e]">
        {question.question}
      </label>
      <textarea
        id={id}
        value={text}
        onChange={(event) => setText(event.target.value)}
        rows={4}
        placeholder={question.placeholder}
        className={textareaClass}
      />
      <CharacterCount value={text} />
      <div className="mt-2 flex gap-2">
        <Button type="submit" variant="primary" disabled={!isAnswerValid(text)}>
          {submitLabel}
        </Button>
        {onCancel && (
          <Button variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
        )}
      </div>
    </form>
  );
}

export function LabGuide({
  labNumber = 1,
  labTitle = "Host a static website",
  notice,
  saveStatus,
  onStartOver,
  onShowMe,
  taskExtras,
  tasks,
  questions,
  answers,
  onAnswer,
  reflection,
  onReflectionChange,
  canFinish,
  onFinish,
  finishing,
  finished,
}: {
  labNumber?: number;
  labTitle?: string;
  /** Shown above the tasks, like directions to the lab's service. */
  notice?: ReactNode;
  /** Whether progress is saved, shown under the notice. Brings its own spacing. */
  saveStatus?: ReactNode;
  /** Deletes this lab's saved progress and starts again. Shown only when given. */
  onStartOver?: () => void;
  /** Spotlights where the current task starts. */
  onShowMe?: (task: GuideTask) => void;
  /** Extra controls for a task, by task id, such as a button that opens a simulated phone. Shown while the task is current. */
  taskExtras?: Record<string, ReactNode>;
  tasks: GuideTask[];
  questions: Record<string, TaskQuestion>;
  answers: Record<string, string>;
  onAnswer: (taskId: string, text: string) => void;
  reflection: Reflection;
  onReflectionChange: (key: ReflectionKey, text: string) => void;
  canFinish: boolean;
  onFinish: () => void;
  finishing: boolean;
  finished: boolean;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  const [confirmingStartOver, setConfirmingStartOver] = useState(false);
  const focus = guideFocus(tasks, answers);
  const focusIndex = focus.kind === "reflection" ? tasks.length : focus.index;
  const completeCount = tasks.filter((task) => task.done && isAnswerValid(answers[task.id])).length;
  const progress = Math.round((completeCount / tasks.length) * 100);
  const total = tasks.length;

  return (
    <div className="px-5 py-5">
      <p className="text-[11.5px] font-semibold uppercase tracking-wide text-[#2453d4]">Lab {labNumber} · Simulated</p>
      <h2 className="mt-1 text-[18px] font-semibold leading-6 tracking-tight">{labTitle}</h2>
      <p className="mt-1.5 text-[12.5px] leading-5 text-[#4b607a]">
        Use the console on the left. When you finish a task, answer its question to move on. Your answers and
        screenshots become your project PDF.
      </p>
      {notice && <div className="mt-4">{notice}</div>}
      {saveStatus}

      <div className="mt-4 flex items-center justify-between text-[12px] font-medium text-[#536780]">
        <span>
          {completeCount} of {tasks.length} tasks complete
        </span>
        <span>{progress}%</span>
      </div>
      <div
        role="progressbar"
        aria-label="Lab progress"
        aria-valuemin={0}
        aria-valuemax={tasks.length}
        aria-valuenow={completeCount}
        className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-[#e3eafb]"
      >
        <div className="h-full rounded-full bg-[#2453d4] transition-all" style={{ width: `${progress}%` }} />
      </div>

      <ol className="mt-5 space-y-2">
        {tasks.map((task, index) => {
          const question = questions[task.id];
          const answered = isAnswerValid(answers[task.id]);
          const isFocus = index === focusIndex;
          const before = index < focusIndex;
          const awaitingAnswer = isFocus && focus.kind === "answer";
          const showCheck = task.done && (answered || awaitingAnswer);
          const unlocks = index + 1 < total ? `step ${index + 2}` : "the project reflection";

          return (
            <li
              key={task.id}
              aria-current={isFocus ? "step" : undefined}
              className={`rounded-lg border px-3 py-2.5 ${
                isFocus ? "border-[#2453d4]/40 bg-[#edf3ff]" : "border-transparent"
              }`}
            >
              <div className="flex items-start gap-2.5">
                <span
                  aria-hidden="true"
                  className={`mt-0.5 grid size-5 shrink-0 place-items-center rounded-full text-[11px] font-semibold ${
                    showCheck
                      ? "bg-[#007048] text-white"
                      : isFocus
                        ? "border border-[#2453d4] bg-white text-[#2453d4]"
                        : "border border-[#bfd0e7] text-[#8b98aa]"
                  }`}
                >
                  {showCheck ? <CheckIcon width={12} height={12} strokeWidth={2.6} /> : index + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <p
                    className={`text-[13px] font-semibold leading-5 ${
                      before ? "text-[#536780]" : isFocus ? "text-[#142d4e]" : "text-[#8b98aa]"
                    }`}
                  >
                    {task.title}
                    <span className="sr-only">
                      {before ? " (done)" : awaitingAnswer ? " (done, answer the question)" : isFocus ? " (to do)" : " (locked)"}
                    </span>
                  </p>

                  {isFocus && (
                    <p className="mt-0.5 text-[11.5px] font-semibold uppercase tracking-wide text-[#2453d4]">
                      Step {index + 1} of {total}
                    </p>
                  )}

                  {isFocus && focus.kind === "task" && (
                    <>
                      <p className="mt-1 text-[12.5px] leading-5 text-[#334a68]">{task.detail}</p>
                      {task.hint && (
                        <p data-guide-hint className="mt-1.5 rounded-md bg-[#fff2e4] px-2 py-1.5 text-[12px] leading-5 text-[#80481b]">
                          <GuideText text={task.hint} />
                        </p>
                      )}
                      <p className="mt-1.5 text-[12px] font-semibold leading-5 text-[#536780]">
                        Finish this step to unlock {unlocks}. You can't move on until it's done.
                      </p>
                      {(onShowMe || taskExtras?.[task.id]) && (
                        <div className="mt-2 flex flex-wrap items-center gap-2">
                          {onShowMe && (
                            <button
                              type="button"
                              onClick={() => onShowMe(task)}
                              className="inline-flex items-center gap-1.5 rounded-full border border-[#bfd0e7] bg-white px-2.5 py-1 text-[12px] font-semibold text-[#2453d4] hover:border-[#2453d4]"
                            >
                              <span aria-hidden="true" className="size-1.5 rounded-full bg-[#2453d4]" />
                              Show me where
                            </button>
                          )}
                          {taskExtras?.[task.id]}
                        </div>
                      )}
                    </>
                  )}

                  {awaitingAnswer && question && (
                    <>
                      <p className="mt-1 text-[12px] font-semibold text-[#007048]">Step {index + 1} is done. Answer this question to unlock {unlocks}.</p>
                      {/* Still here so a tool left open, like the phone, can be put away. */}
                      {taskExtras?.[task.id] && <div className="mt-2">{taskExtras[task.id]}</div>}
                      <AnswerForm
                        key={task.id}
                        taskId={task.id}
                        question={question}
                        initial={answers[task.id] ?? ""}
                        submitLabel="Save answer and continue"
                        onSave={(text) => onAnswer(task.id, text)}
                      />
                    </>
                  )}

                  {!isFocus && !before && (
                    <p className="mt-0.5 text-[11.5px] text-[#8b98aa]">
                      {task.done
                        ? `Done. Locked until step ${focusIndex + 1} is finished and answered.`
                        : `Locked. Finish and answer step ${focusIndex + 1} first.`}
                    </p>
                  )}

                  {before && question && !finished && (
                    editing === task.id ? (
                      <AnswerForm
                        taskId={task.id}
                        question={question}
                        initial={answers[task.id] ?? ""}
                        submitLabel="Save answer"
                        onSave={(text) => {
                          onAnswer(task.id, text);
                          setEditing(null);
                        }}
                        onCancel={() => setEditing(null)}
                      />
                    ) : (
                      <button
                        type="button"
                        onClick={() => setEditing(task.id)}
                        aria-label={`Edit answer for ${task.title}`}
                        className="mt-0.5 text-[12px] font-semibold text-[#2453d4] hover:underline"
                      >
                        Edit answer
                      </button>
                    )
                  )}
                </div>
              </div>
            </li>
          );
        })}
      </ol>

      {onStartOver && (
        <div className="mt-3">
          {confirmingStartOver ? (
            <div className="rounded-lg border border-[#d7e2f2] px-3 py-2.5">
              <p className="text-[12.5px] leading-5 text-[#334a68]">
                Start this lab again? Your resources, answers and reflection for this lab are deleted. Finished
                projects in your portfolio are kept.
              </p>
              <div className="mt-2 flex gap-2">
                <Button variant="primary" onClick={onStartOver}>
                  Yes, start over
                </Button>
                <Button variant="ghost" onClick={() => setConfirmingStartOver(false)}>
                  Cancel
                </Button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmingStartOver(true)}
              className="text-[12px] font-semibold text-[#2453d4] hover:underline"
            >
              Start over
            </button>
          )}
        </div>
      )}

      <div className="mt-5 border-t border-[#d7e2f2] pt-4">
        <h3 className="text-[14px] font-semibold">Project reflection</h3>
        {focus.kind === "reflection" ? (
          <div className="mt-3 space-y-4">
            {REFLECTION_QUESTIONS.map((item) => (
              <div key={item.key}>
                <label htmlFor={`reflection-${item.key}`} className="block text-[12.5px] font-semibold leading-5">
                  {item.question}
                </label>
                <textarea
                  id={`reflection-${item.key}`}
                  value={reflection[item.key]}
                  onChange={(event) => onReflectionChange(item.key, event.target.value)}
                  rows={3}
                  disabled={finished}
                  placeholder={item.placeholder}
                  className={textareaClass}
                />
                <CharacterCount value={reflection[item.key]} />
              </div>
            ))}
          </div>
        ) : (
          <p className="mt-1 text-[12.5px] leading-5 text-[#536780]">
            Unlocks after every task is done and answered.
          </p>
        )}
        <Button variant="primary" className="mt-4 w-full" disabled={!canFinish || finishing || finished} onClick={onFinish}>
          {finished ? "Project saved" : finishing ? "Saving your project..." : "Finish lab and create project"}
        </Button>
        {!canFinish && !finished && (
          <p className="mt-2 text-center text-[12px] text-[#536780]">Answer every question to finish.</p>
        )}
      </div>
    </div>
  );
}
