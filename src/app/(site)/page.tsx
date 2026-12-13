import Link from "next/link";

const benefits = [
  {
    number: "01",
    title: "No account. No bill.",
    body: "Build in a simplified simulator that runs in your browser. Nothing touches a real AWS or Azure account, and nothing can run up a charge.",
  },
  {
    number: "02",
    title: "One project, two clouds",
    body: "Run the same project with AWS terms or Azure terms. Compare the services without signing up for either platform.",
  },
  {
    number: "03",
    title: "Proof, not just a badge",
    body: "Keep a project page with your resources, your decisions, and a clear simulated-work label. It is something you can explain in an interview.",
  },
];

const path = [
  {
    number: "1",
    title: "Choose your cloud",
    body: "Start with AWS or Microsoft Azure. The lab teaches the provider-specific names without asking you to create an account.",
  },
  {
    number: "2",
    title: "Build with guidance",
    body: "Follow five short steps. The simulator checks each result, so you can try again when a setting is wrong.",
  },
  {
    number: "3",
    title: "Keep the project page",
    body: "Your finished resources and the choices you made become a page in your portfolio. Your progress stays in this browser in the prototype.",
  },
];

export default function Home() {
  return (
    <div>
      <section className="hero-sky relative overflow-hidden text-white">
        <div className="hero-stars absolute inset-0" aria-hidden="true" />
        <div className="relative mx-auto grid w-full max-w-[73.75rem] gap-12 px-5 pb-40 pt-16 sm:px-6 sm:pt-20 lg:grid-cols-[minmax(0,1fr)_minmax(380px,0.82fr)] lg:items-center lg:pb-44 min-[1200px]:px-10">
          <div>
            <p className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-medium text-white/90">
              <span className="size-1.5 rounded-full bg-[#9db9e6]" aria-hidden="true" />
              Free for career switchers · No cloud account needed
            </p>
            <h1 className="mt-6 max-w-[918px] text-[clamp(2.55rem,5.2vw,4.25rem)] font-semibold leading-[1.08] tracking-[-0.025em]">
              Build your first cloud project.{" "}
              <span className="text-[#cfe7ff]">Keep the proof.</span>
            </h1>
            <p className="mt-6 max-w-[600px] text-[1.15rem] leading-[1.6] text-white/[0.86]">
              Complete a guided lab in your browser, then turn what you built
              into a project page you can show a recruiter. No card. No surprise
              bill.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link
                href="/labs/static-website"
                className="inline-flex min-h-[3.25rem] items-center justify-center rounded-full bg-white px-6 py-3 text-center text-[15px] font-semibold text-[#142d4e] shadow-[0_10px_28px_-12px_rgb(4_12_32/0.55)] transition hover:bg-[#edf3ff]"
              >
                Start Lab 1: Host a static website
              </Link>
              <Link
                href="/labs"
                className="inline-flex min-h-[3.25rem] items-center justify-center rounded-full border border-white/[0.38] bg-[#0b1b32]/60 px-6 py-3 text-center text-[15px] font-semibold text-white transition hover:border-white hover:bg-[#0b1b32]/80"
              >
                Browse labs
              </Link>
            </div>
            <p className="mt-5 text-sm text-white/60">
              About 30 minutes · Progress saved in this browser
            </p>
          </div>

          <div className="rounded-2xl bg-white p-6 text-[#142d4e] shadow-[var(--td-shadow-float)] sm:p-8">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-[#2453d4]">
                  Lab 1 · About 30 minutes
                </p>
                <h2 className="mt-2 text-[clamp(1.35rem,2vw,1.75rem)] font-semibold leading-tight tracking-tight">
                  Host a static website
                </h2>
              </div>
              <span className="shrink-0 rounded-full bg-[#edf3ff] px-3 py-1 text-xs font-medium text-[#1d42b0]">
                Simulated
              </span>
            </div>
            <p className="mt-4 text-sm leading-6 text-[#4b607a]">
              Choose AWS or Azure, build the site, and keep the decisions you
              made as a portfolio project.
            </p>
            <div className="mt-6 space-y-3">
              <div className="flex items-center gap-3 rounded-xl bg-[#f1f5fc] p-4">
                <span className="grid size-8 shrink-0 place-items-center rounded-full border border-[#bfd0e7] bg-white text-xs font-semibold text-[#2453d4]">
                  1
                </span>
                <div>
                  <p className="text-sm font-medium">Create object storage</p>
                  <p className="mt-0.5 text-xs leading-5 text-[#4b607a]">
                    Amazon S3 or Azure Blob Storage
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-3 rounded-xl bg-[#f1f5fc] p-4">
                <span className="grid size-8 shrink-0 place-items-center rounded-full border border-[#bfd0e7] bg-white text-xs font-semibold text-[#2453d4]">
                  2
                </span>
                <div>
                  <p className="text-sm font-medium">Upload and configure</p>
                  <p className="mt-0.5 text-xs leading-5 text-[#4b607a]">
                    Turn on hosting and visitor access
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-3 rounded-xl border border-[#2453d4]/20 bg-[#edf3ff] p-4">
                <span className="grid size-8 shrink-0 place-items-center rounded-full bg-[#2453d4] text-xs font-semibold text-white">
                  ✓
                </span>
                <div>
                  <p className="text-sm font-medium">Keep your project page</p>
                  <p className="mt-0.5 text-xs leading-5 text-[#4b607a]">
                    Show your choices, not just a badge
                  </p>
                </div>
              </div>
            </div>
            <p className="mt-5 border-t border-[#d7e2f2] pt-4 text-xs leading-5 text-[#536780]">
              No real AWS or Azure resources are created. Your project page says
              so.
            </p>
          </div>
        </div>
        <div className="hero-seam absolute inset-x-0 bottom-0 h-32" aria-hidden="true" />
      </section>

      <section className="mx-auto w-full max-w-[73.75rem] px-5 py-20 text-center sm:px-6 sm:py-24 min-[1200px]:px-10">
        <p className="text-sm font-semibold text-[#2453d4]">
          Why Portfolio Labs
        </p>
        <h2 className="mx-auto mt-3 max-w-3xl text-[clamp(1.85rem,3.3vw,3rem)] font-semibold leading-[1.12] tracking-[-0.025em] text-[#111]">
          The proof you need, without the cloud bill.
        </h2>
        <p className="mx-auto mt-5 max-w-2xl text-base leading-7 text-[#4b607a]">
          Beginner cloud projects should leave you with more than a completion
          screen. Build something, make the decisions, and keep a page that
          shows them.
        </p>
        <div className="mt-12 grid gap-5 text-left md:grid-cols-3">
          {benefits.map((benefit) => (
            <article
              key={benefit.number}
              className="rounded-2xl bg-white p-7 shadow-[var(--td-shadow-lift)]"
            >
              <p className="font-mono text-sm font-medium text-[#2453d4]">
                {benefit.number}
              </p>
              <h3 className="mt-5 text-[1.375rem] font-semibold leading-snug tracking-tight text-[#111]">
                {benefit.title}
              </h3>
              <p className="mt-3 text-[15px] leading-7 text-[#4b607a]">
                {benefit.body}
              </p>
            </article>
          ))}
        </div>
      </section>

      <section id="how-it-works" className="bg-white">
        <div className="mx-auto grid w-full max-w-[73.75rem] gap-12 px-5 py-20 sm:px-6 sm:py-24 lg:grid-cols-[0.85fr_1.15fr] lg:gap-20 min-[1200px]:px-10">
          <div>
            <p className="text-sm font-semibold text-[#2453d4]">
              Your path to a portfolio
            </p>
            <h2 className="mt-3 text-[clamp(1.85rem,3.3vw,3rem)] font-semibold leading-[1.12] tracking-[-0.025em] text-[#111]">
              From first lab to first project page.
            </h2>
            <p className="mt-5 max-w-md text-base leading-7 text-[#4b607a]">
              Start small. Each lab adds a project and gives you more to talk
              about when someone asks what you have built.
            </p>
          </div>
          <ol>
            {path.map((step, index) => (
              <li
                key={step.number}
                className={`grid gap-4 py-7 sm:grid-cols-[48px_1fr] ${
                  index === 0 ? "pt-0" : "border-t border-[#d7e2f2]"
                }`}
              >
                <span className="grid size-10 place-items-center rounded-full bg-[#edf3ff] text-sm font-semibold text-[#2453d4]">
                  {step.number}
                </span>
                <div>
                  <h3 className="text-[1.375rem] font-semibold leading-snug tracking-tight text-[#111]">
                    {step.title}
                  </h3>
                  <p className="mt-2 text-[15px] leading-7 text-[#4b607a]">
                    {step.body}
                  </p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="mx-auto w-full max-w-[73.75rem] px-5 py-20 text-center sm:px-6 sm:py-24 min-[1200px]:px-10">
        <h2 className="mx-auto max-w-4xl text-[clamp(2rem,4vw,3.5rem)] font-semibold leading-[1.08] tracking-[-0.025em] text-[#111]">
          Ready to build your first cloud project?
        </h2>
        <p className="mx-auto mt-5 max-w-xl text-base leading-7 text-[#4b607a]">
          Start with a static website. Choose AWS or Azure when you get there.
        </p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <Link
            href="/labs/static-website"
            className="inline-flex min-h-[3.25rem] items-center justify-center rounded-full bg-[#2453d4] px-6 py-3 text-[15px] font-semibold text-white shadow-[0_4px_10px_-6px_rgb(36_83_212/0.5)] transition hover:bg-[#1d42b0]"
          >
            Build my first project
          </Link>
          <Link
            href="/labs"
            className="inline-flex min-h-[3.25rem] items-center justify-center rounded-full border border-[#bfd0e7] bg-white px-6 py-3 text-[15px] font-semibold text-[#142d4e] transition hover:border-[#2453d4] hover:text-[#2453d4]"
          >
            View all labs
          </Link>
        </div>
      </section>
    </div>
  );
}
