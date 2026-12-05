import fs from "node:fs";
import path from "node:path";

const root = path.join(process.cwd(), "data/knowledge/typed");
const editions = [
  { year: "2014", rulesetId: "dnd5e-2014", minimumTyped: 250 },
  { year: "2024", rulesetId: "dnd5e-2024", minimumTyped: 250 },
];
let total = 0;
const manifest = JSON.parse(fs.readFileSync(path.join(process.cwd(), "data/knowledge/manifest.json"), "utf8"));
for (const edition of editions) {
  const file = path.join(root, edition.year + "-monsters.json");
  if (!fs.existsSync(file)) throw new Error("Missing typed monster catalog: " + file);
  const catalog = JSON.parse(fs.readFileSync(file, "utf8"));
  const ruleset = manifest.rulesets?.find(item => item.id === edition.rulesetId);
  const declaration = ruleset?.typedCatalogs?.find(item => item.entityType === "monster" && item.file === "typed/" + edition.year + "-monsters.json");
  if (!declaration || declaration.recordCount !== catalog.typedCount) throw new Error("Typed monster catalog is not correctly registered in manifest for " + edition.year);
  if (catalog.rulesetId !== edition.rulesetId || catalog.entityType !== "monster") {
    throw new Error("Incorrect typed catalog identity for " + edition.year);
  }
  if (catalog.typedCount < edition.minimumTyped) throw new Error("Too few monsters were parsed for " + edition.year + ": " + catalog.typedCount + "/" + catalog.candidateCount);
  if (catalog.candidateCount !== catalog.typedCount + catalog.rejectedCount) {
    throw new Error("Candidate accounting mismatch for " + edition.year);
  }
  const ids = new Set();
  for (const record of catalog.records) {
    if (record.type !== "monster" || record.rulesetId !== edition.rulesetId) {
      throw new Error("Incorrect typed record identity: " + record.id);
    }
    if (ids.has(record.id)) throw new Error("Duplicate typed monster: " + record.id);
    ids.add(record.id);
    const c = record.content || {};
    if (!c.size || !c.creatureType || !c.alignment || !Array.isArray(c.armorClass) ||
        !Number.isInteger(c.hitPoints?.average) || !c.speed || !c.abilityScores ||
        !c.challengeRating?.rating) {
      throw new Error("Typed monster is missing a required field: " + record.id);
    }
    for (const ability of ["strength", "dexterity", "constitution", "intelligence", "wisdom", "charisma"]) {
      if (!Number.isInteger(c.abilityScores[ability])) throw new Error("Missing ability score " + ability + " in " + record.id);
    }
    if (!c.sourceMarkdown?.trim()) throw new Error("Original source Markdown was not preserved: " + record.id);
  }
  if (!Array.isArray(catalog.rejected)) throw new Error("Rejected-record audit is missing for " + edition.year);
  total += catalog.typedCount;
  console.log("Typed monster catalog " + edition.year + ": " + catalog.typedCount + "/" + catalog.candidateCount + " records validated.");
}
console.log("Typed monster catalogs validated: " + total + " structured records.");
