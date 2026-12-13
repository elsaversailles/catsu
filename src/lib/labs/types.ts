export type Provider = "aws" | "azure";

export interface ProjectResource {
  label: string;
  value: string;
}

export interface CompletedProject {
  id: string;
  labId: string;
  labNumber: number;
  labTitle: string;
  provider: Provider;
  providerName: string;
  serviceName: string;
  projectTitle: string;
  completedAt: string;
  containerName: string;
  siteTitle: string;
  tagline: string;
  siteUrl: string;
  tier: string;
  rationale: string;
  resources: ProjectResource[];
  examTopics: string[];
  /** NextWork-style documentation. Missing on projects saved before write-ups existed. */
  writeUp?: ProjectWriteUp;
}

export interface WriteUpSection {
  taskId: string;
  heading: string;
  question: string;
  answer: string;
  /** Key of the screenshot in the image store, or null when none was captured. */
  imageKey: string | null;
}

export interface ProjectWriteUp {
  intro: string;
  hardest: string;
  rewarding: string;
  minutes: number;
  services: string[];
  concepts: string[];
  sections: WriteUpSection[];
}

export interface PortfolioProfile {
  displayName: string;
  headline: string;
}

export interface PortfolioData {
  version: 1;
  profile: PortfolioProfile;
  projects: CompletedProject[];
}
