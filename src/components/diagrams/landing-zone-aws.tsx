import { Canvas, Connector, ConnectorLabel, GroupShape, NoteShape, ServiceShape, type LabDiagram } from "./kit";

function AwsDiagram() {
  return (
    <Canvas
      width={340}
      height={480}
      title="AWS architecture: the organization Root holds the management account's organization trail and IAM Identity Center, and three OUs. The Security OU has log-archive, whose private S3 bucket receives the org-trail logs, and audit, which owns the Config aggregator and is the GuardDuty delegated administrator. Infrastructure is empty for now. The Workloads OU has prod and dev, where Identity Center assigns permission sets. Three SCPs on Workloads deny unapproved Regions, stopping security services and public storage."
    >
      <GroupShape
        x={2}
        y={2}
        width={336}
        height={420}
        stroke="#e7157b"
        icon="/icons/aws/organizations.svg"
        iconStyle="corner"
        label="Root · AWS Organizations"
        labelColor="#b0084d"
      />
      <ServiceShape href="/icons/aws/cloudtrail.svg" cx={128} y={28} size={26} label="org-trail" detail="All Regions" />
      <ServiceShape href="/icons/aws/identity-center.svg" cx={260} y={28} size={26} label="Identity Center" detail="Permission sets" />

      <GroupShape x={10} y={96} width={320} height={118} stroke="#7d8998" dashed iconStyle="corner" label="Security OU" />
      <GroupShape x={18} y={118} width={140} height={88} stroke="#e7157b" icon="/icons/aws/group-aws-account.svg" iconStyle="corner" label="log-archive" />
      <GroupShape x={166} y={118} width={156} height={88} stroke="#e7157b" icon="/icons/aws/group-aws-account.svg" iconStyle="corner" label="audit" />
      <Connector d="M128 88 V140" />
      <ConnectorLabel x={134} y={110} text="logs" />
      <ServiceShape href="/icons/aws/amazon-s3.svg" cx={128} y={142} size={24} label="Log bucket" detail="Private" />
      <ServiceShape href="/icons/aws/config.svg" cx={210} y={142} size={24} label="Config" detail="Aggregator" />
      <ServiceShape href="/icons/aws/guardduty.svg" cx={282} y={142} size={24} label="GuardDuty" detail="Org-wide" />

      <GroupShape x={10} y={222} width={320} height={40} stroke="#7d8998" dashed iconStyle="corner" label="Infrastructure OU" />
      <ConnectorLabel x={150} y={238} text="Shared services, added later" />

      <GroupShape x={10} y={270} width={320} height={144} stroke="#7d8998" dashed iconStyle="corner" label="Workloads OU" />
      <GroupShape x={18} y={292} width={148} height={114} stroke="#e7157b" icon="/icons/aws/group-aws-account.svg" iconStyle="corner" label="prod" />
      <GroupShape x={174} y={292} width={148} height={114} stroke="#e7157b" icon="/icons/aws/group-aws-account.svg" iconStyle="corner" label="dev" />
      <ServiceShape href="/icons/aws/iam-permissions.svg" cx={92} y={320} size={24} label="PlatformAdmin" detail="+ Auditors view only" />
      <ServiceShape href="/icons/aws/iam-permissions.svg" cx={248} y={320} size={24} label="ViewOnlyAccess" detail="Auditors" />
      <Connector d="M273 41 H334 V398 H92 V384" />
      <Connector d="M248 398 V384" />

      <Connector d="M170 428 V416" dashed />
      <NoteShape
        x={10}
        y={428}
        width={320}
        height={46}
        tone="warning"
        lines={["SCPs on Workloads OU", "DenyUnapprovedRegions · ProtectSecurityServices", "DenyPublicStorage"]}
      />
    </Canvas>
  );
}

export const diagram: LabDiagram = {
  label:
    "Architecture: an organization with Security, Infrastructure and Workloads OUs, an organization trail into the log-archive bucket, audit as the Config and GuardDuty hub, Identity Center access to prod and dev, and SCP guardrails on Workloads",
  Diagram: AwsDiagram,
  legend: [
    {
      tone: "ok",
      text: "org-trail sends every account's activity to the private log-archive bucket; audit owns org-aggregator and administers GuardDuty",
    },
    {
      tone: "blocked",
      text: "SCPs on Workloads deny eu-west-1, stopping CloudTrail/Config/GuardDuty and public S3, even for PlatformAdmin",
    },
    {
      tone: "setting",
      text: "Identity Center assigns PlatformAdmin (PowerUserAccess + BoundaryForPlatform) in prod and ViewOnlyAccess in prod and dev",
    },
  ],
};
