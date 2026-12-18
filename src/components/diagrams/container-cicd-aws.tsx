import { Canvas, Connector, ConnectorLabel, GroupShape, ServiceShape, type LabDiagram } from "./kit";

function AwsDiagram() {
  return (
    <Canvas
      width={340}
      height={418}
      title="AWS architecture: developers push to the booking-web source repository (simulated). The push starts the booking-web-pipeline in AWS CodePipeline in us-east-1, with Source, Build and Deploy stages. The Build stage runs the booking-web-build CodeBuild project, which runs npm test before docker build and pushes the image, tagged with the commit, to the private booking-web repository in Amazon ECR. The Deploy stage updates the booking-web-svc service in Amazon ECS, which pulls the new image and rolls its 2 Fargate tasks to it."
    >
      <ServiceShape href="/icons/aws/users.svg" cx={50} y={4} size={32} label="Developers" detail="git push to main" />
      <Connector d="M70 20 H148" />
      <ServiceShape href="/icons/aws/document.svg" cx={170} y={4} size={32} label="booking-web" detail="Source repo (simulated)" />
      <Connector d="M170 72 V126" />
      <ConnectorLabel x={176} y={96} text="push trigger" />

      <GroupShape x={4} y={86} width={332} height={326} stroke="#242f3e" icon="/icons/aws/group-aws-cloud.svg" iconStyle="corner" label="AWS Cloud" />
      <GroupShape
        x={12}
        y={110}
        width={316}
        height={296}
        stroke="#00a4a6"
        dashed
        icon="/icons/aws/group-region.svg"
        iconStyle="corner"
        label="Region · us-east-1"
        labelColor="#007a7c"
      />

      <ServiceShape href="/icons/aws/codepipeline.svg" cx={170} y={128} size={36} label="CodePipeline" detail="Source · Build · Deploy" />
      <Connector d="M152 146 H80 V218" />
      <ConnectorLabel x={92} y={140} text="build" />
      <Connector d="M188 146 H320 V352 H302" />
      <ConnectorLabel x={196} y={140} text="deploy" />

      <ServiceShape href="/icons/aws/codebuild.svg" cx={80} y={222} size={36} label="CodeBuild" detail="npm test, docker build" />
      <Connector d="M100 240 H238" />
      <ConnectorLabel x={128} y={234} text="docker push" />
      <ServiceShape href="/icons/aws/ecr-image.svg" cx={260} y={222} size={36} label="ECR booking-web" detail="Immutable tags" />
      <Connector d="M260 292 V302" dashed />
      <ConnectorLabel x={266} y={300} text="pull" />

      <GroupShape
        x={40}
        y={304}
        width={260}
        height={96}
        stroke="#ed7100"
        dashed
        icon="/icons/aws/fargate.svg"
        iconStyle="corner"
        label="ECS service booking-web-svc"
        labelColor="#b45309"
      />
      <ServiceShape href="/icons/aws/ecs-task.svg" cx={130} y={330} size={28} label="Task 1" detail="web · port 8080" />
      <ServiceShape href="/icons/aws/ecs-task.svg" cx={220} y={330} size={28} label="Task 2" detail="web · port 8080" />
    </Canvas>
  );
}

export const diagram: LabDiagram = {
  label: "Architecture: CodePipeline tests and builds each commit with CodeBuild, stores the image in ECR and rolls it out to an ECS Fargate service",
  Diagram: AwsDiagram,
  legend: [
    { tone: "ok", text: "Each push runs Source, Build and Deploy, and ECS rolls its 2 Fargate tasks to the new image" },
    { tone: "blocked", text: "A failing npm test stops the build in pre_build, so no image is pushed and nothing deploys" },
    { tone: "setting", text: "Privileged mode, ECR push permissions and REPOSITORY_URI let CodeBuild build and push the image" },
  ],
};
