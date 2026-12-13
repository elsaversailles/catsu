import type { ProjectWriteUp, Provider } from "./types";

export const MIN_ANSWER_LENGTH = 20;

export interface TaskQuestion {
  heading: string;
  question: string;
  placeholder: string;
}

export type ReflectionKey = "intro" | "hardest" | "rewarding";
export type Reflection = Record<ReflectionKey, string>;

export const REFLECTION_QUESTIONS: Array<{ key: ReflectionKey; heading: string; question: string; placeholder: string }> = [
  {
    key: "intro",
    heading: "Introducing the project",
    question: "In your own words, what did you build in this project, and why?",
    placeholder: "In this project, I hosted a website...",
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

export const TASK_QUESTIONS: Record<Provider, Record<string, TaskQuestion>> = {
  aws: {
    "create-bucket": {
      heading: "Creating an S3 bucket",
      question: "What is Amazon S3, and why must bucket names be unique across every account?",
      placeholder: "Amazon S3 is...",
    },
    "upload-index": {
      heading: "Uploading my website file",
      question: "Why did you choose the Standard storage class for index.html?",
      placeholder: "I chose Standard because...",
    },
    "website-hosting": {
      heading: "Turning on static website hosting",
      question: "What does turning on static website hosting change about the bucket?",
      placeholder: "Static website hosting lets...",
    },
    "block-public-access": {
      heading: "Handling Block Public Access",
      question: "Why is Block Public Access on by default, and why is it OK to turn it off for this bucket?",
      placeholder: "Block Public Access is on by default because...",
    },
    "bucket-policy": {
      heading: "Writing a bucket policy",
      question: "What does your bucket policy allow, and why does it grant only s3:GetObject?",
      placeholder: "My policy lets anyone...",
    },
    "visit-site": {
      heading: "Testing my website",
      question: "What happened when you opened the website endpoint? If you hit an error first, what fixed it?",
      placeholder: "When I opened the endpoint...",
    },
  },
  azure: {
    "create-account": {
      heading: "Creating a storage account",
      question: "What is a resource group, and which redundancy option did you choose and why?",
      placeholder: "A resource group is...",
    },
    "static-website": {
      heading: "Turning on the static website",
      question: "What happened when you turned on the static website, and what is the $web container for?",
      placeholder: "When I turned it on, Azure...",
    },
    "upload-index": {
      heading: "Uploading my website file",
      question: "Why did you choose the Hot access tier for index.html?",
      placeholder: "I chose Hot because...",
    },
    "visit-site": {
      heading: "Testing my website",
      question: "What happened when you opened the primary endpoint? If you hit an error first, what fixed it?",
      placeholder: "When I opened the endpoint...",
    },
    "compare-blob-url": {
      heading: "Comparing the blob URL",
      question: "Why is the blob URL blocked while the website still loads?",
      placeholder: "The blob URL is blocked because...",
    },
  },
};

export const LAB_TOOLS: Record<Provider, { services: string[]; concepts: string[] }> = {
  aws: {
    services: ["Amazon S3"],
    concepts: [
      "Object storage and buckets",
      "Storage classes",
      "Static website hosting",
      "Block Public Access",
      "Bucket policies and least privilege",
    ],
  },
  azure: {
    services: ["Azure Blob Storage"],
    concepts: [
      "Resource groups",
      "Storage accounts and redundancy",
      "Access tiers",
      "Static website hosting and the $web container",
      "Anonymous access",
    ],
  },
};

/** The task whose answer explains the storage choice shown on the project page. */
export const RATIONALE_TASK = "upload-index";

export function isAnswerValid(value: string | undefined): boolean {
  return (value ?? "").trim().length >= MIN_ANSWER_LENGTH;
}

export function draftImageKey(provider: Provider, taskId: string): string {
  return `draft:${provider}:${taskId}`;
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
  provider: Provider;
  projectId: string;
  taskIds: string[];
  answers: Record<string, string>;
  reflection: Reflection;
  minutes: number;
  capturedTaskIds: string[];
}): ProjectWriteUp {
  const questions = TASK_QUESTIONS[input.provider];
  return {
    intro: input.reflection.intro.trim(),
    hardest: input.reflection.hardest.trim(),
    rewarding: input.reflection.rewarding.trim(),
    minutes: input.minutes,
    services: [...LAB_TOOLS[input.provider].services],
    concepts: [...LAB_TOOLS[input.provider].concepts],
    sections: input.taskIds.map((taskId) => ({
      taskId,
      heading: questions[taskId]?.heading ?? taskId,
      question: questions[taskId]?.question ?? "",
      answer: (input.answers[taskId] ?? "").trim(),
      imageKey: input.capturedTaskIds.includes(taskId) ? projectImageKey(input.projectId, taskId) : null,
    })),
  };
}
