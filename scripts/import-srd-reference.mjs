import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const outputDir = path.join(process.cwd(), "data/knowledge/reference");
const sources = [
  {
    year: "2014", rulesetId: "dnd5e-2014", sourceId: "wotc-srd-5.1", licenseId: "cc-by-4.0",
    repository: "oldmanumby/dnd.srd.5.1", commit: "cecde944c90b50e630aad031b76af35933805013", branch: "main",
  },
  {
    year: "2024", rulesetId: "dnd5e-2024", sourceId: "wotc-srd-5.2.1", licenseId: "cc-by-4.0",
    repository: "downfallx/dnd-5e-srd-markdown", commit: "1b4b99dcb786cdd1a2fb26f8acec1551191f1ca4", branch: "master",
  },
];

const slugify = (value) => value.normalize("NFKD").toLowerCase()
  .replace(/[’']/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const cleanMarkdown = (value) => value
  .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
  .replace(/\r\n/g, "\n").trim();

function categoryFor(file) {
  const p = file.toLowerCase();
  if (p.includes("spell")) return "spells";
  if (p.includes("monster") || p.includes("animal")) return "bestiary";
  if (p.includes("magic_item") || p.includes("magic-item")) return "magic-items";
  if (p.includes("equipment") || p.includes("weapon") || p.includes("armor")) return "equipment";
  if (p.includes("class")) return "classes";
  if (p.includes("race") || p.includes("species") || p.includes("origin")) return "origins";
  if (p.includes("feat")) return "feats";
  if (p.includes("background")) return "backgrounds";
  if (p.includes("glossary")) return "glossary";
  if (p.includes("gameplay") || p.includes("playing-the-game") || p.includes("adventuring")) return "mechanics";
  return "reference";
}

function sectionsFor(file, markdown, year) {
  const singleEntity = /(?:Spells_Each|Monsters_Each|Items_Each|Magic_Items_Each|Races_Each)\//i.test(file);
  const lines = markdown.split("\n");
  const headings = [];
  for (let i = 0; i < lines.length; i++) {
    const match = /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(lines[i]);
    if (match) headings.push({ line: i, level: match[1].length, title: match[2].replace(/\s+\{.*$/, "").trim() });
  }
  if (!headings.length) return [{ title: path.basename(file, ".md"), markdown, anchor: 0 }];
  if (singleEntity) return [{ title: headings[0].title, markdown, anchor: headings[0].line }];
  const maxLevel = 4;
  const selected = headings.filter((h) => h.level <= maxLevel);
  if (!selected.length) return [{ title: headings[0].title, markdown }];
  return selected.map((heading, index) => {
    const next = selected[index + 1];
    return { title: heading.title, anchor: heading.line, markdown: lines.slice(heading.line, next ? next.line : lines.length).join("\n").trim() };
  }).filter((entry) => entry.markdown.length > 30);
}

function collectMarkdown(directory, prefix = "") {
  const found = [];
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const relative = path.posix.join(prefix, entry.name);
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) found.push(...collectMarkdown(absolute, relative));
    else if (entry.isFile() && entry.name.toLowerCase().endsWith(".md") &&
      !relative.startsWith(".github/") &&
      !["README.md", "Legal.md", "CHANGELOG.md", "CONTRIBUTING.md"].includes(entry.name)) {
      found.push({ path: relative, absolute });
    }
  }
  return found;
}

fs.mkdirSync(outputDir, { recursive: true });

for (const source of sources) {
  const checkout = path.join("/tmp", "tavern-srd-" + source.year);
  fs.rmSync(checkout, { recursive: true, force: true });
  execFileSync("git", ["clone", "--quiet", "--depth", "1", "--branch", source.branch,
    "https://github.com/" + source.repository + ".git", checkout], { stdio: "inherit" });
  const actualCommit = execFileSync("git", ["-C", checkout, "rev-parse", "HEAD"], { encoding: "utf8" }).trim();
  if (actualCommit !== source.commit) throw new Error("Pinned source commit mismatch for " + source.year + ": " + actualCommit);
  const files = collectMarkdown(checkout);
  const documents = files.map((file) => ({
    file, markdown: cleanMarkdown(fs.readFileSync(file.absolute, "utf8")),
  }));
  const records = [];
  for (const document of documents) {
    for (const section of sectionsFor(document.file.path, document.markdown, source.year)) {
      const category = categoryFor(document.file.path);
      const sourcePath = document.file.path;
      const id = source.rulesetId + ".reference." +
        slugify(sourcePath.replace(/\.md$/i, "")) + "." + slugify(section.title) + "." + (section.anchor ?? 0);
      const firstParagraph = section.markdown.split(/\n\s*\n/).find((part) =>
        part.trim() && !/^(?:#|\||[-*]\s|>)/.test(part.trim())
      ) || section.title;
      const summary = firstParagraph.replace(/[\`*_>#\[\]()]/g, "").replace(/\s+/g, " ").trim().slice(0, 280) || section.title;
      records.push({
        id, type: "rule", rulesetId: source.rulesetId, name: section.title,
        aliases: [], summary, tags: ["reference", category, source.year],
        relations: [], sourceId: source.sourceId, licenseId: source.licenseId,
        content: {
          documentType: category, sourcePath, sourceRepository: source.repository,
          sourceCommit: source.commit, markdown: section.markdown,
        },
      });
    }
  }
  const unique = new Set();
  for (const record of records) {
    if (unique.has(record.id)) throw new Error("Duplicate generated ID: " + record.id);
    unique.add(record.id);
  }
  const destination = path.join(outputDir, source.year + ".json");
  fs.writeFileSync(destination, JSON.stringify({
    rulesetId: source.rulesetId, sourceRepository: source.repository,
    sourceCommit: source.commit, documentCount: documents.length,
    recordCount: records.length, records,
  }, null, 2) + "\n");
  console.log("SRD " + source.year + ": " + documents.length + " source documents -> " + records.length + " searchable reference records.");
}
