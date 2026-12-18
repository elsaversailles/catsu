import type { LabDiagram } from "./kit";
import { Canvas, Connector, ConnectorLabel, GroupShape, NoteShape, ServiceShape } from "./kit";

export const diagram: LabDiagram = {
  label: "Azure landing zone architecture",
  Diagram: () => (
    <Canvas
      title="Tenant Root Group holds mg-platform, mg-landingzones and mg-sandbox. Logs flow to a central Log Analytics workspace, Defender for Cloud protects the subscriptions, and PIM and Azure Policy apply to mg-landingzones"
      width={376}
      height={470}
    >
      <ServiceShape href="/icons/azure/management-groups.svg" cx={192} y={8} size={30} label="Tenant Root Group" detail="No standing Owner" />
      <Connector d="M192 76 V86 H60 V96" />
      <Connector d="M192 76 V96" />
      <Connector d="M192 76 V86 H320 V96" />

      <GroupShape x={10} y={96} width={100} height={110} stroke="#8a9bb5" icon="/icons/azure/management-groups.svg" iconStyle="inset" label="mg-platform" labelColor="#334a68" />
      <ServiceShape href="/icons/azure/subscriptions.svg" cx={60} y={124} size={28} label="platform-prod" detail="Shared services" />

      <GroupShape x={118} y={96} width={148} height={110} stroke="#2453d4" icon="/icons/azure/management-groups.svg" iconStyle="inset" label="mg-landingzones" labelColor="#1d42b0" />
      <ServiceShape href="/icons/azure/subscriptions.svg" cx={158} y={124} size={28} label="app-prod" detail="Workload" />
      <ServiceShape href="/icons/azure/subscriptions.svg" cx={228} y={124} size={28} label="app-dev" detail="Workload" />

      <GroupShape x={274} y={96} width={92} height={110} stroke="#8a9bb5" dashed icon="/icons/azure/management-groups.svg" iconStyle="inset" label="mg-sandbox" labelColor="#334a68" />
      <ConnectorLabel x={292} y={156} text="Experiments" />

      <GroupShape x={10} y={222} width={356} height={96} stroke="#8a9bb5" dashed iconStyle="inset" label="Central logging and security (platform-prod)" labelColor="#334a68" />
      <ServiceShape href="/icons/azure/monitor.svg" cx={52} y={246} size={30} label="Monitor" detail="Log export" />
      <ServiceShape href="/icons/azure/log-analytics.svg" cx={130} y={246} size={30} label="law-platform" detail="Log Analytics" />
      <ServiceShape href="/icons/azure/defender-for-cloud.svg" cx={300} y={246} size={30} label="Defender for Cloud" detail="CSPM, Servers, Storage" />
      <Connector d="M52 206 V244" dashed />
      <Connector d="M69 261 H113" />

      <ServiceShape href="/icons/azure/entra-id.svg" cx={80} y={340} size={30} label="Entra PIM" detail="Platform Admins" />
      <ServiceShape href="/icons/azure/policy.svg" cx={300} y={340} size={30} label="Azure Policy" detail="4 assignments" />
      <Connector d="M97 355 H185 V208" />
      <ConnectorLabel x={104} y={349} text="eligible" />
      <Connector d="M283 355 H225 V208" />
      <ConnectorLabel x={232} y={349} text="inherited" />

      <NoteShape x={10} y={410} width={174} height={50} tone="info" lines={["PIM on mg-landingzones", "Contributor, max 8 h", "approval + MFA"]} />
      <NoteShape x={192} y={410} width={174} height={50} tone="warning" lines={["Policy on mg-landingzones", "Deny regions + NIC public IP", "Audit HTTPS, DINE diag logs"]} />
    </Canvas>
  ),
  legend: [
    { tone: "ok", text: "Compliant storage in East US deploys, and every subscription sends its Activity Log to law-platform." },
    { tone: "blocked", text: "Deployments to North Europe and network interfaces with public IPs are denied by policy." },
    { tone: "setting", text: "Policy and PIM are assigned once on mg-landingzones and inherited by app-prod and app-dev." },
  ],
};
