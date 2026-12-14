import type { ReactNode } from "react";

/*
 * Primitives for architecture diagrams drawn the way Lucidchart's AWS and
 * Azure shape libraries lay them out: nested group containers with their group
 * icon in the top-left corner, labels under each service icon, orthogonal
 * connectors with arrowheads, note shapes for settings, on a dot-grid canvas.
 *
 * Every icon is an unmodified copy from the providers' official architecture
 * icon packages (see public/icons/README.md), labeled with its service name.
 */

export const INK = "#232f3e";
export const MUTED = "#5f6b7a";
export const CONNECTOR = "#545b64";
export const FONT = "var(--font-inter), Arial, sans-serif";

/** Lucidchart-style connector: orthogonal path ending in a filled arrowhead. */
export function Connector({ d, dashed = false, arrow = true }: { d: string; dashed?: boolean; arrow?: boolean }) {
  return (
    <path
      d={d}
      fill="none"
      stroke={CONNECTOR}
      strokeWidth={1.25}
      strokeDasharray={dashed ? "4 3" : undefined}
      markerEnd={arrow ? "url(#arrowhead)" : undefined}
    />
  );
}

/** Icon with a bold label and a smaller description underneath, centered on cx. */
export function ServiceShape({
  href,
  cx,
  y,
  size,
  label,
  detail,
}: {
  href: string;
  cx: number;
  y: number;
  size: number;
  label: string;
  detail: string;
}) {
  const labelY = y + size + 16;
  return (
    <g>
      <image href={href} x={cx - size / 2} y={y} width={size} height={size} />
      <text x={cx} y={labelY} textAnchor="middle" fontSize={11.5} fontWeight={600} fill={INK}>
        {label}
      </text>
      <text x={cx} y={labelY + 14} textAnchor="middle" fontSize={10} fill={MUTED}>
        {detail}
      </text>
    </g>
  );
}

/**
 * Group container. AWS groups put a filled square icon flush in the corner.
 * Azure groups put a plain icon inset in the corner.
 */
export function GroupShape({
  x,
  y,
  width,
  height,
  stroke,
  dashed = false,
  icon,
  iconStyle,
  label,
  labelColor = INK,
}: {
  x: number;
  y: number;
  width: number;
  height: number;
  stroke: string;
  dashed?: boolean;
  /** Omit for groups that have no icon, like an Availability Zone. */
  icon?: string;
  iconStyle: "corner" | "inset";
  label: string;
  labelColor?: string;
}) {
  const iconSize = iconStyle === "corner" ? 24 : 18;
  const iconX = iconStyle === "corner" ? x : x + 5;
  const iconY = iconStyle === "corner" ? y : y + 4;
  return (
    <g>
      <rect
        x={x}
        y={y}
        width={width}
        height={height}
        fill="none"
        stroke={stroke}
        strokeWidth={1.25}
        strokeDasharray={dashed ? "5 3" : undefined}
      />
      {icon && <image href={icon} x={iconX} y={iconY} width={iconSize} height={iconSize} />}
      <text x={icon ? x + 30 : x + 8} y={y + 16} fontSize={11} fontWeight={600} fill={labelColor}>
        {label}
      </text>
    </g>
  );
}

/** Lucidchart-style note: a folded-corner card with up to three short lines. */
export function NoteShape({
  x,
  y,
  width,
  height,
  tone,
  lines,
}: {
  x: number;
  y: number;
  width: number;
  height: number;
  tone: "info" | "warning";
  lines: string[];
}) {
  const colors =
    tone === "info"
      ? { fill: "#fff8e1", stroke: "#d9b44a", fold: "#f2dea0" }
      : { fill: "#fff3f4", stroke: "#d9a0a8", fold: "#f3cdd2" };
  const fold = 9;
  return (
    <g>
      <path
        d={`M${x} ${y} H${x + width - fold} L${x + width} ${y + fold} V${y + height} H${x} Z`}
        fill={colors.fill}
        stroke={colors.stroke}
        strokeWidth={1}
      />
      <path
        d={`M${x + width - fold} ${y} V${y + fold} H${x + width}`}
        fill={colors.fold}
        stroke={colors.stroke}
        strokeWidth={1}
      />
      {lines.map((line, index) => (
        <text
          key={`${index}-${line}`}
          x={x + width / 2}
          y={y + 15 + index * 13}
          textAnchor="middle"
          fontSize={index === 0 ? 10 : 9.5}
          fontWeight={index === 0 ? 600 : 400}
          fill={index === 0 ? INK : MUTED}
          fontFamily={index === 0 ? FONT : "ui-monospace, Menlo, monospace"}
        >
          {line}
        </text>
      ))}
    </g>
  );
}

export function ConnectorLabel({ x, y, text }: { x: number; y: number; text: string }) {
  return (
    <text x={x} y={y} fontSize={10} fill={MUTED}>
      {text}
    </text>
  );
}

export function Canvas({
  title,
  children,
  width = 300,
  height = 304,
}: {
  title: string;
  children: ReactNode;
  width?: number;
  height?: number;
}) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white bg-[radial-gradient(#dbe3ee_1px,transparent_1px)] bg-[length:12px_12px] p-2">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={title}
        className="mx-auto block h-auto w-full max-w-[380px]"
        style={{ fontFamily: FONT }}
      >
        <defs>
          <marker id="arrowhead" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M0 0 L10 5 L0 10 Z" fill={CONNECTOR} />
          </marker>
        </defs>
        {children}
      </svg>
    </div>
  );
}

export interface LegendItem {
  tone: "ok" | "blocked" | "setting";
  text: string;
}

/** One provider's diagram for a lab: the drawing, a short label and a legend. */
export interface LabDiagram {
  label: string;
  Diagram: () => ReactNode;
  legend: LegendItem[];
}

export function Legend({ items }: { items: LegendItem[] }) {
  const marker = {
    ok: "bg-[#007048]",
    blocked: "bg-[#b52b3a]",
    setting: "bg-[#2453d4]",
  };
  return (
    <ul className="mt-4 space-y-1.5">
      {items.map((item) => (
        <li key={item.text} className="flex items-start gap-2 text-[12px] leading-5 text-slate-600">
          <span aria-hidden="true" className={`mt-1.5 size-2 shrink-0 rounded-full ${marker[item.tone]}`} />
          {item.text}
        </li>
      ))}
    </ul>
  );
}

