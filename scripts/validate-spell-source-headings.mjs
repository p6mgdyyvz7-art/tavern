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
  const normalizedDocument = normalize(raw);
  const firstHeading = source.edition === "legacy"
    ? /acid arrow\s+2nd[\s-]*level\s+evocation/
    : /acid arrow\s+level\s+2\s+evocation/;
  const firstMatch = firstHeading.exec(normalizedDocument);
  if (!firstMatch) {
    const acidIndex = normalizedDocument.indexOf("acid arrow");
    console.error(`SRD ${source.year}: first spell heading Acid Arrow was not found. Context: ${acidIndex >= 0 ? normalizedDocument.slice(acidIndex, acidIndex + 180) : "no Acid Arrow text in extracted PDF"}`);
    failed = true;
    continue;
  }
  // Start at the first full spell-description heading. Search to the end of the
  // document: later sections may mention spell names, but do not repeat the
  // heading + level/school metadata pattern used below.
  const section = normalizedDocument.slice(firstMatch.index);
  const missing = [];
  for (const entry of audit.names) {
    const name = escapeRegex(normalize(entry.name));
    const metadata = source.edition === "legacy"
      ? String.raw`(?:\d+(?:st|nd|rd|th)[\s-]*level\s+[a-z]+|[a-z]+\s+cantrip)`
      : String.raw`(?:level\s+\d+\s+[a-z]+|[a-z]+\s+cantrip)`;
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
