import { Document, Font, Image as PdfImage, Link, Page, StyleSheet, Text, View, type DocumentProps } from "@react-pdf/renderer";
import type { ReactElement, ReactNode } from "react";
import type { CompletedProject, PortfolioProfile, ProjectWriteUp } from "@/lib/labs/types";

/* TD Studio document template: paper/ink neutrals with a navy brand color. */
const navy = "#1c4587";
const navyTint = "#f3f6fb";
const ink = "#1b1b1b";
const ink2 = "#4a4a4a";
const muted = "#545454";
const paper2 = "#f5f5f5";
const paper3 = "#e8e8e8";
const edge = "#d4d4d4";
const rule = "#e5e5e5";
const link = "#1155cc";
const ready = "#157f3c";
const readyBg = "#e9f7ee";

const FONT = "Roboto";
/** US Letter height in points. Fixed elements are placed from the top because react-pdf misplaces bottom-anchored elements. */
const PAGE_HEIGHT = 792;
/** 0.5in page margins, as in the TD Studio template. */
const MARGIN = 36;
const FOOTER_TOP = PAGE_HEIGHT - MARGIN - 22;
export const PORTAL_URL = "https://portal.tutorialsdojo.com/";

let fontsRegistered = false;

/** Registers Roboto. Needs the site's origin to load it. */
export function registerPdfFonts(origin: string): void {
  if (fontsRegistered) {
    return;
  }
  fontsRegistered = true;
  const url = (file: string) => `${origin}/pdf-fonts/${file}`;
  Font.register({
    family: FONT,
    fonts: [
      { src: url("roboto-400-normal.woff"), fontWeight: 400 },
      { src: url("roboto-400-italic.woff"), fontWeight: 400, fontStyle: "italic" },
      { src: url("roboto-700-normal.woff"), fontWeight: 700 },
      { src: url("roboto-700-italic.woff"), fontWeight: 700, fontStyle: "italic" },
    ],
  });
  Font.registerHyphenationCallback((word) => [word]);
}

