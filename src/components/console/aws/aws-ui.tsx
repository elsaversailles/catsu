"use client";

/**
 * Small Cloudscape building blocks the AWS consoles share. Everything else
 * comes straight from @cloudscape-design/components.
 */

import BreadcrumbGroup from "@cloudscape-design/components/breadcrumb-group";
import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import FormField from "@cloudscape-design/components/form-field";
import Input from "@cloudscape-design/components/input";
import KeyValuePairs from "@cloudscape-design/components/key-value-pairs";
import LineChart from "@cloudscape-design/components/line-chart";
import Modal from "@cloudscape-design/components/modal";
import SpaceBetween from "@cloudscape-design/components/space-between";
import StatusIndicator, { type StatusIndicatorProps } from "@cloudscape-design/components/status-indicator";
import { useState, type ReactNode } from "react";
import { SitePreview } from "@/components/site-preview";
import type { StatusTone } from "../kit";

/** Title for controls that exist in the real console but not in this lab. */
export const NOT_IN_LAB = "Not part of this lab";

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/** Breadcrumbs whose links run a callback instead of navigating. The last item is the current page. */
export function Crumbs({ items }: { items: Array<{ label: string; onClick?: () => void }> }) {
  return (
    <BreadcrumbGroup
      ariaLabel="Breadcrumbs"
      items={items.map((item, index) => ({ text: item.label, href: `#crumb-${index}` }))}
      onFollow={(event) => {
        event.preventDefault();
        const index = Number(event.detail.href.replace("#crumb-", ""));
        items[index]?.onClick?.();
      }}
    />
  );
}

const STATUS_TYPE: Record<StatusTone, StatusIndicatorProps.Type> = {
  ok: "success",
  pending: "pending",
  stopped: "stopped",
  error: "error",
  neutral: "info",
};

/** Cloudscape's status indicator, from the tones the simulators use. */
export function Status({ tone, children }: { tone: StatusTone; children: ReactNode }) {
  return <StatusIndicator type={STATUS_TYPE[tone]}>{children}</StatusIndicator>;
}

/** Key/value details, like a resource's "Details" container. */
export function Details({ items, columns = 3 }: { items: Array<{ label: string; value: ReactNode }>; columns?: 1 | 2 | 3 | 4 }) {
  return <KeyValuePairs columns={columns} items={items.map((item) => ({ label: item.label, value: item.value }))} />;
}

/**
 * The console's delete confirmation: the action stays disabled until the
 * learner types the phrase, like "delete" or the resource's name.
 */
export function ConfirmModal({
  title,
  description,
  phrase,
  confirmLabel,
  onConfirm,
  onClose,
}: {
  title: string;
  description: ReactNode;
  phrase: string;
  confirmLabel: string;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const [value, setValue] = useState("");
  return (
    <Modal
      visible
      header={title}
      onDismiss={onClose}
      closeAriaLabel="Close dialog"
      footer={
        <Box float="right">
          <SpaceBetween direction="horizontal" size="xs">
            <Button variant="link" onClick={onClose}>
              Cancel
            </Button>
            <Button variant="primary" disabled={value !== phrase} onClick={onConfirm}>
              {confirmLabel}
            </Button>
          </SpaceBetween>
        </Box>
      }
    >
      <SpaceBetween size="m">
        <Box variant="span">{description}</Box>
        <FormField label={<>To confirm, enter <Box variant="code">{phrase}</Box></>}>
          <Input value={value} onChange={({ detail }) => setValue(detail.value)} placeholder={phrase} autoComplete={false} />
        </FormField>
      </SpaceBetween>
    </Modal>
  );
}

const REASONS: Record<number, string> = { 200: "OK", 400: "Bad Request", 403: "Forbidden", 404: "Not Found", 409: "Conflict" };

/** What a visitor gets from the simulated website endpoint: the page, or the error. */
export function WebsitePreviewModal({
  title,
  url,
  response,
  siteTitle,
  tagline,
  successMessage = "Your page loaded from the simulated endpoint.",
  failureNote = "This is the error a visitor would see. Check the lab guide for the next setting to change.",
  onClose,
}: {
  title: string;
  url: string;
  response: { status: number; code: string; message: string };
  siteTitle: string;
  tagline: string;
  successMessage?: string;
  failureNote?: string;
  onClose: () => void;
}) {
  return (
    <Modal
      visible
      size="large"
      header={title}
      onDismiss={onClose}
      closeAriaLabel="Close dialog"
      footer={
        <Box float="right">
          <Button onClick={onClose}>Close</Button>
        </Box>
      }
    >
      {response.status === 200 ? (
        <SpaceBetween size="s">
          <StatusIndicator type="success">200 OK. {successMessage}</StatusIndicator>
          <SitePreview title={siteTitle} tagline={tagline} siteUrl={url} provider="aws" />
        </SpaceBetween>
      ) : (
        <SpaceBetween size="s">
          <Box variant="code">{url}</Box>
          <Box variant="h2">
            {response.status} {REASONS[response.status] ?? "Error"}
          </Box>
          <ul>
            <li>
              <Box variant="code">Code: {response.code}</Box>
            </li>
            <li>
              <Box variant="code">Message: {response.message}</Box>
            </li>
          </ul>
          <Box color="text-body-secondary">{failureNote}</Box>
        </SpaceBetween>
      )}
    </Modal>
  );
}

/**
 * A CloudWatch-style metric graph. `points` are values from 0 to `max`;
 * `threshold` draws the alarm line.
 */
export function MetricGraph({
  title,
  points,
  labels,
  max = 100,
  unit = "%",
  threshold,
  summary,
}: {
  title: string;
  points: number[];
  labels?: string[];
  max?: number;
  unit?: string;
  threshold?: number;
  summary?: ReactNode;
}) {
  const data = points.map((y, x) => ({ x, y }));
  const series = [
    { title, type: "line" as const, data },
    ...(threshold === undefined ? [] : [{ title: `Alarm threshold (${threshold}${unit})`, type: "threshold" as const, y: threshold }]),
  ];
  return (
    <SpaceBetween size="xs">
      <Box variant="h3">{title}</Box>
      {summary && <Box color="text-body-secondary">{summary}</Box>}
      <LineChart
        series={series}
        xDomain={[0, Math.max(points.length - 1, 1)]}
        yDomain={[0, max]}
        xScaleType="linear"
        xTickFormatter={(x) => labels?.[x] ?? ""}
        yTickFormatter={(y) => `${y}${unit}`}
        height={180}
        hideFilter
        ariaLabel={`${title} chart`}
        xTitle="Time"
        yTitle={unit === "%" ? "Percent" : unit}
        empty={<Box textAlign="center" color="inherit">No data points yet.</Box>}
        i18nStrings={{ legendAriaLabel: "Legend", chartAriaRoleDescription: "line chart" }}
      />
    </SpaceBetween>
  );
}
