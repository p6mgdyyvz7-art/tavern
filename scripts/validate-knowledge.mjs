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

    for (const asset of record.assets ?? []) {
      if (asset.kind === "image" && /dnd\\.su/i.test(asset.sourceId ?? "")) {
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
