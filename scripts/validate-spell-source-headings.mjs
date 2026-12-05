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
  const findHeading = (documentText, rawName) => {
    const name = escapeRegex(normalize(rawName));
    const pattern = new RegExp(`(?:^|\\s)${name}(?=\\s)`, "g");
    for (const match of documentText.matchAll(pattern)) {
      const afterTitle = documentText.slice(match.index + match[0].length, match.index + match[0].length + 180);
      const castingTimeIndex = afterTitle.indexOf("casting time");
      if (castingTimeIndex >= 0 && !/[.!?]/.test(afterTitle.slice(0, castingTimeIndex))) return match.index + match[0].length - name.length;
    }
    return -1;
  };

  const firstStart = findHeading(normalizedDocument, "Acid Arrow");
  if (firstStart < 0) {
    console.error(`SRD ${source.year}: Acid Arrow heading followed by Casting Time was not found in official PDF text.`);
    failed = true;
    continue;
  }
  // Each actual spell entry has a Casting Time field immediately after its
  // title/level/school metadata. This distinguishes headings from class spell
  // lists and incidental mentions elsewhere in the SRD.
  const section = normalizedDocument.slice(firstStart);
  const missing = [];
  for (const entry of audit.names) {
    if (findHeading(section, entry.name) < 0) missing.push(entry.name);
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
