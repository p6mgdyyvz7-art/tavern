import fs from "node:fs";
import path from "node:path";

const root = path.join(process.cwd(), "data/knowledge");
const output = path.join(root, "typed");
fs.mkdirSync(output, { recursive: true });

const editions = [
  { year: "2014", rulesetId: "dnd5e-2014" },
  { year: "2024", rulesetId: "dnd5e-2024" },
];
const sizes = new Set(["Tiny", "Small", "Medium", "Large", "Huge", "Gargantuan"]);
const abilities = ["strength", "dexterity", "constitution", "intelligence", "wisdom", "charisma"];
const abilityCodes = { STR: "strength", DEX: "dexterity", CON: "constitution", INT: "intelligence", WIS: "wisdom", CHA: "charisma" };

function stripHtml(value) {
  return String(value || "").replace(/<br\s*\/?>/gi, "\n").replace(/<\/t[dh]>/gi, " ")
    .replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&")
    .replace(/\s+/g, " ").trim();
}

function parseSpeed(markdown) {
  const match = /(?:\*\*)?Speed(?:\*\*)?\s+([^<\n]+)/i.exec(markdown);
  if (!match) return null;
  const speed = {};
  const text = stripHtml(match[1]).replace(/\s+\*\*.*$/, "");
  for (const part of text.split(",")) {
    const item = part.trim();
    const m = /^(?:(Walk|Walking|Burrow|Climb|Fly|Swim)\s+)?(\d+(?:\.\d+)?)\s*ft\.?/i.exec(item);
    if (!m) continue;
    const mode = (m[1] || "walk").toLowerCase().replace("walking", "walk");
    speed[mode] = Number(m[2]);
  }
  return Object.keys(speed).length ? speed : null;
}

function parseAbilities(markdown) {
  const scores = {};
  const cells = [...markdown.matchAll(/<td[^>]*>\s*<strong>\s*(STR|DEX|CON|INT|WIS|CHA)\s*<\/strong>\s*<\/td>\s*<td[^>]*>\s*(\d{1,2})\s*<\/td>/gi)];
  for (const cell of cells) scores[abilityCodes[cell[1].toUpperCase()]] = Number(cell[2]);
  if (abilities.every(key => Number.isInteger(scores[key]))) return scores;

  const plain = stripHtml(markdown);
  for (const [code, key] of Object.entries(abilityCodes)) {
    const m = new RegExp("\\b" + code + "\\s+(\\d{1,2})\\s+[+-]?\\d+").exec(plain);
    if (m) scores[key] = Number(m[1]);
  }
  return abilities.every(key => Number.isInteger(scores[key])) ? scores : null;
}

function parseActions(markdown, heading) {
  const section = new RegExp("###\\s+" + heading + "\\s*\\n([\\s\\S]*?)(?=\\n###\\s+|$)", "i").exec(markdown)?.[1];
  if (!section) return [];
  const entries = [];
  const pattern = /\*\*[_*]?([^*_\n]+?)[._]?[_*]?\*\*\s*([\s\S]*?)(?=\n\s*\*\*[_*]?[^*_\n]+?[._]?[_*]?\*\*|$)/g;
  for (const match of section.matchAll(pattern)) {
    const name = match[1].replace(/[._]+$/, "").trim();
    const description = stripHtml(match[2]).trim();
    if (name && description) entries.push({ name, description });
  }
  return entries;
}

