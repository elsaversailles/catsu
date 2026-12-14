import type { Provider } from "@/lib/labs/types";
import { Canvas, Connector, ConnectorLabel, GroupShape, NoteShape, ServiceShape, type LabDiagram } from "./kit";

function AwsDiagram() {
  return (
    <Canvas title="AWS architecture: inside the AWS account, the root user is protected by an MFA device. Mia's IAM user is in the WebsiteReaders user group, whose AmazonS3ReadOnlyAccess policy lets her read Amazon S3 and nothing else.">
      <GroupShape x={4} y={4} width={292} height={296} stroke="#e7157b" icon="/icons/aws/group-aws-account.svg" iconStyle="corner" label="AWS account" labelColor="#b0105f" />

      <ServiceShape href="/icons/aws/user.svg" cx={80} y={40} size={40} label="Root user" detail="Locked away" />
      <Connector d="M104 60 H196" dashed />
      <ConnectorLabel x={118} y={54} text="Sign-in needs" />
      <ServiceShape href="/icons/aws/iam-mfa-token.svg" cx={220} y={40} size={40} label="MFA device" detail="Virtual authenticator" />

      <ServiceShape href="/icons/aws/user.svg" cx={46} y={146} size={40} label="Mia" detail="IAM user" />
      <Connector d="M68 166 H122" />
      <ConnectorLabel x={74} y={160} text="member" />
      <ServiceShape href="/icons/aws/users.svg" cx={150} y={144} size={44} label="WebsiteReaders" detail="User group" />
      <Connector d="M176 166 H228" />
      <ConnectorLabel x={180} y={160} text="read only" />
      <ServiceShape href="/icons/aws/amazon-s3.svg" cx={254} y={146} size={40} label="Amazon S3" detail="Website files" />

      <NoteShape x={92} y={234} width={116} height={50} tone="info" lines={["Attached policy", "AmazonS3Read", "OnlyAccess"]} />
      <Connector d="M150 234 V218" dashed arrow={false} />
    </Canvas>
  );
}

function AzureDiagram() {
  return (
    <Canvas title="Azure architecture: in the Microsoft Entra tenant, security defaults require MFA for everyone. Mia is a member of the Website readers security group. The group has the Storage Blob Data Reader role on the resource group that holds the storage account.">
      <GroupShape x={4} y={4} width={292} height={150} stroke="#8a8886" icon="/icons/azure/tenant-properties.svg" iconStyle="inset" label="Microsoft Entra tenant" />
      <ServiceShape href="/icons/azure/multi-factor-authentication.svg" cx={56} y={38} size={36} label="Security defaults" detail="MFA for everyone" />
      <ServiceShape href="/icons/azure/users.svg" cx={160} y={36} size={40} label="Mia" detail="User" />
      <Connector d="M182 56 H220" />
      <ServiceShape href="/icons/azure/groups.svg" cx={248} y={36} size={40} label="Website readers" detail="Security group" />

      <Connector d="M248 112 V208" />
      <ConnectorLabel x={120} y={172} text="Role assignment" />

      <GroupShape x={4} y={180} width={292} height={120} stroke="#8a8886" icon="/icons/azure/resource-groups.svg" iconStyle="inset" label="Resource group · rg-portfolio" />
      <NoteShape x={20} y={220} width={124} height={48} tone="info" lines={["Role", "Storage Blob", "Data Reader"]} />
      <Connector d="M144 244 H222" dashed arrow={false} />
      <ServiceShape href="/icons/azure/storage-accounts.svg" cx={248} y={212} size={40} label="Storage account" detail="Website files" />
    </Canvas>
  );
}

export const secureAccountDiagrams: Record<Provider, LabDiagram> = {
  aws: {
    label: "Architecture: Mia reads Amazon S3 through a user group with a read-only policy, and the root user is protected by MFA",
    Diagram: AwsDiagram,
    legend: [
      { tone: "setting", text: "Root user protected by MFA and a strong password policy" },
      { tone: "ok", text: "Mia gets permissions only through her group: s3:GetObject allowed" },
      { tone: "blocked", text: "Anything else, like s3:PutObject, is denied" },
    ],
  },
  azure: {
    label: "Architecture: Mia reads blob data through a security group with a reader role, and security defaults require MFA",
    Diagram: AzureDiagram,
    legend: [
      { tone: "setting", text: "Security defaults require MFA for every user" },
      { tone: "ok", text: "The group's role lets Mia read blob data in one resource group" },
      { tone: "blocked", text: "No access outside that scope, and no write access" },
    ],
  },
};