const styles = StyleSheet.create({
  page: {
    paddingTop: MARGIN + 44,
    paddingBottom: MARGIN + 40,
    paddingHorizontal: MARGIN + 18,
    fontFamily: FONT,
    fontSize: 10,
    lineHeight: 1.6,
    color: ink,
    backgroundColor: "#ffffff",
  },

  // Cover page.
  coverPage: {
    paddingTop: MARGIN + 48,
    paddingBottom: MARGIN + 40,
    paddingHorizontal: MARGIN + 30,
    fontFamily: FONT,
    fontSize: 10,
    lineHeight: 1.6,
    color: ink,
    backgroundColor: "#ffffff",
  },
  // The brand sits high; the title drops to the upper third so the page doesn't read top-heavy.
  coverBrand: { flexDirection: "row", alignItems: "center", marginBottom: 120 },
  coverLogo: { width: 34, height: 34, marginRight: 10 },
  coverBrandBox: {
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 4,
    backgroundColor: navy,
    color: "#ffffff",
    fontSize: 11,
    fontWeight: 700,
  },
  coverTitle: { maxWidth: 380, fontSize: 28, fontWeight: 700, lineHeight: 1.15, letterSpacing: -0.5, color: navy },
  coverSubtitle: { marginTop: 12, fontSize: 13, color: ink2 },
  coverAuthor: { marginTop: 2, fontSize: 11, color: muted },
  card: {
    marginTop: 36,
    borderWidth: 0.75,
    borderColor: edge,
    borderRadius: 8,
    paddingTop: 14,
    paddingHorizontal: 18,
    paddingBottom: 4,
  },
  cardHeader: { marginBottom: 6, fontSize: 12, fontWeight: 700, color: navy },
  // Facts sit in a two-column grid so each label stays next to its value.
  factGrid: { flexDirection: "row", flexWrap: "wrap" },
  fact: { width: "50%", paddingVertical: 8, paddingRight: 12, borderTopWidth: 0.5, borderTopColor: rule },
  factLabel: { fontSize: 8.5, color: muted },
  factValue: { marginTop: 1, fontSize: 11, fontWeight: 700, color: ink },
  coverMeta: { marginTop: "auto", paddingTop: 24, borderTopWidth: 0.75, borderTopColor: rule },
  badge: {
    alignSelf: "flex-start",
    paddingVertical: 3,
    paddingHorizontal: 10,
    borderRadius: 11,
    backgroundColor: readyBg,
    color: ready,
    fontSize: 8.5,
    fontWeight: 700,
    lineHeight: 1.3,
  },
  coverNote: { marginTop: 8, fontSize: 9, color: ink2 },

  // Running header on content pages.
  header: {
    position: "absolute",
    top: MARGIN,
    left: MARGIN + 18,
    right: MARGIN + 18,
    paddingBottom: 8,
    borderBottomWidth: 0.75,
    borderBottomColor: rule,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  headerTitle: { fontSize: 8.5, color: muted, maxWidth: "75%" },
  headerBrand: { fontSize: 8.5, fontWeight: 700, color: navy },

  // Headings and text.
  h1: {
    marginBottom: 14,
    paddingBottom: 8,
    borderBottomWidth: 0.75,
    borderBottomColor: rule,
    fontSize: 20,
    fontWeight: 700,
    lineHeight: 1.2,
    letterSpacing: -0.4,
    color: navy,
  },
  section: { marginTop: 18 },
  h2: { marginBottom: 8, fontSize: 14, fontWeight: 700, lineHeight: 1.25, color: navy },
  paragraph: { marginBottom: 4 },
  label: { marginBottom: 3, fontSize: 7.75, fontWeight: 700, letterSpacing: 0.6, color: muted, textTransform: "uppercase" },

  // Scenario box: a navy-tinted panel with a full hairline border.
  scenario: {
    backgroundColor: navyTint,
    borderWidth: 0.75,
    borderColor: "#d6dfee",
    borderRadius: 6,
    paddingVertical: 10,
    paddingHorizontal: 14,
  },
  scenarioTitle: { marginBottom: 4, fontSize: 8, fontWeight: 700, letterSpacing: 0.6, color: navy, textTransform: "uppercase" },

  // Chips.
  chips: { flexDirection: "row", flexWrap: "wrap", marginBottom: 8 },
  chip: {
    marginRight: 5,
    marginBottom: 5,
    paddingVertical: 2,
    paddingHorizontal: 7,
    borderWidth: 0.75,
    borderColor: navy,
    borderRadius: 4,
    backgroundColor: navyTint,
    color: navy,
    fontSize: 8.25,
    lineHeight: 1.3,
  },

  // Table with a navy header row and zebra stripes.
  table: { borderWidth: 0.75, borderColor: edge, borderRadius: 6 },
  tableHead: {
    flexDirection: "row",
    backgroundColor: navy,
    borderTopLeftRadius: 5,
    borderTopRightRadius: 5,
  },
  th: { paddingVertical: 6, paddingHorizontal: 10, fontSize: 8.5, fontWeight: 700, color: "#ffffff" },
  tr: { flexDirection: "row", borderTopWidth: 0.5, borderTopColor: rule },
  trEven: { backgroundColor: paper2 },
  td: { paddingVertical: 6, paddingHorizontal: 10, fontSize: 9 },
  colLabel: { width: "32%", color: muted },
  colValue: { flex: 1, fontWeight: 700 },

  // Reflection cards.
  reflectionHead: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between" },
  duration: { fontSize: 9, fontWeight: 700, color: muted },
  reflectionRow: { flexDirection: "row" },
  reflectionCard: { width: "49%", borderWidth: 0.75, borderColor: edge, borderRadius: 6, padding: 10 },
  reflectionCardRight: { marginLeft: "2%" },
  reflectionLabel: { marginBottom: 3, fontSize: 9, fontWeight: 700, color: navy },
  reflectionText: { fontSize: 9, lineHeight: 1.45, color: ink },

  // Step pages.
  // Generous space before each step, tight space inside it.
  step: { marginTop: 28 },
  stepAfterBreak: { marginTop: 4 },
  stepHeader: { marginBottom: 10, flexDirection: "row", alignItems: "center" },
  stepNo: {
    marginRight: 8,
    paddingVertical: 2,
    paddingHorizontal: 7,
    borderRadius: 4,
    backgroundColor: paper3,
    color: muted,
    fontSize: 8.5,
    fontWeight: 700,
    lineHeight: 1.3,
  },
  stepHeading: { flex: 1, fontSize: 15, fontWeight: 700, lineHeight: 1.25, color: navy },
  imageFrame: { padding: 6, borderWidth: 0.75, borderColor: edge, borderRadius: 6, backgroundColor: paper2 },
  image: { width: "100%", maxHeight: 380, objectFit: "contain" },
  imageCaption: { marginTop: 4, textAlign: "center", fontSize: 7.75, fontStyle: "italic", color: muted },
  answerBox: { marginTop: 10 },
  question: { marginBottom: 5, fontSize: 9, fontStyle: "italic", color: muted },
  answerText: { fontSize: 9.75, color: ink },

  // Footer: rule, credit and portal link on the left, page number on the right.
  footer: {
    position: "absolute",
    top: FOOTER_TOP,
    left: MARGIN + 18,
    right: MARGIN + 18,
    paddingTop: 8,
    borderTopWidth: 0.75,
    borderTopColor: rule,
    flexDirection: "row",
    fontSize: 8,
    color: muted,
  },
  footerLink: { color: link, textDecoration: "underline" },
  pageNumber: {
    position: "absolute",
    top: FOOTER_TOP + 8.75,
    right: MARGIN + 18,
    width: 60,
    textAlign: "right",
    fontSize: 8,
    color: muted,
  },
});

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
}

