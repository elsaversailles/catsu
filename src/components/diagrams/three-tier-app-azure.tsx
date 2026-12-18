import { Canvas, Connector, ConnectorLabel, GroupShape, INK, MUTED, NoteShape, ServiceShape, type LabDiagram } from "./kit";

/** A group's address range, right-aligned on its top edge so connectors don't cross it. */
function Range({ x, y, text }: { x: number; y: number; text: string }) {
  return (
    <text x={x} y={y} textAnchor="end" fontSize={10} fill={MUTED} fontFamily="ui-monospace, Menlo, monospace">
      {text}
    </text>
  );
}

function AzureDiagram() {
  return (
    <Canvas
      width={320}
      height={480}
      title="Azure architecture in resource group rg-three-tier: visitors on the internet reach an Application Gateway on HTTP port 80 in subnet snet-appgw of the virtual network vnet-booking (10.10.0.0/16). The gateway forwards requests on TCP 8080 to two VMs, vm-app-1 and vm-app-2, in subnet snet-app, which has no public IPs and is protected by the network security group nsg-app. The VMs connect on TCP 1433 to the private endpoint pe-sql-booking (10.10.2.4) in subnet snet-data, protected by nsg-data, which reaches Azure SQL over Private Link. The SQL server has public network access turned off."
    >
      <ServiceShape href="/icons/azure/browser.svg" cx={130} y={4} size={32} label="Visitors" detail="Internet, HTTP 80" />
      <Connector d="M130 68 V146" />
      <GroupShape x={4} y={80} width={312} height={396} stroke="#8a8886" icon="/icons/azure/resource-groups.svg" iconStyle="inset" label="rg-three-tier" />
      <Range x={310} y={96} text="Resource group" />
      <GroupShape x={12} y={102} width={236} height={368} stroke="#8a8886" dashed icon="/icons/azure/virtual-networks.svg" iconStyle="inset" label="vnet-booking" />
      <Range x={242} y={118} text="10.10.0.0/16" />

      <GroupShape x={20} y={126} width={220} height={92} stroke="#8a8886" dashed icon="/icons/azure/subnet.svg" iconStyle="inset" label="snet-appgw" />
      <Range x={234} y={142} text="10.10.0.0/24" />
      <ServiceShape href="/icons/azure/application-gateways.svg" cx={130} y={148} size={30} label="App Gateway" detail="Public IP · HTTP 80" />

      <GroupShape x={20} y={230} width={220} height={104} stroke="#8a8886" dashed icon="/icons/azure/subnet.svg" iconStyle="inset" label="snet-app" />
      <Range x={234} y={246} text="10.10.1.0/24" />
      <Connector d="M115 163 H30 V262 H55" />
      <Connector d="M145 163 H244 V262 H205" />
      <ConnectorLabel x={150} y={227} text="TCP 8080" />
      <ServiceShape href="/icons/azure/virtual-machine.svg" cx={70} y={254} size={30} label="vm-app-1" detail="No public IP" />
      <ServiceShape href="/icons/azure/virtual-machine.svg" cx={190} y={254} size={30} label="vm-app-2" detail="No public IP" />
      <image href="/icons/azure/network-security-groups.svg" x={220} y={314} width={16} height={16} />
      <text x={216} y={326} textAnchor="end" fontSize={9.5} fontWeight={600} fill={INK}>
        nsg-app
      </text>

      <GroupShape x={20} y={346} width={220} height={116} stroke="#8a8886" dashed icon="/icons/azure/subnet.svg" iconStyle="inset" label="snet-data" />
      <Range x={234} y={362} text="10.10.2.0/24" />
      <Connector d="M55 276 H46 V386 H76" />
      <ConnectorLabel x={50} y={342} text="TCP 1433" />
      <ServiceShape href="/icons/azure/network-interfaces.svg" cx={90} y={372} size={28} label="pe-sql-booking" detail="10.10.2.4" />
      <image href="/icons/azure/network-security-groups.svg" x={118} y={424} width={18} height={18} />
      <NoteShape x={140} y={404} width={94} height={48} tone="warning" lines={["nsg-data", "allow snet-app", "deny VNet 1433"]} />

      <Connector d="M106 386 H265" />
      <ConnectorLabel x={150} y={381} text="Private Link" />
      <ServiceShape href="/icons/azure/sql-database.svg" cx={282} y={371} size={30} label="Azure SQL" detail="Public off" />
    </Canvas>
  );
}

export const diagram: LabDiagram = {
  label: "Architecture: Application Gateway faces the internet, private VMs run the app, and Azure SQL is only reachable through a private endpoint",
  Diagram: AzureDiagram,
  legend: [
    { tone: "ok", text: "Visitors reach only Application Gateway, which forwards to the app VMs on port 8080" },
    { tone: "blocked", text: "The VMs have no public IPs, and SQL has public network access turned off" },
    { tone: "setting", text: "nsg-data allows 1433 from snet-app and denies the rest of the virtual network" },
  ],
};
