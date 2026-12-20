import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import type { Reflection } from "@/lib/labs/write-up";
import { dyn } from "@/lib/labs/guide-text";
import { LabGuide, type GuideTask } from "./lab-guide";

const questions = {
  one: { heading: "One", question: "What did step one teach you?", placeholder: "" },
  two: { heading: "Two", question: "What did step two teach you?", placeholder: "" },
};

function Harness({ tasks }: { tasks: GuideTask[] }) {
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [reflection, setReflection] = useState<Reflection>({ intro: "", hardest: "", rewarding: "" });
  return (
    <LabGuide
      tasks={tasks}
      questions={questions}
      answers={answers}
      onAnswer={(id, text) => setAnswers((current) => ({ ...current, [id]: text }))}
      reflection={reflection}
      onReflectionChange={(key, text) => setReflection((current) => ({ ...current, [key]: text }))}
      canFinish={false}
      onFinish={() => {}}
      finishing={false}
      finished={false}
    />
  );
}

const task = (id: string, done: boolean): GuideTask => ({
  id,
  title: `Task ${id}`,
  detail: `Instructions for ${id}`,
  done,
  hint: null,
});

describe("LabGuide", () => {
  it("asks each finished task's question before showing the next task", async () => {
    const user = userEvent.setup();
    render(<Harness tasks={[task("one", true), task("two", false)]} />);

    expect(screen.getByLabelText("What did step one teach you?")).toBeInTheDocument();
    expect(screen.queryByText("Instructions for two")).not.toBeInTheDocument();

    const save = screen.getByRole("button", { name: "Save answer and continue" });
    await user.type(screen.getByLabelText("What did step one teach you?"), "Too short");
    expect(save).toBeDisabled();

    await user.type(screen.getByLabelText("What did step one teach you?"), " but now it is long enough.");
    await user.click(save);

    expect(screen.getByText("Instructions for two")).toBeInTheDocument();
    expect(screen.getByText(/1 of 2 tasks complete/)).toBeInTheDocument();
    expect(screen.getByText(/Unlocks after every task is done and answered/)).toBeInTheDocument();
  });

  it("says which step the learner is on and what is locked until it is finished", () => {
    render(<Harness tasks={[task("one", false), task("two", false)]} />);

    expect(screen.getByText("Step 1 of 2")).toBeInTheDocument();
    expect(screen.getByText(/Finish this step to unlock step 2/)).toBeInTheDocument();
    expect(screen.getByText("Locked. Finish and answer step 1 first.")).toBeInTheDocument();
    expect(screen.queryByText("Instructions for two")).not.toBeInTheDocument();
  });

  it("names the next unlock while a finished step awaits its answer", () => {
    render(<Harness tasks={[task("one", true), task("two", false)]} />);

    expect(screen.getByText("Step 1 is done. Answer this question to unlock step 2.")).toBeInTheDocument();
    expect(screen.getByText("Locked. Finish and answer step 1 first.")).toBeInTheDocument();
  });

  it("points the last step at the project reflection", () => {
    render(<Harness tasks={[task("one", true)]} />);
    expect(screen.getByText("Step 1 is done. Answer this question to unlock the project reflection.")).toBeInTheDocument();
  });

  it("shows the dynamic parts of a hint in bold", () => {
    render(<Harness tasks={[{ ...task("one", false), hint: `Still to test: ${dyn("GET /a")}.` }]} />);
    const bold = screen.getByText("GET /a");
    expect(bold.tagName).toBe("STRONG");
    expect(screen.queryByText(/\*\*/)).not.toBeInTheDocument();
  });

  it("keeps answers editable after moving on", async () => {
    const user = userEvent.setup();
    render(<Harness tasks={[task("one", true), task("two", true)]} />);

    await user.type(screen.getByLabelText("What did step one teach you?"), "An answer that is long enough.");
    await user.click(screen.getByRole("button", { name: "Save answer and continue" }));
    expect(screen.getByLabelText("What did step two teach you?")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Edit answer for Task one/ }));
    expect(screen.getByLabelText("What did step one teach you?")).toHaveValue("An answer that is long enough.");
  });
});