function parseMonster(record, year) {
  const markdown = record.content?.markdown || "";
  const firstLine = markdown.split(/\r?\n/).map(x => x.trim()).find(Boolean) || "";
  const statLine = markdown.split(/\r?\n/).map(x => x.trim()).find(x => /^_[^_]+_$/.test(x)) || "";
  const statText = statLine.replace(/^_+|_+$/g, "").trim();
  const identity = new RegExp("^(" + [...sizes].join("|") + ")\\s+(.+?),\\s*(.+)$", "i").exec(statText);
  if (!identity) return null;

  const plain = stripHtml(markdown);
  const ac = /(?:\*\*)?AC(?:\*\*)?\s+(\d+)/i.exec(markdown) || /Armor Class\s+(\d+)/i.exec(plain);
  const hp = /(?:\*\*)?HP(?:\*\*)?\s+(\d+)\s*\(([^)]+)\)/i.exec(markdown) || /Hit Points\s+(\d+)\s*\(([^)]+)\)/i.exec(plain);
  const speed = parseSpeed(markdown);
  const abilityScores = parseAbilities(markdown);
  const cr = /(?:\*\*)?CR(?:\*\*)?\s+(\d+(?:\/\d+)?)\s*\(XP\s+([\d,]+)/i.exec(markdown) ||
    /Challenge\s+(\d+(?:\/\d+)?)/i.exec(plain);
  if (!ac || !hp || !speed || !abilityScores || !cr) return null;

  const content = {
    size: identity[1],
    creatureType: identity[2].trim(),
    alignment: identity[3].trim(),
    armorClass: [{ value: Number(ac[1]) }],
    hitPoints: { average: Number(hp[1]), formula: hp[2].trim() },
    speed,
    abilityScores,
    challengeRating: {
      rating: cr[1],
      ...(cr[2] ? { experiencePoints: Number(cr[2].replace(/,/g, "")) } : {}),
    },
    sourceMarkdown: markdown,
    parsing: { method: "srd-markdown-parser-v1", confidence: "structured", sourceYear: year },
  };
  const savingThrows = {};
  const saves = /(?:\*\*)?Saving Throws(?:\*\*)?\s+([^<\n]+)/i.exec(markdown);
  if (saves) for (const part of stripHtml(saves[1]).split(",")) {
    const m = /^\s*(STR|DEX|CON|INT|WIS|CHA)\s+([+-]?\d+)/i.exec(part);
    if (m) savingThrows[abilityCodes[m[1].toUpperCase()]] = Number(m[2]);
  }
  if (Object.keys(savingThrows).length) content.savingThrows = savingThrows;

  const skills = {};
  const skillLine = /(?:\*\*)?Skills(?:\*\*)?\s+([^<\n]+)/i.exec(markdown);
  if (skillLine) for (const part of stripHtml(skillLine[1]).split(",")) {
    const m = /^\s*([^+]+?)\s+([+-]?\d+)\s*$/.exec(part);
    if (m) skills[m[1].trim().toLowerCase()] = Number(m[2]);
  }
  if (Object.keys(skills).length) content.skills = skills;

  const senses = /(?:\*\*)?Senses(?:\*\*)?\s+([^<\n]+)/i.exec(markdown);
  if (senses) content.senses = { text: stripHtml(senses[1]) };
  const languages = /(?:\*\*)?Languages(?:\*\*)?\s+([^<\n]+)/i.exec(markdown);
  if (languages) content.languages = stripHtml(languages[1]).split(",").map(x => x.trim()).filter(Boolean);

  const actionsStart = markdown.search(/^#{3,6}\\s+Actions\\s*$/im);
  const challengeEnd = markdown.search(/(?:\\*\\*)?Challenge\\s+\\d/i);
  if (year === "2014" && challengeEnd >= 0) {
    const traitSection = markdown.slice(challengeEnd).split(/^#{3,6}\\s+Actions\\s*$/im)[0];
    const traits = parseNamedEntries(traitSection);
    if (traits.length) content.traits = traits;
  }
  for (const [heading, key] of [["Traits", "traits"], ["Actions", "actions"], ["Reactions", "reactions"], ["Legendary Actions", "legendaryActions"]]) {
    const entries = parseActions(markdown, heading);
    if (entries.length) content[key] = entries;
  }

  return {
    ...record,
    type: "monster",
    summary: record.summary || firstLine,
    content,
  };
}

for (const edition of editions) {
  const sourcePath = path.join(root, "reference", edition.year + ".json");
  if (!fs.existsSync(sourcePath)) throw new Error("Missing reference catalog: " + sourcePath);
  const source = JSON.parse(fs.readFileSync(sourcePath, "utf8"));
  const candidates = source.records.filter(record => record.tags?.includes("bestiary") || record.content?.documentType === "bestiary");
  const typed = [];
  const rejected = [];
  for (const record of candidates) {
    const parsed = parseMonster(record, edition.year);
    if (parsed) typed.push(parsed);
    else rejected.push({ id: record.id, name: record.name, sourcePath: record.content?.sourcePath || null });
  }
  const catalog = {
    rulesetId: edition.rulesetId,
    sourceCommit: source.sourceCommit,
    parserVersion: "1.0.0",
    entityType: "monster",
    candidateCount: candidates.length,
    typedCount: typed.length,
    rejectedCount: rejected.length,
    records: typed,
    rejected,
  };
  fs.writeFileSync(path.join(output, edition.year + "-monsters.json"), JSON.stringify(catalog, null, 2) + "\n");
  console.log("Typed monsters " + edition.year + ": " + typed.length + "/" + candidates.length + " parsed; " + rejected.length + " retained for manual/parser review.");
}

const manifestPath = path.join(root, "manifest.json");
const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
for (const edition of editions) {
  const ruleset = manifest.rulesets.find(item => item.id === edition.rulesetId);
  const catalog = JSON.parse(fs.readFileSync(path.join(output, edition.year + "-monsters.json"), "utf8"));
  if (!ruleset) throw new Error("Ruleset is not registered in manifest: " + edition.rulesetId);
  ruleset.typedCatalogs = [{ entityType: "monster", file: "typed/" + edition.year + "-monsters.json", recordCount: catalog.typedCount }];
}
fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + "\n");
