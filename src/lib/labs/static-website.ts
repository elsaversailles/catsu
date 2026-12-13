import type { Provider } from "./types";

export const STATIC_WEBSITE_LAB = {
  id: "static-website",
  number: 1,
  title: "Host a static website",
  subtitle: "Publish a one-page site from object storage.",
  duration: "About 30 minutes",
} as const;

const NAME_PATTERNS: Record<Provider, RegExp> = {
  aws: /^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/,
  azure: /^[a-z0-9]{3,24}$/,
};

/** S3 bucket names and Azure storage account names. */
export function isContainerNameValid(provider: Provider, value: string): boolean {
  const name = value.trim();
  if (!NAME_PATTERNS[provider].test(name)) {
    return false;
  }
  if (provider === "aws") {
    return !name.includes("..") && !name.includes(".-") && !name.includes("-.");
  }
  return true;
}
