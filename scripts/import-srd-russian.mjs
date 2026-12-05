import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const source = { repository: "OmnisGM-App/OmnisGM-Rules", commit: "b9ac7f601c16b4f39d7faeef273493412c3e66b5", licenseId: "cc-by-4.0", translationId: "omnisgm-russian-srd" };
const editions = [
  { year: "2014", rulesetId: "dnd5e-2014", directory: "srd-5.1", sourceId: "wotc-srd-5.1" },
  { year: "2024", rulesetId: "dnd5e-2024", directory: "srd-5.2", sourceId: "wotc-srd-5.2.1" },
];
const root = process.cwd();
const checkout = path.join("/tmp", "tavern-omnisgm-rules");
const outputDir = path.join(root, "data/knowledge/localized");
const englishDir = path.join(root, "data/knowledge/reference");
const slug = value => value.normalize("NFKD").toLowerCase().replace(/[’']/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "entry";
const key = value => value.normalize("NFKD").toLowerCase().replace(/[^a-z0-9]+/g, "");
const armorEnglishNames = new Map([
  ["Стёганый доспех", "Padded Armor"], ["Кожаный доспех", "Leather Armor"],
  ["Проклёпанный кожаный доспех", "Studded Leather Armor"], ["Шкурный доспех", "Hide Armor"],
  ["Кольчужная рубаха", "Chain Shirt"], ["Чешуйчатый доспех", "Scale Mail"],
  ["Кираса", "Breastplate"], ["Полулаты", "Half Plate"],
  ["Колечный доспех", "Ring Mail"], ["Кольчуга", "Chain Mail"],
  ["Наборный доспех", "Splint Armor"], ["Латы", "Plate Armor"], ["Щит", "Shield"],
]);
const categoryFor = (file, year) => {
  const p = file.toLowerCase();
  if (p.includes("class")) return "classes";
  if (p.includes("feat")) return "feats";
  if (p.includes("spell")) return "spells";
  if (p.includes("magicitem")) return "magic-items";
  if (p.includes("monster") || p.includes("animal")) return "bestiary";
  if (p.includes("equipment")) return "equipment";
  if (p.includes("race") || p.includes("origin") || p.includes("characterdetails")) return "origins";
  if (p.includes("glossary")) return "glossary";
  if (p.includes("condition") || p.includes("combat") || p.includes("adventur") || p.includes("ability") || p.includes("gameplay") || p.includes("gamemaster") || p.includes("multiclass") || p.includes("playingthegame")) return "mechanics";
  return year === "2014" ? "reference" : "mechanics";
};
const titleFrom = (markdown, file) => {
  const match = /^#{1,6}\s+(.+)$/m.exec(markdown);
  return match ? match[1].trim() : path.basename(file, ".md").replace(/^\d+_/, "").replace(/([a-z])([A-Z])/g, "$1 $2");
};
const summaryFrom = (markdown, fallback) => {
  const text = markdown.split(/\r?\n/).map(line => line.trim()).filter(line => line && !/^#{1,6}\s/.test(line) && !/^\|/.test(line) && !/^(?:Table:|Таблица:)/i.test(line) && !/^[-*+]\s/.test(line) && !/^>/.test(line)).join(" ").replace(/[*_>#\[\]()]/g, "").replace(/\s+/g, " ").trim();
  return (text || fallback).slice(0, 280);
};
const entityHeading = line => {
  const match = /^(#{2,5})\s+(.+?)\s*$/.exec(line);
  if (!match) return null;
  const pair = /^(.+?)\s+\(([^()]+)\)(?:\s+\([^)]*\))?$/.exec(match[2].trim());
  if (!pair || !/[A-Za-z]/.test(pair[2])) return null;
  return { level: match[1].length, title: pair[1].trim(), english: pair[2].trim() };
};
function splitDocument(markdown, file) {
  const lines = markdown.replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n");
  const entities = [];
  for (let i = 0; i < lines.length; i++) {
    const parsed = entityHeading(lines[i]);
    if (parsed) entities.push({ ...parsed, line: i });
  }
  if (!entities.length) return [{ title: titleFrom(markdown, file), markdown: markdown.trim(), aliases: [] }];
  const chunks = [];
  let cursor = 0, gapNumber = 0;
  for (let i = 0; i < entities.length; i++) {
    const entity = entities[i];
    if (entity.line > cursor) {
      const gap = lines.slice(cursor, entity.line).join("\n").trim();
      if (gap.length > 180) chunks.push({ title: gapNumber++ === 0 ? titleFrom(markdown, file) : "Дополнительные правила", markdown: gap, aliases: [] });
    }
    const end = entities[i + 1]?.line ?? lines.length;
    chunks.push({ title: entity.title, markdown: lines.slice(entity.line, end).join("\n").trim(), aliases: [entity.english] });
    cursor = end;
  }
  if (cursor < lines.length) {
    const tail = lines.slice(cursor).join("\n").trim();
    if (tail.length > 180) chunks.push({ title: "Дополнительные правила", markdown: tail, aliases: [] });
  }
  return chunks.filter(chunk => chunk.markdown.length > 30);
}
const armorAliases = {
  "Стёганый доспех": "Padded Armor",
  "Кожаный доспех": "Leather Armor",
  "Проклёпанный кожаный доспех": "Studded Leather Armor",
  "Шкурный доспех": "Hide Armor",
  "Кольчужная рубаха": "Chain Shirt",
  "Чешуйчатый доспех": "Scale Mail",
  "Кираса": "Breastplate",
  "Полулаты": "Half Plate",
  "Колечный доспех": "Ring Mail",
  "Кольчуга": "Chain Mail",
  "Наборный доспех": "Splint Armor",
  "Латы": "Plate Armor",
  "Щит": "Shield",
};
function extractArmorRows(markdown, filePath, edition, usedIds) {
  if (!/Equipment\.md$/i.test(filePath)) return [];
  const section = markdown.split(/^##\s+Доспехи\s*$/mi)[1]?.split(/^##\s+/m)[0] || "";
  const records = [];
  for (const line of section.split(/\r?\n/)) {
    if (!/^\|/.test(line.trim())) continue;
    const cells = line.trim().replace(/^\||\|$/g, "").split("|").map(value => value.trim());
    const russianName = cells[0];
    const englishName = armorAliases[russianName];
    if (!englishName) continue;
    const fallbackId = edition.rulesetId + ".localized." + slug(filePath) + "." + slug(russianName) + ".armor";
    const mappedId = null;
    const id = mappedId && !usedIds.has(mappedId) ? mappedId : fallbackId;
    if (usedIds.has(id)) continue;
    usedIds.add(id);
    const table = [
      "| Доспех | Класс Доспеха (КД) | Сила | Скрытность | Вес | Цена |",
      "|---|---|---|---|---|---|",
      line.trim(),
    ].join("\n");
    records.push({
      id, type: "rule", rulesetId: edition.rulesetId, name: russianName, aliases: [englishName],
      summary: russianName + " · " + (cells[1] || "Данные доспеха"),
      tags: ["reference", "equipment", edition.year, "ru"], relations: [],
      sourceId: edition.sourceId, licenseId: "cc-by-4.0", translationSourceId: source.translationId, translationLicenseId: "cc-by-4.0",
      content: { documentType: "equipment", sourcePath: filePath, sourceRepository: source.repository, sourceCommit: source.commit, markdown: "### " + russianName + " (" + englishName + ")\n\n" + table, language: "ru" },
    });
  }
  return records;
}
function collectFiles(directory, prefix = "") {
  const found = [];
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const relative = path.posix.join(prefix, entry.name), absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) found.push(...collectFiles(absolute, relative));
    else if (entry.isFile() && entry.name.endsWith(".md") && entry.name !== "00_Legal.md") found.push({ path: relative, absolute });
  }
  return found.sort((a, b) => a.path.localeCompare(b.path));
}
function loadEnglishNames(year) {
  const catalog = JSON.parse(fs.readFileSync(path.join(englishDir, year + ".json"), "utf8"));
  const byName = new Map();
  for (const record of catalog.records || []) {
    const normalized = key(record.name);
    if (normalized && !byName.has(normalized)) byName.set(normalized, record.id);
  }
  return byName;
}
fs.rmSync(checkout, { recursive: true, force: true });
fs.mkdirSync(checkout, { recursive: true });
execFileSync("git", ["init", "--quiet", checkout]);
execFileSync("git", ["-C", checkout, "remote", "add", "origin", "https://github.com/" + source.repository + ".git"]);
execFileSync("git", ["-C", checkout, "fetch", "--quiet", "--depth", "1", "origin", source.commit]);
execFileSync("git", ["-C", checkout, "checkout", "--quiet", "--detach", "FETCH_HEAD"]);
const actualCommit = execFileSync("git", ["-C", checkout, "rev-parse", "HEAD"], { encoding: "utf8" }).trim();
if (actualCommit !== source.commit) throw new Error("Pinned OmnisGM source commit mismatch: " + actualCommit);
fs.mkdirSync(outputDir, { recursive: true });
for (const edition of editions) {
  const ruRoot = path.join(checkout, "src/dnd", edition.directory, "ru");
  if (!fs.existsSync(ruRoot)) throw new Error("Missing Russian SRD directory: " + ruRoot);
  const englishNames = loadEnglishNames(edition.year), records = [], usedIds = new Set();
  const priority = file => /MagicItems\.md$/i.test(file) ? 0 : /Spells\.md$/i.test(file) ? 1 : /(MonstersA-Z|Animals)\.md$/i.test(file) ? 2 : /Equipment\.md$/i.test(file) ? 3 : 4;
  const files = collectFiles(ruRoot).sort((a, b) => priority(a.path) - priority(b.path) || a.path.localeCompare(b.path));
  for (const file of files) {
    const markdown = fs.readFileSync(file.absolute, "utf8").trim();
    if (!markdown) continue;
    const category = categoryFor(file.path, edition.year);
    const chunks = splitDocument(markdown, file.path);
    if (category === "equipment" && /\|\s*Доспех\s*\|/i.test(markdown)) {
      const lines = markdown.split(/\r?\n/);
      for (let i = 0; i < lines.length; i++) {
        if (!/^\s*\|\s*Доспех\s*\|/i.test(lines[i])) continue;
        for (let j = i + 2; j < lines.length && /^\s*\|/.test(lines[j]); j++) {
          const cells = lines[j].split("|").slice(1, -1).map(value => value.trim());
          if (cells.length < 6 || !armorEnglishNames.has(cells[0])) continue;
          const english = armorEnglishNames.get(cells[0]);
          chunks.push({
            title: cells[0], aliases: [english],
            markdown: "### " + cells[0] + " (" + english + ")\n\n" + lines[i] + "\n" + lines[i + 1] + "\n" + lines[j],
          });
        }
      }
    }
    chunks.forEach((chunk, index) => {
      const englishName = chunk.aliases[0];
      const isTypedSource =
        (category === "spells" && /Spells\.md$/i.test(file.path)) ||
        (category === "bestiary" && /(MonstersA-Z|Animals)\.md$/i.test(file.path)) ||
        (category === "magic-items" && /MagicItems\.md$/i.test(file.path)) ||
        (category === "equipment" && /Equipment\.md$/i.test(file.path));
      const mappedId = englishName && isTypedSource ? englishNames.get(key(englishName)) : null;
      const fallbackId = edition.rulesetId + ".localized." + slug(file.path) + "." + slug(chunk.title) + "." + index;
      const id = mappedId && !usedIds.has(mappedId) ? mappedId : fallbackId;
      usedIds.add(id);
      records.push({
        id, type: "rule", rulesetId: edition.rulesetId, name: chunk.title, aliases: chunk.aliases,
        summary: summaryFrom(chunk.markdown, chunk.title), tags: ["reference", category, edition.year, "ru"], relations: [],
        sourceId: edition.sourceId, licenseId: "cc-by-4.0", translationSourceId: source.translationId, translationLicenseId: "cc-by-4.0",
        content: { documentType: category, sourcePath: file.path, sourceRepository: source.repository, sourceCommit: source.commit, markdown: chunk.markdown, language: "ru" },
      });
    });
    records.push(...extractArmorRows(markdown, file.path, edition, usedIds));
  }
  const ids = new Set();
  for (const record of records) { if (ids.has(record.id)) throw new Error("Duplicate localized record ID: " + record.id); ids.add(record.id); }
  fs.writeFileSync(path.join(outputDir, edition.year + ".json"), JSON.stringify({
    rulesetId: edition.rulesetId, locale: "ru", sourceRepository: source.repository, sourceCommit: source.commit,
    translationSourceId: source.translationId, licenseId: source.licenseId, fileCount: files.length, recordCount: records.length, records,
  }, null, 2) + "\n");
  console.log("Russian SRD " + edition.year + ": " + files.length + " Markdown files -> " + records.length + " searchable localized records.");
}

const manifestPath = path.join(root, "data/knowledge/manifest.json");
const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
for (const edition of editions) {
  const declaration = manifest.rulesets.find(item => item.id === edition.rulesetId);
  const catalog = JSON.parse(fs.readFileSync(path.join(outputDir, edition.year + ".json"), "utf8"));
  declaration.localizedReferenceFile = "localized/" + edition.year + ".json";
  declaration.localizedReferenceRecordCount = catalog.recordCount;
  declaration.localizedLocale = "ru";
}
manifest.catalogVersion = "0.6.0";
fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + "\n");
console.log("Registered Russian localized catalogs in manifest.json.");
