"use client";

import { Button } from "./ui";
import { CheckIcon } from "./icons";

export interface GuideTask {
  id: string;
  title: string;
  detail: string;
  done: boolean;
  hint: string | null;
}

export function LabGuide({
  rationaleLabel,
  tasks,
  rationale,
  onRationaleChange,
  onFinish,
  finished,
}: {
  rationaleLabel: string;
  tasks: GuideTask[];
  rationale: string;
  onRationaleChange: (value: string) => void;
  onFinish: () => void;
  finished: boolean;
}) {
  const doneCount = tasks.filter((task) => task.done).length;
  const currentIndex = tasks.findIndex((task) => !task.done);
  const allDone = currentIndex === -1;
  const progress = Math.round((doneCount / tasks.length) * 100);

  return (
    <div className="px-5 py-5">
      <p className="text-[11.5px] font-semibold uppercase tracking-wide text-[#2453d4]">
        Lab 1 · Simulated
      </p>
      <h2 className="mt-1 text-[18px] font-semibold leading-6 tracking-tight">
        Host a static website
      </h2>
      <p className="mt-1.5 text-[12.5px] leading-5 text-[#4b607a]">
        Use the console on the left. Tasks check themselves as you work.
      </p>

      <div className="mt-4 flex items-center justify-between text-[12px] font-medium text-[#536780]">
        <span>
          {doneCount} of {tasks.length} tasks complete
        </span>
        <span>{progress}%</span>
      </div>
      <div
        role="progressbar"
        aria-label="Lab progress"
        aria-valuemin={0}
        aria-valuemax={tasks.length}
        aria-valuenow={doneCount}
        className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-[#e3eafb]"
      >
        <div
          className="h-full rounded-full bg-[#2453d4] transition-all"
          style={{ width: `${progress}%` }}
        />
      </div>

      <ol className="mt-5 space-y-2">
        {tasks.map((task, index) => {
          const current = index === currentIndex;
          return (
            <li
              key={task.id}
              aria-current={current ? "step" : undefined}
              className={`rounded-lg border px-3 py-2.5 ${
                current
                  ? "border-[#2453d4]/40 bg-[#edf3ff]"
                  : "border-transparent"
              }`}
            >
              <div className="flex items-start gap-2.5">
                <span
                  aria-hidden="true"
                  className={`mt-0.5 grid size-5 shrink-0 place-items-center rounded-full text-[11px] font-semibold ${
                    task.done
                      ? "bg-[#007048] text-white"
                      : current
                        ? "border border-[#2453d4] bg-white text-[#2453d4]"
                        : "border border-[#bfd0e7] text-[#8b98aa]"
                  }`}
                >
                  {task.done ? <CheckIcon width={12} height={12} strokeWidth={2.6} /> : index + 1}
                </span>
                <div className="min-w-0">
                  <p
                    className={`text-[13px] font-semibold leading-5 ${
                      task.done ? "text-[#536780]" : "text-[#142d4e]"
                    }`}
                  >
                    {task.title}
                    <span className="sr-only">{task.done ? " (done)" : " (to do)"}</span>
                  </p>
                  {current && (
                    <p className="mt-1 text-[12.5px] leading-5 text-[#334a68]">
                      {task.detail}
                    </p>
                  )}
                  {task.hint && !task.done && (
                    <p className="mt-1.5 rounded-md bg-[#fff2e4] px-2 py-1.5 text-[12px] leading-5 text-[#80481b]">
                      {task.hint}
                    </p>
                  )}
                </div>
              </div>
            </li>
          );
        })}
      </ol>

      <div className="mt-5 border-t border-[#d7e2f2] pt-4">
        <label htmlFor="lab-rationale" className="block text-[13px] font-semibold">
          {rationaleLabel}
        </label>
        <textarea
          id="lab-rationale"
          value={rationale}
          onChange={(event) => onRationaleChange(event.target.value)}
          rows={4}
          disabled={finished}
          placeholder="People visit the site every day, so..."
          className="mt-1.5 block w-full rounded-md border border-[#8e8e97] bg-white px-2.5 py-2 text-[13px] leading-5 outline-none focus:border-[#2453d4] focus:ring-2 focus:ring-[#2453d4]/20 disabled:bg-[#f5f7fb]"
        />
        <p className="mt-1 text-[12px] text-[#536780]">
          {rationale.trim().length}/20 characters minimum. It appears on your
          project page.
        </p>
        <Button
          variant="primary"
          className="mt-4 w-full"
          disabled={!allDone || finished}
          onClick={onFinish}
        >
          {finished ? "Project saved" : "Finish lab and create project"}
        </Button>
        {!allDone && (
          <p className="mt-2 text-center text-[12px] text-[#536780]">
            Complete every task to finish.
          </p>
        )}
      </div>
    </div>
  );
}
