import type { Provider } from "@/lib/labs/types";
import { Canvas, Connector, ConnectorLabel, GroupShape, NoteShape, ServiceShape, type LabDiagram } from "./kit";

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

export const staticWebsiteDiagrams: Record<Provider, LabDiagram> = {
  aws: {
    label: "Architecture: a visitor's browser loads index.html from an Amazon S3 bucket",
    Diagram: AwsDiagram,
    legend: [
      { tone: "setting", text: "Block Public Access turned off for this bucket only" },
      { tone: "ok", text: "Bucket policy lets anyone read objects (s3:GetObject), nothing else" },
    ],
  },
  azure: {
    label: "Architecture: a visitor's browser loads index.html from the $web container through the static website endpoint",
    Diagram: AzureDiagram,
    legend: [
      { tone: "ok", text: "Static website endpoint serves $web to everyone" },
      { tone: "blocked", text: "Blob endpoint stays blocked, because anonymous blob access is off" },
    ],
  },
};
