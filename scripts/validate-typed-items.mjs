import fs from "node:fs";
import path from "node:path";

const root = path.join(process.cwd(), "data/knowledge/typed");
const editions = [
  { year: "2014", rulesetId: "dnd5e-2014", minimumTyped: 330 },
  { year: "2024", rulesetId: "dnd5e-2024", minimumTyped: 345 },
];
const manifest = JSON.parse(fs.readFileSync(path.join(process.cwd(), "data/knowledge/manifest.json"), "utf8"));
if (manifest.schemaVersion !== "1.3.0") throw new Error("Knowledge schema version was not updated for shield armor type.");
let total = 0;
for (const edition of editions) {
  const file = path.join(root, edition.year + "-items.json");
  if (!fs.existsSync(file)) throw new Error("Missing typed item catalog: " + file);
  const catalog = JSON.parse(fs.readFileSync(file, "utf8"));
  const ruleset = manifest.rulesets?.find(item => item.id === edition.rulesetId);
  const declaration = ruleset?.typedCatalogs?.find(item => item.entityType === "item" && item.file === "typed/" + edition.year + "-items.json");
  if (!declaration || declaration.recordCount !== catalog.typedCount) throw new Error("Typed item catalog is not correctly registered in manifest for " + edition.year);
  if (catalog.rulesetId !== edition.rulesetId || catalog.entityType !== "item") throw new Error("Incorrect typed item catalog identity for " + edition.year);
  if (catalog.candidateCount !== catalog.typedCount + catalog.rejectedCount) throw new Error("Item candidate accounting mismatch for " + edition.year);
  if (catalog.typedCount < edition.minimumTyped) throw new Error("Too few items were parsed for " + edition.year + ": " + catalog.typedCount);
  const ids = new Set();
  for (const record of catalog.records) {
    if (!["item", "armor"].includes(record.type) || record.rulesetId !== edition.rulesetId) throw new Error("Incorrect typed item identity: " + record.id);
    if (ids.has(record.id)) throw new Error("Duplicate typed item: " + record.id);
    ids.add(record.id);
    const c = record.content || {};
    if (!c.category?.trim()) throw new Error("Item category is missing: " + record.id);
    if (record.type === "item") {
      if (c.requiresAttunement !== undefined && typeof c.requiresAttunement !== "boolean") throw new Error("Invalid attunement flag: " + record.id);
      if (c.weight !== undefined && (!Number.isFinite(c.weight) || c.weight < 0)) throw new Error("Invalid item weight: " + record.id);
      if (c.cost && (!Number.isFinite(c.cost.quantity) || c.cost.quantity < 0 || !c.cost.denomination)) throw new Error("Invalid item cost: " + record.id);
      if (!c.sourceMarkdown?.trim() && !Array.isArray(c.sourceRow)) throw new Error("Item source data was not preserved: " + record.id);
    } else {
      if (!["light", "medium", "heavy", "shield"].includes(c.armorCategory)) throw new Error("Invalid armor category: " + record.id);
      if (!Number.isInteger(c.baseAC) || c.baseAC < 0) throw new Error("Invalid armor AC: " + record.id);
      if (!["full", "capped", "none"].includes(c.dexterityModifier)) throw new Error("Invalid armor Dexterity rule: " + record.id);
      if (typeof c.stealthDisadvantage !== "boolean" || typeof c.isShield !== "boolean") throw new Error("Invalid armor flags: " + record.id);
    }
  }
  total += catalog.typedCount;
  console.log("Typed item catalog " + edition.year + ": " + catalog.typedCount + " records validated.");
}
console.log("Typed item catalogs validated: " + total + " structured records.");
