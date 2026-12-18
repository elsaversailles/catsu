import { Canvas, Connector, ConnectorLabel, GroupShape, NoteShape, ServiceShape, type LabDiagram } from "./kit";

function AzureDiagram() {
  return (
    <Canvas
      height={404}
      title="Azure architecture: a developer pushes to the main branch of booking-web. A GitHub Actions workflow (simulated) runs the test job first, and the build-and-deploy job needs it. The deploy job signs in with OpenID Connect, builds the image and pushes it to Azure Container Registry, tagged with the commit SHA. The container app ca-booking-web in the Container Apps environment cae-booking pulls the image with its system-assigned managed identity, which has the AcrPull role, and each deploy creates a new revision that gets 100% of traffic. Ingress accepts traffic from anywhere on target port 8080. Everything is in the resource group rg-container-cicd."
    >
      <ServiceShape href="/icons/azure/users.svg" cx={44} y={6} size={32} label="Developer" detail="git push to main" />
      <Connector d="M62 22 H102" />
      <NoteShape x={104} y={8} width={190} height={50} tone="info" lines={["GitHub Actions (simulated)", "test → build-and-deploy", "needs: test gates the deploy"]} />

      <GroupShape x={4} y={86} width={292} height={314} stroke="#8a8886" icon="/icons/azure/resource-groups.svg" iconStyle="inset" label="rg-container-cicd" />
      <Connector d="M210 58 V112" />
      <ConnectorLabel x={216} y={80} text="build & push" />
      <ServiceShape href="/icons/azure/container-registries.svg" cx={210} y={114} size={40} label="Container registry" detail="booking-web:<sha>" />

      <GroupShape x={16} y={206} width={268} height={184} stroke="#8a8886" dashed iconStyle="inset" label="Environment · cae-booking" />
      <Connector d="M210 192 V238" />
      <ConnectorLabel x={216} y={230} text="pull" />
      <ServiceShape href="/icons/azure/entra-id.svg" cx={80} y={246} size={32} label="Managed identity" detail="AcrPull on registry" />
      <Connector d="M98 262 H188" dashed arrow={false} />
      <ServiceShape href="/icons/azure/container-apps.svg" cx={210} y={240} size={40} label="ca-booking-web" detail="Ingress: anywhere → 8080" />
      <Connector d="M210 314 V324" arrow={false} />
      <NoteShape x={56} y={326} width={188} height={50} tone="info" lines={["Revisions (single mode)", "newest revision: 100%", "older revisions: inactive"]} />
    </Canvas>
  );
}

export const diagram: LabDiagram = {
  label: "Architecture: a GitHub Actions workflow (simulated) tests each push, builds the image into Azure Container Registry and deploys it as a new Container Apps revision",
  Diagram: AzureDiagram,
  legend: [
    { tone: "ok", text: "Each push to main runs the test job first, and build-and-deploy runs only when the tests pass" },
    { tone: "blocked", text: "A failing test skips the deploy, so the current revision keeps serving 100% of traffic" },
    { tone: "setting", text: "The app pulls with a managed identity (AcrPull) and the workflow signs in with OpenID Connect, so no passwords are stored" },
  ],
};
