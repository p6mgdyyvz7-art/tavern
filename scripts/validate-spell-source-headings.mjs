import fs from "node:fs";
import path from "node:path";

const base = path.join(process.cwd(), "data/knowledge");
const sources = [
  { year: "2014", pdfText: "/tmp/srd-5.1.txt", expected: 319, edition: "legacy" },
  { year: "2024", pdfText: "/tmp/srd-5.2.1.txt", expected: 339, edition: "modern" },
];

const normalize = (value) => value
  .normalize("NFKC")
  .replace(/[’‘]/g, "'")
  .replace(/[‐‑‒–—]/g, "-")
  .replace(/\u00ad/g, "")
  .replace(/\s+/g, " ")
  .trim()
  .toLocaleLowerCase("en");

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

let failed = false;
for (const source of sources) {
  const audit = JSON.parse(fs.readFileSync(path.join(base, `audits/spell-names-${source.year}.json`), "utf8"));
  const raw = fs.readFileSync(source.pdfText, "utf8");
  const lines = raw.split(/\r?\n/);
  let start = -1;
  for (let i = lines.length - 1; i >= 0; i--) {
    if (lines[i].trim() === "Spell Descriptions") { start = i + 1; break; }
  }
  if (start < 0) {
    console.error(`SRD ${source.year}: Spell Descriptions section not found in official PDF text.`);
    failed = true;
    continue;
  }
  let end = -1;
  for (let i = start; i < lines.length; i++) {
    if (lines[i].trim() === "Rules Glossary") { end = i; break; }
  }
  if (end < 0) {
    console.error(`SRD ${source.year}: end of Spell Descriptions section not found.`);
    failed = true;
    continue;
  }

  const section = normalize(lines.slice(start, end).join(" "));
  const missing = [];
  for (const entry of audit.names) {
    const name = escapeRegex(normalize(entry.name));
    const metadata = source.edition === "legacy"
      ? String.raw`(?:\\d+(?:st|nd|rd|th)[\\s-]*level\\s+[a-z]+|[a-z]+\\s+cantrip)`
      : String.raw`(?:level\\s+\\d+\\s+[a-z]+|[a-z]+\\s+cantrip)`;
    const pattern = new RegExp(`(?:^|\\s)${name}\\s+${metadata}(?=\\s|$)`, "i");
    if (!pattern.test(section)) missing.push(entry.name);
  }

  if (audit.names.length !== source.expected) {
    console.error(`SRD ${source.year}: control list count is ${audit.names.length}, expected ${source.expected}.`);
    failed = true;
  }
  if (missing.length) {
    console.error(`SRD ${source.year}: ${missing.length} control-list names were not found as spell headings:`);
    for (const name of missing) console.error(` - ${name}`);
    failed = true;
  } else {
    console.log(`SRD ${source.year}: all ${audit.names.length} control-list names matched spell headings in the official PDF.`);
  }
}

if (failed) process.exitCode = 1;
