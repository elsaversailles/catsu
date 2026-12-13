"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { SitePreview } from "@/components/site-preview";
import type { Provider } from "@/lib/labs/types";
import { CloseIcon } from "./icons";
import { Button, inputClass } from "./ui";

export function Modal({
  title,
  onClose,
  children,
  footer,
  wide = false,
  side = false,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
  side?: boolean;
}) {
  const titleId = useId();
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      previous?.focus();
    };
  }, [onClose]);

  return (
    <div
      className={`fixed inset-0 z-50 bg-[#0b1b32]/45 ${
        side ? "flex justify-end" : "grid place-items-center p-4"
      }`}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={
          side
            ? "flex h-full w-full max-w-md flex-col bg-white shadow-[0_20px_48px_-12px_rgb(10_10_10/0.35)]"
            : `flex max-h-[90vh] w-full flex-col overflow-hidden rounded-xl bg-white shadow-[0_20px_48px_-12px_rgb(10_10_10/0.35)] ${
                wide ? "max-w-3xl" : "max-w-lg"
              }`
        }
      >
        <div className="flex items-center justify-between gap-4 border-b border-[#d7e2f2] px-5 py-3.5">
          <h2 id={titleId} className="font-[family-name:var(--font-inter)] text-[16px] font-bold">
            {title}
          </h2>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="grid size-8 place-items-center rounded-full text-[#4b607a] hover:bg-[#eef2f7]"
          >
            <CloseIcon />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer && (
          <div className={`flex gap-2 border-t border-[#d7e2f2] bg-[#f8fafd] px-5 py-3 ${side ? "justify-start" : "justify-end"}`}>
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

export function ConfirmDialog({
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
  const inputId = useId();
  const matches = value === phrase;

  return (
    <Modal
      title={title}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="danger" disabled={!matches} onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <div className="space-y-3 text-[13.5px] leading-6 text-[#334a68]">
        {description}
        <label htmlFor={inputId} className="block text-[13px] font-semibold text-[#142d4e]">
          To confirm, enter <span className="font-mono">{phrase}</span>
        </label>
        <input
          id={inputId}
          value={value}
          onChange={(event) => setValue(event.target.value)}
          autoComplete="off"
          spellCheck={false}
          className={`${inputClass} font-mono`}
        />
      </div>
    </Modal>
  );
}

const REASONS: Record<number, string> = {
  200: "OK",
  400: "Bad Request",
  403: "Forbidden",
  404: "Not Found",
  409: "Conflict",
};

export function WebsitePreviewDialog({
  title,
  url,
  provider,
  response,
  siteTitle,
  tagline,
  successMessage = "Your page loaded from the simulated endpoint.",
  failureNote = "This is the error a visitor would see. Check the lab guide for the next setting to change.",
  onClose,
}: {
  title: string;
  url: string;
  provider: Provider;
  response: { status: number; code: string; message: string };
  siteTitle: string;
  tagline: string;
  successMessage?: string;
  failureNote?: string;
  onClose: () => void;
}) {
  return (
    <Modal title={title} onClose={onClose} wide>
      {response.status === 200 ? (
        <div className="space-y-3">
          <p className="text-[13px] text-[#007048]">
            200 OK. {successMessage}
          </p>
          <SitePreview
            title={siteTitle}
            tagline={tagline}
            siteUrl={url}
            provider={provider}
          />
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-[#d7e2f2]">
          <div className="border-b border-[#d7e2f2] bg-[#f5f7fb] px-3 py-2">
            <span className="block truncate rounded-md bg-white px-2 py-1 font-mono text-[11.5px] text-[#536780] ring-1 ring-[#d7e2f2]">
              {url}
            </span>
          </div>
          <div className="space-y-3 bg-white p-6">
            <p className="font-[family-name:var(--font-inter)] text-[22px] font-bold">
              {response.status} {REASONS[response.status] ?? "Error"}
            </p>
            <ul className="list-disc space-y-1 pl-5 font-mono text-[12.5px] text-[#334a68]">
              <li>Code: {response.code}</li>
              <li>Message: {response.message}</li>
            </ul>
            <p className="border-t border-[#d7e2f2] pt-3 text-[12.5px] leading-5 text-[#536780]">
              {failureNote}
            </p>
          </div>
        </div>
      )}
    </Modal>
  );
}