type ParagraphStyle = typeof styles.reflectionText | typeof styles.answerText;

function Paragraphs({ text: value, style }: { text: string; style?: ParagraphStyle }) {
  return (
    <>
      {value
        .split(/\n+/)
        .filter((part) => part.trim())
        .map((part, index) => (
          <Text key={index} style={[styles.paragraph, style]}>
            {part.trim()}
          </Text>
        ))}
    </>
  );
}

function Chips({ values }: { values: string[] }) {
  return (
    <View style={styles.chips}>
      {values.map((value) => (
        <Text key={value} style={styles.chip}>
          {value}
        </Text>
      ))}
    </View>
  );
}

function Section({ title, children, aside }: { title: string; children: ReactNode; aside?: ReactNode }) {
  return (
    <View style={styles.section} wrap={false}>
      <View style={styles.reflectionHead}>
        <Text style={styles.h2}>{title}</Text>
        {aside}
      </View>
      {children}
    </View>
  );
}

function ResourceTable({ project }: { project: CompletedProject }) {
  return (
    <Section title="What I built">
      <View style={styles.table}>
        <View style={styles.tableHead}>
          <Text style={[styles.th, styles.colLabel, { color: "#ffffff" }]}>Resource</Text>
          <Text style={[styles.th, styles.colValue]}>Value</Text>
        </View>
        {project.resources.map((resource, index) => (
          <View key={resource.label} style={index % 2 === 1 ? [styles.tr, styles.trEven] : styles.tr}>
            <Text style={[styles.td, styles.colLabel]}>{resource.label}</Text>
            <Text style={[styles.td, styles.colValue]}>{resource.value}</Text>
          </View>
        ))}
      </View>
    </Section>
  );
}

function Reflection({ writeUp }: { writeUp: ProjectWriteUp }) {
  return (
    <Section title="Project reflection" aside={<Text style={styles.duration}>{writeUp.minutes} min</Text>}>
      <View style={styles.reflectionRow}>
        <View style={styles.reflectionCard}>
          <Text style={styles.reflectionLabel}>Most challenging</Text>
          <Paragraphs text={writeUp.hardest} style={styles.reflectionText} />
        </View>
        <View style={[styles.reflectionCard, styles.reflectionCardRight]}>
          <Text style={styles.reflectionLabel}>Most rewarding</Text>
          <Paragraphs text={writeUp.rewarding} style={styles.reflectionText} />
        </View>
      </View>
    </Section>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.fact}>
      <Text style={styles.factLabel}>{label}</Text>
      <Text style={styles.factValue}>{value}</Text>
    </View>
  );
}

function Footer() {
  return (
    <>
      <View style={styles.footer} fixed>
        <Text>Generated by Portfolio Labs · </Text>
        <Link src={PORTAL_URL}>
          <Text style={styles.footerLink}>{PORTAL_URL}</Text>
        </Link>
      </View>
      <Text style={styles.pageNumber} render={({ pageNumber }) => `Page ${pageNumber}`} fixed />
    </>
  );
}

