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
