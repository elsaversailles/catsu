import type { CompletedProject, PortfolioProfile } from "@/lib/labs/types";
import type { LabSnapshot } from "@/lib/progress/lab-snapshot";

export interface RemotePortfolio {
  profile: PortfolioProfile | null;
  projects: CompletedProject[];
}

const jsonHeaders = { "Content-Type": "application/json" };

async function send(path: string, method: string, body?: unknown, keepalive = false): Promise<Response | null> {
  try {
    const response = await fetch(path, {
      method,
      headers: body === undefined ? undefined : jsonHeaders,
      body: body === undefined ? undefined : JSON.stringify(body),
      keepalive,
    });
    return response.ok ? response : null;
  } catch {
    return null;
  }
}

export async function fetchPortfolio(): Promise<RemotePortfolio | null> {
  const response = await send("/api/portfolio", "GET");
  return response ? ((await response.json()) as RemotePortfolio) : null;
}

export async function putProfile(profile: PortfolioProfile, keepalive = false): Promise<boolean> {
  return (await send("/api/portfolio/profile", "PUT", profile, keepalive)) !== null;
}

export async function putProject(project: CompletedProject): Promise<boolean> {
  return (await send(`/api/portfolio/projects/${encodeURIComponent(project.id)}`, "PUT", project)) !== null;
}

export async function deleteRemotePortfolio(): Promise<boolean> {
  return (await send("/api/portfolio", "DELETE")) !== null;
}

export interface ImportPayload {
  profile?: PortfolioProfile;
  projects: CompletedProject[];
  labs: LabSnapshot[];
}

export async function importPortfolio(payload: ImportPayload): Promise<boolean> {
  return (await send("/api/portfolio/import", "POST", payload)) !== null;
}