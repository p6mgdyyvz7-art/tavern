import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const base = path.join(root, "data/knowledge");
const readJson = (relative) => JSON.parse(fs.readFileSync(path.join(base, relative), "utf8"));
const fail = (message) => {
  console.error(`Knowledge catalog validation failed: ${message}`);
  process.exitCode = 1;
};

const manifest = readJson("manifest.json");
readJson("schema.json");

if (!manifest.catalogId || !manifest.catalogVersion || !manifest.schemaVersion) {
  fail("manifest is missing catalog identity or version");
}
if (manifest.assetPolicy?.dndSuImages !== "prohibited") {
  fail("dnd.su image prohibition must remain explicit in the manifest");
}

const allIds = new Set();
const allRecords = [];

for (const ruleset of manifest.rulesets ?? []) {
  if (!ruleset.id || !ruleset.sourceId || !ruleset.dataFile) {
    fail("ruleset declaration is incomplete");
    continue;
  }

  const catalog = readJson(ruleset.dataFile);
  if (catalog.rulesetId !== ruleset.id) {
    fail(`catalog ${ruleset.dataFile} has a mismatched rulesetId`);
  }

  for (const record of catalog.records ?? []) {
    const required = ["id", "type", "rulesetId", "name", "summary", "sourceId", "licenseId", "content"];
    for (const field of required) {
      if (record[field] === undefined || record[field] === null || record[field] === "") {
        fail(`record ${record.id ?? "(unknown)"} is missing ${field}`);
      }
    }

    if (record.rulesetId !== ruleset.id) {
      fail(`record ${record.id} belongs to the wrong ruleset`);
    }
    if (allIds.has(record.id)) {
      fail(`duplicate record id: ${record.id}`);
    }
    allIds.add(record.id);

    if (!(manifest.sources ?? []).some((source) => source.id === record.sourceId)) {
      fail(`record ${record.id} references an unknown source`);
    }
    if (!(manifest.licenses ?? []).some((license) => license.id === record.licenseId)) {
      fail(`record ${record.id} references an unknown license`);
    }

    const content = record.content ?? {};
    const requireFields = (fields) => {
      for (const field of fields) {
        if (content[field] === undefined || content[field] === null) {
          fail(`record ${record.id} is missing content.${field}`);
        }
      }
    };
    const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);

    if (record.type === "ability" && typeof content.key !== "string") {
      fail(`ability ${record.id} must define content.key`);
    }
    if (record.type === "skill" && typeof content.ability !== "string") {
      fail(`skill ${record.id} must define content.ability`);
    }
    if (record.type === "spell") {
      requireFields(["level", "school", "castingTime", "range", "components", "duration", "concentration", "ritual"]);
      if (!Number.isInteger(content.level) || content.level < 0 || content.level > 9) fail(`spell ${record.id} has an invalid level`);
      const time = content.castingTime;
      const validTimeUnits = ["action", "bonus-action", "reaction", "minute", "hour", "special"];
      if (!isObject(time) || !validTimeUnits.includes(time.unit)) {
        fail(`spell ${record.id} has an invalid castingTime`);
      } else {
        if (["minute", "hour"].includes(time.unit) && !(time.value > 0)) fail(`spell ${record.id} castingTime must define a positive value for minute/hour`);
        if (time.unit === "reaction" && typeof time.trigger !== "string") fail(`spell ${record.id} reaction castingTime must define its trigger`);
        if (time.unit === "special" && typeof time.condition !== "string") fail(`spell ${record.id} special castingTime must define its condition`);
      }
      if (!isObject(content.range) || !content.range.type) fail(`spell ${record.id} has an invalid range`);
      if (content.range?.type === "distance" && (!(content.range.distance >= 0) || !content.range.unit)) fail(`spell ${record.id} distance range must define distance and unit`);
      if (content.range?.area && (!isObject(content.range.area) || !content.range.area.shape || !(content.range.area.size >= 0) || !content.range.area.unit)) fail(`spell ${record.id} has invalid area data`);
      if (!isObject(content.components) || ["verbal", "somatic", "material"].some((key) => typeof content.components[key] !== "boolean")) fail(`spell ${record.id} has invalid components`);
      if (!isObject(content.duration) || !content.duration.type) fail(`spell ${record.id} has an invalid duration`);
      if (content.duration?.type === "timed" && (!(content.duration.value > 0) || !content.duration.unit)) fail(`spell ${record.id} timed duration must define a positive value and unit`);
      if (typeof content.concentration !== "boolean" || typeof content.ritual !== "boolean") fail(`spell ${record.id} must define concentration and ritual flags`);
    }
    if (record.type === "item" && typeof content.category !== "string") {
      fail(`item ${record.id} must define content.category`);
    }
    if (record.type === "weapon") {
      requireFields(["category", "weaponCategory", "damage", "properties"]);
      if (!["simple", "martial"].includes(content.weaponCategory)) fail(`weapon ${record.id} has an invalid weaponCategory`);
      if (!isObject(content.damage) || !content.damage.dice || !content.damage.type) fail(`weapon ${record.id} has invalid damage data`);
      if (!Array.isArray(content.properties)) fail(`weapon ${record.id} properties must be an array`);
    }
    if (record.type === "armor") {
      requireFields(["category", "armorCategory", "baseAC", "dexterityModifier", "stealthDisadvantage"]);
      if (!["light", "medium", "heavy"].includes(content.armorCategory)) fail(`armor ${record.id} has an invalid armorCategory`);
      if (!Number.isInteger(content.baseAC) || content.baseAC < 0) fail(`armor ${record.id} has an invalid baseAC`);
      if (!["full", "capped", "none"].includes(content.dexterityModifier)) fail(`armor ${record.id} has an invalid dexterityModifier rule`);
      if (typeof content.stealthDisadvantage !== "boolean") fail(`armor ${record.id} must define stealthDisadvantage`);
      if (content.dexterityModifier === "capped" && !Number.isInteger(content.dexterityCap)) fail(`armor ${record.id} with capped Dexterity must define dexterityCap`);
    }
    if (record.type === "monster") {
      requireFields(["size", "creatureType", "alignment", "armorClass", "hitPoints", "speed", "abilityScores", "challengeRating"]);
      if (!Array.isArray(content.armorClass) || content.armorClass.length === 0) fail(`monster ${record.id} must define at least one armorClass entry`);
      if (!isObject(content.hitPoints) || !Number.isInteger(content.hitPoints.average)) fail(`monster ${record.id} has invalid hitPoints`);
      if (!isObject(content.speed) || Object.keys(content.speed).length === 0) fail(`monster ${record.id} must define speed modes`);
      const abilities = ["strength", "dexterity", "constitution", "intelligence", "wisdom", "charisma"];
      if (!isObject(content.abilityScores) || abilities.some((key) => !Number.isInteger(content.abilityScores[key]))) fail(`monster ${record.id} has incomplete abilityScores`);
      if (!isObject(content.challengeRating) || typeof content.challengeRating.rating !== "string") fail(`monster ${record.id} must define structured challengeRating`);
    }

    for (const asset of record.assets ?? []) {
      if (asset.kind === "image" && /dnd\.su/i.test(asset.sourceId ?? "")) {
        fail(`record ${record.id} uses a prohibited dnd.su image`);
      }
      if (!asset.sourceId || !asset.licenseId) {
        fail(`asset in record ${record.id} is missing source or license metadata`);
      }
    }
    allRecords.push(record);
  }
}

for (const record of allRecords) {
  for (const relation of record.relations ?? []) {
    if (!allIds.has(relation.targetId)) {
      fail(`record ${record.id} has a broken relation to ${relation.targetId}`);
    }
  }
}

if (process.exitCode) process.exit(process.exitCode);
console.log(`Knowledge catalog valid: ${allRecords.length} records across ${manifest.rulesets.length} rulesets.`);