export function ProjectDocument({
  project,
  profile,
  images,
  logo,
}: {
  project: CompletedProject;
  profile: PortfolioProfile;
  images: Record<string, string>;
  /** The Tutorials Dojo mark as a data URL. */
  logo?: string;
}): ReactElement<DocumentProps> {
  const writeUp = project.writeUp;
  const labLine = `Lab ${project.labNumber}: ${project.labTitle}`;
  const details: { label: string; value: string }[] = [
    { label: "Cloud", value: project.providerName },
    { label: "Primary service", value: project.serviceName },
    { label: "Completed", value: formatDate(project.completedAt) },
    ...(writeUp ? [{ label: "Duration", value: `${writeUp.minutes} min` }] : []),
  ];

  return (
    <Document
      title={project.projectTitle}
      author={profile.displayName}
      subject={`${project.labTitle} (${project.providerName})`}
      creator="Portfolio Labs by Tutorials Dojo"
      producer="Portfolio Labs by Tutorials Dojo"
    >
      {/* Cover page */}
      <Page size="LETTER" style={styles.coverPage}>
        <View style={styles.coverBrand}>
          {logo && <PdfImage src={logo} style={styles.coverLogo} />}
          <Text style={styles.coverBrandBox}>Portfolio Labs</Text>
        </View>

        <Text style={styles.coverTitle}>{project.projectTitle}</Text>
        <Text style={styles.coverSubtitle}>{labLine}</Text>
        {profile.displayName ? (
          <Text style={styles.coverAuthor}>
            {profile.displayName}
            {profile.headline ? `  ·  ${profile.headline}` : ""}
          </Text>
        ) : null}

        <View style={styles.card} wrap={false}>
          <Text style={styles.cardHeader}>Project at a glance</Text>
          <View style={styles.factGrid}>
            {details.map((row) => (
              <Fact key={row.label} label={row.label} value={row.value} />
            ))}
          </View>
        </View>

        <View style={styles.coverMeta}>
          <Text style={styles.badge}>Completed in a simulated environment</Text>
          <Text style={styles.coverNote}>
            This project was completed in a simulated cloud console. No real cloud resources were created or billed.
          </Text>
        </View>
        <Footer />
      </Page>

      {/* Write-up pages */}
      <Page size="LETTER" style={styles.page}>
        <View style={styles.header} fixed>
          <Text style={styles.headerTitle}>{labLine}</Text>
          <Text style={styles.headerBrand}>Portfolio Labs</Text>
        </View>

        <Text style={styles.h1}>Project summary</Text>

        {writeUp && (
          <>
            <View wrap={false}>
              <Text style={styles.h2}>Project overview</Text>
              <View style={styles.scenario}>
                <Paragraphs text={writeUp.intro} />
              </View>
            </View>

            <Section title="Tools and concepts">
              <Text style={styles.label}>Services used</Text>
              <Chips values={writeUp.services} />
              <Text style={styles.label}>Skills practised</Text>
              <Chips values={writeUp.concepts} />
            </Section>
          </>
        )}

        <ResourceTable project={project} />
        {writeUp && <Reflection writeUp={writeUp} />}

        {writeUp?.sections.map((section, index) => {
          const image = section.imageKey ? images[section.imageKey] : undefined;
          // Steps start on a new page when they carry a screenshot, and the first step always does.
          const pageStart = Boolean(image) || index === 0;
          const header = (
            <View style={styles.stepHeader}>
              <Text style={styles.stepNo}>Step {index + 1}</Text>
              <Text style={styles.stepHeading}>{section.heading}</Text>
            </View>
          );
          return (
            // Text-only steps never split, so a heading can't be stranded at the bottom of a page.
            <View
              key={section.taskId}
              style={pageStart ? styles.stepAfterBreak : styles.step}
              break={pageStart}
              wrap={Boolean(image)}
            >
              {image ? (
                <View wrap={false}>
                  {header}
                  <View style={styles.imageFrame}>
                    <PdfImage src={image} style={styles.image} />
                    <Text style={styles.imageCaption}>Screenshot captured after completing this step</Text>
                  </View>
                </View>
              ) : (
                header
              )}
              <View style={[styles.scenario, styles.answerBox]} wrap={false}>
                <Text style={styles.scenarioTitle}>What I learned</Text>
                <Text style={styles.question}>{section.question}</Text>
                <Paragraphs text={section.answer} style={styles.answerText} />
              </View>
            </View>
          );
        })}

        <Footer />
      </Page>
    </Document>
  );
}
