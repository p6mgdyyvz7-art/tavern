import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const base = path.join(root, "data/knowledge");
const rulesets = [
  { year: "2014", expected: 319, dataFile: "2014/core.json" },
  { year: "2024", expected: 339, dataFile: "2024/core.json" },
];

let failed = false;
const auditLists = new Map();
const fail = (message) => {
  failed = true;
  console.error(`Spell coverage validation failed: ${message}`);
};

for (const ruleset of rulesets) {
  const auditPath = path.join(base, `audits/spell-names-${ruleset.year}.json`);
  const audit = JSON.parse(fs.readFileSync(auditPath, "utf8"));
  const catalog = JSON.parse(fs.readFileSync(path.join(base, ruleset.dataFile), "utf8"));
  const expected = new Map();
  auditLists.set(ruleset.year, expected);

  if (audit.rulesetId !== `dnd5e-${ruleset.year}`) fail(`${ruleset.year}: audit rulesetId mismatch`);
  if (audit.expectedSpellCount !== ruleset.expected) fail(`${ruleset.year}: unexpected audit count`);
  if (!Array.isArray(audit.names) || audit.names.length !== ruleset.expected) fail(`${ruleset.year}: control list must contain ${ruleset.expected} names`);

  for (const entry of audit.names ?? []) {
    if (!entry.slug || !entry.name) {
      fail(`${ruleset.year}: control list contains an incomplete entry`);
      continue;
    }
    if (expected.has(entry.slug)) fail(`${ruleset.year}: duplicate control slug ${entry.slug}`);
    expected.set(entry.slug, entry.name);
  }

  const imported = new Map();
  for (const record of catalog.records ?? []) {
    if (record.type !== "spell") continue;
    const prefix = `dnd5e-${ruleset.year}.spell.`;
    if (!record.id?.startsWith(prefix)) {
      fail(`${ruleset.year}: spell ${record.id ?? "(unknown)"} has an invalid ID prefix`);
      continue;
    }
    const slug = record.id.slice(prefix.length);
    if (!expected.has(slug)) fail(`${ruleset.year}: spell ${slug} is absent from the control list`);
    if (imported.has(slug)) fail(`${ruleset.year}: duplicate imported spell ${slug}`);
    imported.set(slug, record.name);
  }

  const missing = [...expected.keys()].filter((slug) => !imported.has(slug));
  const percent = ((imported.size / expected.size) * 100).toFixed(2);
  console.log(`SRD ${ruleset.year}: ${imported.size}/${expected.size} spells imported (${percent}%); ${missing.length} remaining.`);
}

const diffPath = path.join(base, "audits/spell-edition-diff.json");
const diff = JSON.parse(fs.readFileSync(diffPath, "utf8"));
const oldNames = auditLists.get("2014");
const newNames = auditLists.get("2024");
const common = [...oldNames.keys()].filter((slug) => newNames.has(slug)).length;
const only2014 = [...oldNames.keys()].filter((slug) => !newNames.has(slug)).sort();
const only2024 = [...newNames.keys()].filter((slug) => !oldNames.has(slug)).sort();
if (diff.counts?.common !== common) fail("edition diff: common spell count mismatch");
if (diff.counts?.only2014 !== only2014.length) fail("edition diff: 2014-only count mismatch");
if (diff.counts?.only2024 !== only2024.length) fail("edition diff: 2024-only count mismatch");
if (JSON.stringify((diff.only2014 ?? []).map((entry) => entry.slug).sort()) !== JSON.stringify(only2014)) fail("edition diff: 2014-only names mismatch");
if (JSON.stringify((diff.only2024 ?? []).map((entry) => entry.slug).sort()) !== JSON.stringify(only2024)) fail("edition diff: 2024-only names mismatch");
console.log(`Edition comparison: ${common} shared; ${only2014.length} 2014-only; ${only2024.length} 2024-only.`);

if (failed) process.exitCode = 1;
