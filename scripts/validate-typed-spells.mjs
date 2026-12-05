import fs from "node:fs";
import path from "node:path";

const root = path.join(process.cwd(), "data/knowledge/typed");
const editions = [
  { year: "2014", rulesetId: "dnd5e-2014", minimumTyped: 315 },
  { year: "2024", rulesetId: "dnd5e-2024", minimumTyped: 335 },
];
const manifest = JSON.parse(fs.readFileSync(path.join(process.cwd(), "data/knowledge/manifest.json"), "utf8"));
let total = 0;
for (const edition of editions) {
  const file = path.join(root, edition.year + "-spells.json");
  if (!fs.existsSync(file)) throw new Error("Missing typed spell catalog: " + file);
  const catalog = JSON.parse(fs.readFileSync(file, "utf8"));
  const ruleset = manifest.rulesets?.find(item => item.id === edition.rulesetId);
  const declaration = ruleset?.typedCatalogs?.find(item => item.entityType === "spell" && item.file === "typed/" + edition.year + "-spells.json");
  if (!declaration || declaration.recordCount !== catalog.typedCount) throw new Error("Typed spell catalog is not correctly registered in manifest for " + edition.year);
  if (catalog.rulesetId !== edition.rulesetId || catalog.entityType !== "spell") throw new Error("Incorrect typed spell catalog identity for " + edition.year);
  if (catalog.candidateCount !== catalog.typedCount + catalog.rejectedCount) throw new Error("Spell candidate accounting mismatch for " + edition.year);
  if (catalog.typedCount < edition.minimumTyped) throw new Error("Too few spells were parsed for " + edition.year + ": " + catalog.typedCount + "/" + catalog.candidateCount);
  const ids = new Set();
  for (const record of catalog.records) {
    if (record.type !== "spell" || record.rulesetId !== edition.rulesetId) throw new Error("Incorrect typed spell identity: " + record.id);
    if (ids.has(record.id)) throw new Error("Duplicate typed spell: " + record.id);
    ids.add(record.id);
    const c = record.content || {};
    if (!Number.isInteger(c.level) || c.level < 0 || c.level > 9 || !c.school ||
        !c.castingTime?.unit || !c.range?.type || !c.components ||
        typeof c.components.verbal !== "boolean" || typeof c.components.somatic !== "boolean" ||
        typeof c.components.material !== "boolean" || !c.duration?.type ||
        typeof c.concentration !== "boolean" || typeof c.ritual !== "boolean" ||
        !c.sourceMarkdown?.trim()) {
      throw new Error("Typed spell is missing a required field: " + record.id);
    }
    const componentLine = /\\*\\*Components?:\\*\\*\\s*([^\\n]+)/i.exec(c.sourceMarkdown)?.[1]?.split("(")[0] || "";
    for (const [code, key] of [["V", "verbal"], ["S", "somatic"], ["M", "material"]]) {
      if (new RegExp("(^|,\\\\s*)" + code + "($|,)", "i").test(componentLine) !== c.components[key]) throw new Error("Spell component mismatch for " + code + " in " + record.id);
    }
    if (c.castingTime.unit === "reaction" && !c.castingTime.trigger) throw new Error("Reaction spell is missing its trigger: " + record.id);
    if (c.range.type === "distance" && (!Number.isFinite(c.range.distance) || !c.range.unit)) throw new Error("Distance spell range is incomplete: " + record.id);
    if (c.duration.type === "timed" && (!Number.isFinite(c.duration.value) || !c.duration.unit)) throw new Error("Timed spell duration is incomplete: " + record.id);
    if (/(?:at higher levels|using a higher-level spell slot)/i.test(c.sourceMarkdown) && !c.higherLevels?.trim()) throw new Error("Higher-level spell text was not extracted: " + record.id);
  }
  if (!Array.isArray(catalog.rejected)) throw new Error("Rejected spell audit is missing for " + edition.year);
  total += catalog.typedCount;
  console.log("Typed spell catalog " + edition.year + ": " + catalog.typedCount + "/" + catalog.candidateCount + " records validated.");
}
console.log("Typed spell catalogs validated: " + total + " structured records.");
