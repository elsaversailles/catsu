"use client";

import Autosuggest from "@cloudscape-design/components/autosuggest";
import { useState } from "react";
import { findService, searchServices, type CloudService } from "@/lib/cloud/services";

/**
 * The console's search bar. It finds services by name, short name or
 * feature. Services outside the lab are listed but can't be opened.
 * The wrapper carries the tour anchors: the spotlight points at it, and the
 * results open inside it so they stay clickable during the tour.
 */
export function AwsServiceSearch({ allowed, onOpen }: { allowed: string[]; onOpen: (service: CloudService) => void }) {
  const [value, setValue] = useState("");
  const results = searchServices("aws", value).slice(0, 8);

  return (
    <div data-tour="service-search" className="aws-search">
      <Autosuggest
        value={value}
        onChange={({ detail }) => setValue(detail.value)}
        onSelect={({ detail }) => {
          const service = detail.value ? findService("aws", detail.value) : undefined;
          if (!service) {
            return;
          }
          onOpen(service);
          setValue(allowed.includes(service.id) ? "" : value);
        }}
        options={results.map((service) => ({
          value: service.id,
          label: service.name,
          description: service.description,
          iconUrl: service.icon,
          iconAriaLabel: "",
          labelTag: allowed.includes(service.id) ? undefined : "Not in this lab",
        }))}
        filteringType="manual"
        placeholder="Search"
        ariaLabel="Search services"
        i18nStrings={{ enteredTextLabel: (text) => `Search for "${text}"` }}
        empty={value.trim() ? "No services match" : undefined}
        hideEnteredTextOption
      />
    </div>
  );
}
