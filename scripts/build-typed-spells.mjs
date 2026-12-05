import fs from "node:fs";
import path from "node:path";

const root = path.join(process.cwd(), "data/knowledge");
const output = path.join(root, "typed");
fs.mkdirSync(output, { recursive: true });

const editions = [
  { year: "2014", rulesetId: "dnd5e-2014", sourceId: "wotc-srd-5.1" },
  { year: "2024", rulesetId: "dnd5e-2024", sourceId: "wotc-srd-5.2.1" },
];
const schools = ["abjuration", "conjuration", "divination", "enchantment", "evocation", "illusion", "necromancy", "transmutation"];

function metadata(markdown, label) {
  const match = new RegExp("^\\*\\*" + label + ":\\*\\*\\s*(.+)$", "im").exec(markdown);
  return match?.[1]?.trim() || null;
}

function parseHeader(markdown) {
  const line = markdown.split(/\r?\n/).map(value => value.trim()).find(value => /^[_*].*[_*]$/.test(value) && /(level|cantrip)/i.test(value));
  if (!line) return null;
  const text = line.replace(/^[_*]+|[_*]+$/g, "").trim();
  let level = 0;
  if (!/cantrip/i.test(text)) {
    const match = /(?:level\s+(\d+)|(\d+)(?:st|nd|rd|th)-level)/i.exec(text);
    if (!match) return null;
    level = Number(match[1] || match[2]);
  }
  const school = schools.find(value => new RegExp("\\b" + value + "\\b", "i").test(text));
  if (!school) return null;
  const schoolIndex = text.toLowerCase().indexOf(school);
  const suffix = text.slice(schoolIndex + school.length);
  const classGroups = [...suffix.matchAll(/\(([^()]*)\)/g)].map(match => match[1]);
  const classes = classGroups.flatMap(group => group.split(",").map(value => value.trim().toLowerCase()))
    .filter(value => /^[a-z][a-z -]*$/.test(value) && value !== "ritual");
  return { level, school, classes, ritual: /ritual/i.test(text) };
}

function parseCastingTime(value) {
  const text = String(value || "").trim();
  const lower = text.toLowerCase();
  if (/bonus action/.test(lower)) return { unit: "bonus-action" };
  if (/reaction/.test(lower)) {
    const trigger = text.includes(",") ? text.slice(text.indexOf(",") + 1).trim() : "";
    return { unit: "reaction", ...(trigger ? { trigger } : { trigger: "The spell's stated reaction trigger" }) };
  }
  if (/\baction\b/.test(lower)) return { unit: "action" };
  const timed = /^(\d+(?:\.\d+)?)\s*(minute|minutes|hour|hours)\b/i.exec(text);
  if (timed) return { unit: timed[2].toLowerCase().startsWith("hour") ? "hour" : "minute", value: Number(timed[1]) };
  return { unit: "special", condition: text || "Special" };
}

function parseRange(value) {
  const text = String(value || "").trim();
  const lower = text.toLowerCase();
  const special = { self: "self", touch: "touch", sight: "sight", unlimited: "unlimited", special: "special" };
  const prefix = /^(self|touch|sight|unlimited|special)\b/i.exec(text);
  if (prefix) {
    const result = { type: special[prefix[1].toLowerCase()] };
    const areaText = /\(([^)]+)\)/.exec(text)?.[1];
    if (areaText) {
      const area = /(\d+(?:,\d{3})?)\s*-?\s*foot\s*(?:-?radius\s*)?(cone|cube|cylinder|emanation|line|sphere|radius)/i.exec(areaText) ||
        /(cone|cube|cylinder|line|sphere)\s+(\d+(?:,\d{3})?)\s*feet/i.exec(areaText);
      if (area) {
        const size = Number((area[1].match(/\d/) ? area[1] : area[2]).replace(/,/g, ""));
        let shape = area[2] || area[1];
        if (shape.toLowerCase() === "radius") shape = "sphere";
        result.area = { shape: shape.toLowerCase(), size, unit: "feet" };
      } else {
        result.notes = areaText;
      }
    }
    return result;
  }
  const distance = /^(\d+(?:,\d{3})?)\s*(feet|foot|miles?|mile)\b/i.exec(text);
  if (distance) return { type: "distance", distance: Number(distance[1].replace(/,/g, "")), unit: /^mile/i.test(distance[2]) ? "miles" : "feet" };
  return { type: "special", notes: text || "Special" };
}

