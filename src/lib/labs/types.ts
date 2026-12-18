export type Provider = "aws" | "azure";

export type LabId =
  | "static-website"
  | "secure-account"
  | "budget-alerts"
  | "nosql-database"
  | "virtual-server"
  | "high-availability"
  | "serverless-api"
  | "file-pipeline"
  | "three-tier-app"
  | "container-cicd"
  | "incident-response"
  | "multi-region-app"
  | "streaming-analytics"
  | "kubernetes-microservices"
  | "landing-zone"
  | "saga-orchestration";

export interface TaskQuestion {
  heading: string;
  question: string;
  placeholder: string;
}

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
  /** Static website labs only: the bucket or storage account and the page it serves. */
  containerName?: string;
  siteTitle?: string;
  tagline?: string;
  siteUrl?: string;
  tier?: string;
  /** The learner's answer that explains the lab's key decision. */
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
