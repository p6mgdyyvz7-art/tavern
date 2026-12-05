import fs from "node:fs";
import path from "node:path";

const root = path.join(process.cwd(), "data/knowledge/reference");
const expected = {
  "2014": { rulesetId: "dnd5e-2014", sourceRepository: "oldmanumby/dnd.srd.5.1", minimum: 2000 },
  "2024": { rulesetId: "dnd5e-2024", sourceRepository: "downfallx/dnd-5e-srd-markdown", minimum: 1500 },
};
let total = 0;
for (const [year, spec] of Object.entries(expected)) {
  const file = path.join(root, year + ".json");
  if (!fs.existsSync(file)) throw new Error("Missing generated reference catalog: " + file);
  const catalog = JSON.parse(fs.readFileSync(file, "utf8"));
  if (catalog.rulesetId !== spec.rulesetId) throw new Error(year + " catalog has incorrect rulesetId");
  if (catalog.sourceRepository !== spec.sourceRepository) throw new Error(year + " catalog has unexpected source repository");
  if (!Array.isArray(catalog.records) || catalog.records.length < spec.minimum) {
    throw new Error(year + " catalog has insufficient records: " + (catalog.records?.length ?? 0));
  }
  const ids = new Set();
  for (const record of catalog.records) {
    if (!record.id || !record.name || !record.content?.markdown?.trim()) {
      throw new Error(year + " contains an incomplete record: " + (record.id || "(no id)"));
    }
    if (record.rulesetId !== spec.rulesetId) throw new Error("Mixed editions in " + year + ": " + record.id);
    if (record.sourceCommit !== undefined) throw new Error("sourceCommit must remain in catalog provenance, not record root");
    if (ids.has(record.id)) throw new Error("Duplicate ID in " + year + ": " + record.id);
    ids.add(record.id);
  }
  total += catalog.records.length;
  console.log("SRD " + year + ": " + catalog.records.length + " searchable records validated.");
}
if (total < 3500) throw new Error("Combined SRD reference catalog unexpectedly small: " + total);
console.log("Complete SRD reference catalog validated: " + total + " records.");