function parseComponents(value) {
  const text = String(value || "").trim();
  const tokens = text.split(/[,(]/)[0].split(",").map(value => value.trim().toUpperCase());
  const material = tokens.includes("M");
  const result = { verbal: tokens.includes("V"), somatic: tokens.includes("S"), material };
  if (material) {
    const description = /\((.*)\)/.exec(text)?.[1]?.trim();
    if (description) {
      result.materialDescription = description;
      const cost = /worth at least\s+([\d,]+)\s*gp/i.exec(description);
      if (cost) result.materialCost = { quantity: Number(cost[1].replace(/,/g, "")), denomination: "gp" };
      if (/spell consumes|which the spell consumes|consumed by the spell/i.test(description)) result.materialConsumed = true;
    }
  }
  return result;
}

function parseDuration(value) {
  const text = String(value || "").trim();
  const lower = text.toLowerCase();
  const concentration = /^concentration\b/i.test(text);
  const normalized = text.replace(/^concentration\s*,?\s*/i, "").trim();
  if (/^instantaneous$/i.test(normalized)) return { duration: { type: "instantaneous" }, concentration };
  if (/^until dispelled or triggered$/i.test(normalized)) return { duration: { type: "until-dispelled-or-triggered" }, concentration };
  if (/^until dispelled$/i.test(normalized)) return { duration: { type: "until-dispelled" }, concentration };
  if (/^permanent$/i.test(normalized)) return { duration: { type: "permanent" }, concentration };
  if (/^special$/i.test(normalized)) return { duration: { type: "special" }, concentration };
  const timed = /(\d+(?:\.\d+)?)\s*(rounds?|minutes?|hours?|days?|weeks?|months?|years?)\b/i.exec(normalized);
  if (timed) return { duration: { type: "timed", value: Number(timed[1]), unit: timed[2].toLowerCase() }, concentration };
  if (/instantaneous/.test(lower)) return { duration: { type: "instantaneous" }, concentration };
  return { duration: { type: "special", condition: normalized || text || "Special" }, concentration };
}

function splitDescription(markdown) {
  const lines = markdown.split(/\r?\n/);
  const higherIndex = lines.findIndex(line => /(?:at higher levels|using a higher-level spell slot)/i.test(line));
  const descriptionLines = higherIndex >= 0 ? lines.slice(higherIndex + 1) : lines;
  const descriptionStart = lines.findIndex(line => /^A\s|^Choose\s|^You\s|^The\s|^This\s|^One\s|^Each\s|^Until\s|^When\s|^Create\s|^Touch\s|^A creature\s/i.test(line.trim()));
  const metaEnd = Math.max(
    ...["Casting Time", "Range", "Components", "Duration"].map(label => lines.findIndex(line => new RegExp("^\\*\\*" + label + ":\\*\\*", "i").test(line))),
    lines.findIndex(line => /^\*[^*]+\*$/.test(line.trim()) || /^_[^_]+_$/.test(line.trim())),
    0
  );
  const start = descriptionStart >= 0 && descriptionStart > metaEnd ? descriptionStart : metaEnd + 1;
  const body = (higherIndex >= 0 ? lines.slice(start, higherIndex) : lines.slice(start)).join("\n").trim();
  const higherHeadingRemainder = higherIndex >= 0 ? lines[higherIndex].replace(/^.*?(?:\*\*\*At Higher Levels\*\*\*\.?|_Using a Higher-Level Spell Slot\.)\s*/i, "").trim() : "";
  const higher = higherIndex >= 0 ? [higherHeadingRemainder, ...descriptionLines].filter(Boolean).join("\n").trim() : "";
  return { description: body, higherLevels: higher };
}

function parseSpell(record, edition) {
  const markdown = record.content?.markdown || "";
  const header = parseHeader(markdown);
  const casting = metadata(markdown, "Casting Time");
  const range = metadata(markdown, "Range");
  const components = metadata(markdown, "Components") || metadata(markdown, "Component");
  const durationText = metadata(markdown, "Duration");
  if (!header || !casting || !range || !components || !durationText) return null;

  const castingTime = parseCastingTime(casting);
  const parsedDuration = parseDuration(durationText);
  const body = splitDescription(markdown);
  const content = {
    level: header.level,
    school: header.school,
    castingTime,
    range: parseRange(range),
    components: parseComponents(components),
    duration: parsedDuration.duration,
    concentration: parsedDuration.concentration,
    ritual: header.ritual,
    description: body.description,
    sourceMarkdown: markdown,
    parsing: { method: "srd-spell-parser-v1", confidence: "structured", sourceYear: edition.year },
  };
  if (header.classes.length) content.classes = header.classes;
  if (body.higherLevels) content.higherLevels = body.higherLevels;

  return {
    ...record,
    type: "spell",
    content,
  };
}

for (const edition of editions) {
  const sourcePath = path.join(root, "reference", edition.year + ".json");
  if (!fs.existsSync(sourcePath)) throw new Error("Missing reference catalog: " + sourcePath);
  const source = JSON.parse(fs.readFileSync(sourcePath, "utf8"));
  const candidates = source.records.filter(record => {
    const file = record.content?.sourcePath || "";
    if (!record.tags?.includes("spells")) return false;
    return edition.year === "2014"
      ? /^07_Spells\/Spells_Each\//i.test(file)
      : /^spells\.md$/i.test(file);
  });
  const typed = [];
  const rejected = [];
  for (const record of candidates) {
    const parsed = parseSpell(record, edition);
    if (parsed) typed.push(parsed);
    else rejected.push({ id: record.id, name: record.name, sourcePath: record.content?.sourcePath || null });
  }
  const catalog = {
    rulesetId: edition.rulesetId,
    sourceCommit: source.sourceCommit,
    parserVersion: "1.0.0",
    entityType: "spell",
    candidateCount: candidates.length,
    typedCount: typed.length,
    rejectedCount: rejected.length,
    records: typed,
    rejected,
  };
  fs.writeFileSync(path.join(output, edition.year + "-spells.json"), JSON.stringify(catalog, null, 2) + "\n");
  console.log("Typed spells " + edition.year + ": " + typed.length + "/" + candidates.length + " parsed; " + rejected.length + " retained for manual/parser review.");
}

const manifestPath = path.join(root, "manifest.json");
const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
for (const edition of editions) {
  const ruleset = manifest.rulesets.find(item => item.id === edition.rulesetId);
  const catalog = JSON.parse(fs.readFileSync(path.join(output, edition.year + "-spells.json"), "utf8"));
  if (!ruleset) throw new Error("Ruleset is not registered in manifest: " + edition.rulesetId);
  const declarations = (ruleset.typedCatalogs || []).filter(item => item.entityType !== "spell");
  declarations.push({ entityType: "spell", file: "typed/" + edition.year + "-spells.json", recordCount: catalog.typedCount });
  ruleset.typedCatalogs = declarations;
}
fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + "\n");
