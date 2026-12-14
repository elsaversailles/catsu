import Image from "next/image";
import type { ReactNode } from "react";
import type { Provider } from "@/lib/labs/types";

/*
 * Architecture diagrams drawn the way Lucidchart's AWS and Azure shape
 * libraries lay them out: nested group containers with their group icon in
 * the top-left corner, labels under each service icon, orthogonal connectors
 * with arrowheads, note shapes for settings, on a dot-grid canvas.
 *
 * Every icon is an unmodified copy from the providers' official architecture
 * icon packages (see public/icons/README.md), labeled with its service name.
 */

const INK = "#232f3e";
const MUTED = "#5f6b7a";
const CONNECTOR = "#545b64";
const FONT = "var(--font-inter), Arial, sans-serif";

/** Lucidchart-style connector: orthogonal path ending in a filled arrowhead. */
function Connector({ d, dashed = false, arrow = true }: { d: string; dashed?: boolean; arrow?: boolean }) {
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
function ServiceShape({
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
function GroupShape({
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
  icon: string;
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
      <image href={icon} x={iconX} y={iconY} width={iconSize} height={iconSize} />
      <text x={x + 30} y={y + 16} fontSize={11} fontWeight={600} fill={labelColor}>
        {label}
      </text>
    </g>
  );
}

/** Lucidchart-style note: a folded-corner card with up to three short lines. */
function NoteShape({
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
  lines: [string, string, string];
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
          key={line}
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

function ConnectorLabel({ x, y, text }: { x: number; y: number; text: string }) {
  return (
    <text x={x} y={y} fontSize={10} fill={MUTED}>
      {text}
    </text>
  );
}

function Canvas({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white bg-[radial-gradient(#dbe3ee_1px,transparent_1px)] bg-[length:12px_12px] p-2">
      <svg
        viewBox="0 0 300 304"
        role="img"
        aria-label={title}
        className="mx-auto block h-auto w-full max-w-[360px]"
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

function AwsDiagram() {
  return (
    <Canvas title="AWS architecture: a visitor's browser requests the website from an Amazon S3 bucket in us-east-1, which serves index.html. A bucket policy allows public reads.">
      <ServiceShape href="/icons/aws/client.svg" cx={150} y={4} size={40} label="Visitor" detail="Web browser" />
      <Connector d="M150 82 V196" />
      <ConnectorLabel x={158} y={108} text="HTTP request" />

      <GroupShape x={4} y={124} width={292} height={174} stroke="#242f3e" icon="/icons/aws/group-aws-cloud.svg" iconStyle="corner" label="AWS Cloud" />
      <GroupShape
        x={14}
        y={156}
        width={272}
        height={136}
        stroke="#00a4a6"
        dashed
        icon="/icons/aws/group-region.svg"
        iconStyle="corner"
        label="Region · us-east-1"
        labelColor="#007a7c"
      />

      <NoteShape x={20} y={200} width={92} height={50} tone="info" lines={["Bucket policy", "s3:GetObject", "Principal: *"]} />
      <Connector d="M112 224 H124" dashed arrow={false} />

      <ServiceShape
        href="/icons/aws/s3-bucket-with-objects.svg"
        cx={150}
        y={200}
        size={48}
        label="S3 bucket"
        detail="Website hosting on"
      />
      <Connector d="M176 224 H214" />
      <ServiceShape href="/icons/aws/document.svg" cx={244} y={204} size={40} label="index.html" detail="Standard class" />
    </Canvas>
  );
}

function AzureDiagram() {
  return (
    <Canvas title="Azure architecture: a visitor's browser requests the static website endpoint of a storage account in a resource group, which serves index.html from the private $web container. Anonymous blob access is off.">
      <ServiceShape href="/icons/azure/browser.svg" cx={150} y={4} size={40} label="Visitor" detail="Web browser" />
      <Connector d="M150 82 V196" />
      <ConnectorLabel x={158} y={104} text="HTTPS request to the" />
      <ConnectorLabel x={158} y={117} text="static website endpoint" />

      <GroupShape x={4} y={124} width={292} height={174} stroke="#8a8886" icon="/icons/azure/resource-groups.svg" iconStyle="inset" label="Resource group" />
      <GroupShape
        x={14}
        y={156}
        width={272}
        height={136}
        stroke="#8a8886"
        dashed
        icon="/icons/azure/storage-accounts.svg"
        iconStyle="inset"
        label="Storage account"
      />

      <NoteShape x={20} y={200} width={92} height={50} tone="warning" lines={["Blob URL blocked", "anonymous", "access: off"]} />
      <Connector d="M112 224 H124" dashed arrow={false} />

      <ServiceShape
        href="/icons/azure/storage-container.svg"
        cx={150}
        y={200}
        size={48}
        label="$web container"
        detail="Private"
      />
      <Connector d="M176 224 H214" />
      <ServiceShape href="/icons/azure/blob-block.svg" cx={244} y={204} size={40} label="index.html" detail="Hot tier" />
    </Canvas>
  );
}

function Legend({ items }: { items: Array<{ tone: "ok" | "blocked" | "setting"; text: string }> }) {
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

export function LabArchitecture({ provider }: { provider: Provider }) {
  if (provider === "aws") {
    return (
      <figure aria-label="Architecture: a visitor's browser loads index.html from an Amazon S3 bucket">
        <AwsDiagram />
        <Legend
          items={[
            { tone: "setting", text: "Block Public Access turned off for this bucket only" },
            { tone: "ok", text: "Bucket policy lets anyone read objects (s3:GetObject), nothing else" },
          ]}
        />
      </figure>
    );
  }
  return (
    <figure aria-label="Architecture: a visitor's browser loads index.html from the $web container through the static website endpoint">
      <AzureDiagram />
      <Legend
        items={[
          { tone: "ok", text: "Static website endpoint serves $web to everyone" },
          { tone: "blocked", text: "Blob endpoint stays blocked, because anonymous blob access is off" },
        ]}
      />
    </figure>
  );
}

const PROVIDER_ICONS: Record<Provider, { src: string; label: string }> = {
  aws: { src: "/icons/aws/amazon-s3.svg", label: "Amazon Simple Storage Service (Amazon S3)" },
  azure: { src: "/icons/azure/storage-accounts.svg", label: "Storage Accounts" },
};

export function ProviderServiceIcon({ provider, size = 32 }: { provider: Provider; size?: number }) {
  const icon = PROVIDER_ICONS[provider];
  return <Image src={icon.src} alt={icon.label} width={size} height={size} unoptimized className="shrink-0" />;
}
