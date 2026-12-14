import { getLab, PROVIDER_NAMES } from "./catalog";
import type { CompletedProject, LabId, ProjectResource, ProjectWriteUp, Provider } from "./types";

export interface LabTask {
  id: string;
  title: string;
  detail: string;
  done: boolean;
  hint: string | null;
}

export interface ProjectDocumentation {
  rationale: string;
  writeUp?: ProjectWriteUp;
}

export function projectId(labId: LabId, provider: Provider): string {
  return `${labId}-${provider}`;
}

/** Builds the saved project for any lab from the catalog plus what the learner built. */
export function buildLabProject(input: {
  labId: LabId;
  provider: Provider;
  completedAt: string;
  resources: ProjectResource[];
  documentation: ProjectDocumentation;
}): CompletedProject {
  const lab = getLab(input.labId);
  const content = lab.providers[input.provider];
  return {
    id: projectId(input.labId, input.provider),
    labId: lab.id,
    labNumber: lab.number,
    labTitle: lab.title,
    provider: input.provider,
    providerName: PROVIDER_NAMES[input.provider],
    serviceName: content.service,
    projectTitle: content.projectTitle,
    completedAt: input.completedAt,
    rationale: input.documentation.rationale.trim(),
    resources: input.resources,
    examTopics: [...content.examTopics],
    writeUp: input.documentation.writeUp,
  };
}

/** Throws when a project is built before every task is done. */
export function assertTasksDone(tasks: LabTask[]): void {
  if (!tasks.every((task) => task.done)) {
    throw new Error("Finish every lab task before creating the project.");
  }
}
