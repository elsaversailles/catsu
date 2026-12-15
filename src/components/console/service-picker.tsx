"use client";

import Image from "next/image";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { searchServices, type CloudService, type ServiceGlyph as GlyphName } from "@/lib/cloud/services";
import type { Provider } from "@/lib/labs/types";
import { Modal } from "./dialogs";
import {
  BellIcon,
  GridIcon,
  NetworkGlyph,
  SearchIcon,
  ServerGlyph,
  ShieldGlyph,
  StorageGlyph,
  TableGlyph,
  TagIcon,
  WalletGlyph,
} from "./icons";

const GLYPHS: Record<GlyphName, (props: { width?: number; height?: number }) => ReactNode> = {
  storage: StorageGlyph,
  shield: ShieldGlyph,
  wallet: WalletGlyph,
  table: TableGlyph,
  server: ServerGlyph,
  network: NetworkGlyph,
  bell: BellIcon,
  grid: GridIcon,
  tag: TagIcon,
};

/** A neutral glyph for a service, in place of any provider product icon. */
export function ServiceGlyph({ service, size = 16 }: { service: CloudService; size?: number }) {
  const Glyph = GLYPHS[service.glyph];
  return <Glyph width={size} height={size} />;
}

/**
 * The service's official icon. Services outside the lab are shown in grey,
 * like a disabled control, without changing the icon itself.
 */
export function ServiceBadge({
  service,
  allowed,
  size = "md",
}: {
  service: CloudService;
  allowed: boolean;
  /** sm, md and lg are 18, 28 and 44px; a number is an exact size. */
  size?: "sm" | "md" | "lg" | number;
}) {
  const px = typeof size === "number" ? size : size === "lg" ? 44 : size === "md" ? 28 : 18;
  return (
    <Image
      src={service.icon}
      alt=""
      width={px}
      height={px}
      unoptimized
      className={`shrink-0 ${allowed ? "" : "opacity-45 grayscale"}`}
      style={{ width: px, height: px }}
    />
  );
}

export interface ServicePickerProps {
  provider: Provider;
  allowed: string[];
  onOpen: (service: CloudService) => void;
}

/**
 * The header search bar. It finds services by name, short name or feature,
 * like the real consoles. Services outside the lab are listed but can't be
 * opened.
 */
export function ServiceSearch({ provider, allowed, onOpen }: ServicePickerProps) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [highlight, setHighlight] = useState(0);
  const listId = useId();
  const box = useRef<HTMLDivElement>(null);
  const results = searchServices(provider, query).slice(0, 8);

  useEffect(() => {
    const onPointer = (event: PointerEvent) => {
      if (!box.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    window.addEventListener("pointerdown", onPointer);
    return () => window.removeEventListener("pointerdown", onPointer);
  }, []);

  // The Azure portal focuses search when you press G, then /.
  useEffect(() => {
    if (provider !== "azure") {
      return;
    }
    let pressedG = 0;
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, [contenteditable='true']") || event.metaKey || event.ctrlKey || event.altKey) {
        return;
      }
      if (event.key.toLowerCase() === "g") {
        pressedG = Date.now();
      } else if (event.key === "/" && Date.now() - pressedG < 1000) {
        event.preventDefault();
        box.current?.querySelector("input")?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [provider]);

  function choose(service: CloudService) {
    onOpen(service);
    if (allowed.includes(service.id)) {
      setQuery("");
      setOpen(false);
    }
  }

  const placeholder = provider === "aws" ? "Search services" : "Search resources, services, and docs (G+/)";

  return (
    <div ref={box} className={`relative hidden flex-1 md:block ${provider === "azure" ? "max-w-[520px]" : "max-w-md"}`}>
      <SearchIcon className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#8b98aa]" />
      <input
        type="search"
        role="combobox"
        aria-label="Search services"
        aria-expanded={open && query.trim().length > 0}
        aria-controls={listId}
        aria-autocomplete="list"
        data-tour="service-search"
        value={query}
        placeholder={placeholder}
        onFocus={() => setOpen(true)}
        onChange={(event) => {
          setQuery(event.target.value);
          setHighlight(0);
          setOpen(true);
        }}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown") {
            event.preventDefault();
            setHighlight((index) => Math.min(index + 1, results.length - 1));
          } else if (event.key === "ArrowUp") {
            event.preventDefault();
            setHighlight((index) => Math.max(index - 1, 0));
          } else if (event.key === "Enter" && results[highlight]) {
            event.preventDefault();
            choose(results[highlight]);
          } else if (event.key === "Escape") {
            setOpen(false);
          }
        }}
        className="h-8 w-full rounded-full border border-[#d7e2f2] bg-[#f5f7fb] pl-9 pr-3 text-[13px] outline-none placeholder:text-[#8b98aa] focus:border-[#2453d4] focus:bg-white focus:ring-2 focus:ring-[#2453d4]/20"
      />
      {open && query.trim() && (
        <div
          data-tour="search-results"
          className="absolute left-0 right-0 top-10 z-40 overflow-hidden rounded-xl border border-[#d7e2f2] bg-white shadow-[0_16px_40px_-12px_rgb(10_10_10/0.35)]"
        >
          <p className="border-b border-[#eef2f7] px-4 py-2 text-[11.5px] font-semibold uppercase tracking-wide text-[#536780]">
            Services
          </p>
          <ul id={listId} role="listbox" aria-label="Services">
            {results.map((service, index) => {
              const ok = allowed.includes(service.id);
              return (
                <li key={service.id} role="option" aria-selected={index === highlight} aria-disabled={!ok}>
                  <button
                    type="button"
                    onClick={() => choose(service)}
                    onMouseEnter={() => setHighlight(index)}
                    className={`flex w-full items-center gap-3 px-4 py-2.5 text-left ${index === highlight ? "bg-[#f1f5fc]" : ""}`}
                  >
                    <ServiceBadge service={service} allowed={ok} />
                    <span className="min-w-0 flex-1">
                      <span className={`block text-[13.5px] font-semibold ${ok ? "text-[#142d4e]" : "text-[#8b98aa]"}`}>{service.name}</span>
                      <span className="block truncate text-[12px] text-[#536780]">{service.description}</span>
                    </span>
                    {!ok && <span className="shrink-0 text-[11px] font-medium text-[#8b98aa]">Not in this lab</span>}
                  </button>
                </li>
              );
            })}
          </ul>
          {results.length === 0 && <p className="px-4 py-4 text-[13px] text-[#536780]">No services match &ldquo;{query.trim()}&rdquo;.</p>}
        </div>
      )}
    </div>
  );
}

