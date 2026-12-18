import { Canvas, Connector, ConnectorLabel, GroupShape, NoteShape, ServiceShape, type LabDiagram } from "./kit";

function AzureDiagram() {
  return (
    <Canvas
      width={364}
      height={392}
      title="Azure architecture: customers check out on the web app app-checkout in Azure App Service, which has a production slot and a staging slot. The app calls the external payment API payments.example.com over HTTP. Its telemetry goes to the Application Insights resource appi-checkout, stored in the Log Analytics workspace log-checkout. A workbook charts requests, failures and response time. An alert rule watches the failed request rate and notifies the on-call engineer by email through an action group. Everything except the payment API is in the resource group rg-checkout."
    >
      <ServiceShape href="/icons/azure/browser.svg" cx={140} y={4} size={34} label="Customers" detail="Checkout in the browser" />
      <Connector d="M140 76 V110" />
      <GroupShape x={4} y={84} width={222} height={300} stroke="#8a8886" icon="/icons/azure/resource-groups.svg" iconStyle="inset" label="rg-checkout" />
      <NoteShape x={10} y={110} width={100} height={50} tone="info" lines={["Deployment slots", "production 2.5.0", "staging 2.4.0"]} />
      <Connector d="M110 132 H120" dashed arrow={false} />
      <ServiceShape href="/icons/azure/app-services.svg" cx={140} y={112} size={40} label="App Service" detail="app-checkout" />
      <Connector d="M160 132 H236" />
      <ConnectorLabel x={176} y={126} text="HTTP" />
      <NoteShape x={236} y={108} width={124} height={50} tone="warning" lines={["Payment API", "payments.example.com", "timeout 300 ms"]} />
      <Connector d="M140 192 V204 H60 V214" dashed />
      <ConnectorLabel x={146} y={202} text="Telemetry" />
      <ServiceShape href="/icons/azure/application-insights.svg" cx={60} y={216} size={36} label="Application Insights" detail="appi-checkout" />
      <Connector d="M80 234 H140" />
      <ServiceShape href="/icons/azure/log-analytics.svg" cx={162} y={216} size={36} label="Log Analytics" detail="log-checkout" />
      <Connector d="M60 288 V298 H40 V308" />
      <Connector d="M60 298 H110 V308" />
      <ServiceShape href="/icons/azure/workbooks.svg" cx={40} y={310} size={30} label="Workbook" detail="Operations" />
      <ServiceShape href="/icons/azure/alerts.svg" cx={110} y={310} size={30} label="Alert rule" detail="Fail rate > 5%" />
      <Connector d="M126 325 H172" />
      <ServiceShape href="/icons/azure/monitor.svg" cx={190} y={310} size={30} label="Action group" detail="Email on-call" />
    </Canvas>
  );
}

export const diagram: LabDiagram = {
  label: "Architecture: App Service telemetry flows to Application Insights, where a workbook, KQL and an alert rule track the failing checkout",
  Diagram: AzureDiagram,
  legend: [
    { tone: "ok", text: "Requests, dependency calls, exceptions and traces from app-checkout flow to Application Insights and its Log Analytics workspace" },
    { tone: "blocked", text: "Build 2.5.0 cancels payment calls after 300 ms, so slow payments fail with PaymentGatewayTimeoutException" },
    { tone: "setting", text: "The alert watches the failure rate and emails on-call; swapping the slots rolls production back to 2.4.0" },
  ],
};
