import fs from "node:fs";
import path from "node:path";
const root = path.join(process.cwd(), "data/knowledge/localized");
const manifest = JSON.parse(fs.readFileSync(path.join(process.cwd(), "data/knowledge/manifest.json"), "utf8"));
const specs = { "2014": { rulesetId: "dnd5e-2014", min: 500 }, "2024": { rulesetId: "dnd5e-2024", min: 500 } };
let total = 0;
for (const [year, spec] of Object.entries(specs)) {
  const file = path.join(root, year + ".json");
  if (!fs.existsSync(file)) throw new Error("Missing localized catalog: " + file);
  const catalog = JSON.parse(fs.readFileSync(file, "utf8"));
  const declaration = manifest.rulesets?.find(item => item.id === spec.rulesetId);
  if (!declaration || declaration.localizedReferenceFile !== "localized/" + year + ".json") throw new Error("Localized catalog is not registered in manifest for " + year);
  if (catalog.rulesetId !== spec.rulesetId || catalog.locale !== "ru") throw new Error("Wrong edition or locale in " + year);
  if (catalog.sourceCommit !== "b9ac7f601c16b4f39d7faeef273493412c3e66b5") throw new Error("Unexpected Russian source revision in " + year);
  if (!Array.isArray(catalog.records) || catalog.records.length < spec.min) throw new Error("Too few Russian records in " + year + ": " + (catalog.records?.length ?? 0));
  const ids = new Set();
  for (const record of catalog.records) {
    if (!record.id || !record.name || !record.content?.markdown?.trim()) throw new Error("Incomplete Russian record in " + year);
    if (!/[А-Яа-яЁё]/.test(record.name)) throw new Error("Record title is not localized into Russian: " + record.name + " (" + record.content.sourcePath + ")");
    if (record.rulesetId !== spec.rulesetId || record.content.language !== "ru") throw new Error("Mixed edition or locale in " + record.id);
    if (record.translationSourceId !== "omnisgm-russian-srd" || record.translationLicenseId !== "cc-by-4.0") throw new Error("Missing translation provenance in " + record.id);
    if (ids.has(record.id)) throw new Error("Duplicate localized ID in " + year + ": " + record.id);
    ids.add(record.id);
  }
  if (declaration.localizedReferenceRecordCount !== catalog.records.length) throw new Error("Localized record count does not match manifest for " + year);
  total += catalog.records.length;
  console.log("Russian SRD " + year + ": " + catalog.records.length + " records validated.");
}
if (total < 1200) throw new Error("Combined Russian SRD catalog unexpectedly small: " + total);
console.log("Russian SRD catalog validated: " + total + " localized records.");
