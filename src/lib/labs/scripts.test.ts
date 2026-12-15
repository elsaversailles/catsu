import { describe, expect, it } from "vitest";
import { findService, searchServices } from "@/lib/cloud/services";
import { LABS } from "./catalog";
import { consoleHref, getLabScript } from "./scripts";

const versions = LABS.flatMap((lab) => (["aws", "azure"] as const).map((provider) => ({ lab, provider })));

describe("lab scripts", () => {
  it.each(versions)("$lab.id on $provider allows real services and has a spot for every task", ({ lab, provider }) => {
    const script = getLabScript(lab.id, provider);
    for (const id of script.services) {
      expect(findService(provider, id), id).toBeDefined();
    }
    expect(Object.keys(script.spots).sort()).toEqual(Object.keys(lab.providers[provider].questions).sort());
  });

  it.each(versions)("$lab.id on $provider: the search hint finds the main service", ({ lab, provider }) => {
    const script = getLabScript(lab.id, provider);
    const allowed = searchServices(provider, script.searchHint).filter((service) => script.services.includes(service.id));
    expect(allowed[0]?.id).toBe(script.services[0]);
  });

  it("links every lab to the unified console", () => {
    for (const { lab, provider } of versions) {
      expect(lab.providers[provider].consoleHref).toBe(consoleHref(lab.id, provider));
    }
  });
});