/** Dispatch this window event to open the services menu. */
export const OPEN_SERVICES_EVENT = "cloud:open-services";

/** The services menu: every service by category, like "All services". */
export function ServicesMenu({
  provider,
  allowed,
  onOpen,
  services,
}: ServicePickerProps & { services: CloudService[] }) {
  const [open, setOpen] = useState(false);
  const categories = [...new Set(services.map((service) => service.category))];

  // Home's "More services" tile opens this menu.
  useEffect(() => {
    const onOpenMenu = () => setOpen(true);
    window.addEventListener(OPEN_SERVICES_EVENT, onOpenMenu);
    return () => window.removeEventListener(OPEN_SERVICES_EVENT, onOpenMenu);
  }, []);
  return (
    <>
      <button
        type="button"
        aria-label={provider === "aws" ? "Services" : "All services"}
        title={provider === "aws" ? "Services" : "All services"}
        data-tour="services-menu"
        onClick={() => setOpen(true)}
        className="grid size-8 place-items-center rounded-full text-[#4b607a] hover:bg-[#eef2f7] hover:text-[#142d4e]"
      >
        <GridIcon />
      </button>
      {open && (
        <Modal title={provider === "aws" ? "All services" : "All services"} onClose={() => setOpen(false)} side>
          <div className="space-y-5">
            {categories.map((category) => (
              <section key={category}>
                <h3 className="text-[12px] font-semibold uppercase tracking-wide text-[#536780]">{category}</h3>
                <ul className="mt-1.5 space-y-0.5">
                  {services
                    .filter((service) => service.category === category)
                    .map((service) => {
                      const ok = allowed.includes(service.id);
                      return (
                        <li key={service.id}>
                          <button
                            type="button"
                            onClick={() => {
                              onOpen(service);
                              if (ok) {
                                setOpen(false);
                              }
                            }}
                            className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left hover:bg-[#f1f5fc]"
                          >
                            <ServiceBadge service={service} allowed={ok} />
                            <span className="min-w-0 flex-1">
                              <span className={`block text-[13.5px] font-semibold ${ok ? "text-[#142d4e]" : "text-[#8b98aa]"}`}>
                                {service.name}
                              </span>
                              <span className="block truncate text-[12px] text-[#536780]">{service.description}</span>
                            </span>
                            {!ok && <span className="shrink-0 text-[11px] font-medium text-[#8b98aa]">Not in this lab</span>}
                          </button>
                        </li>
                      );
                    })}
                </ul>
              </section>
            ))}
          </div>
        </Modal>
      )}
    </>
  );
}
