import fs from "node:fs";
import path from "node:path";

const root = path.join(process.cwd(), "data/knowledge");
const output = path.join(root, "typed");
fs.mkdirSync(output, { recursive: true });

const editions = [
  { year: "2014", rulesetId: "dnd5e-2014" },
  { year: "2024", rulesetId: "dnd5e-2024" },
];
const sizes = ["Tiny", "Small", "Medium", "Large", "Huge", "Gargantuan"];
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
  for (const part of stripHtml(match[1]).split(",")) {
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

  const lines = markdown.split(/\r?\n/);
  const headerIndex = lines.findIndex(line => /\bSTR\b/.test(line) && /\bDEX\b/.test(line) && /\bCON\b/.test(line) && /\bCHA\b/.test(line));
  if (headerIndex >= 0) {
    const row = lines.slice(headerIndex + 1).find(line => /^\s*\|/.test(line) && /\d+\s*\(/.test(line));
    if (row) {
      const values = row.split("|").map(value => value.trim()).filter(Boolean);
      const codes = ["STR", "DEX", "CON", "INT", "WIS", "CHA"];
      if (values.length >= 6) values.slice(0, 6).forEach((value, index) => {
        const score = /^(\d{1,2})\s*\(/.exec(value);
        if (score) scores[abilityCodes[codes[index]]] = Number(score[1]);
      });
    }
  }

  const plain = stripHtml(markdown);
  for (const [code, key] of Object.entries(abilityCodes)) {
    const match = new RegExp("\\b" + code + "\\s+(\\d{1,2})\\s+[+-]?\\d+").exec(plain);
    if (match && !Number.isInteger(scores[key])) scores[key] = Number(match[1]);
  }
  return abilities.every(key => Number.isInteger(scores[key])) ? scores : null;
}

function parseNamedEntries(section) {
  if (!section) return [];
  const entries = [];
  let current = null;
  const patterns = [
    /^\s*\*\*\*(.+?)\*\*\*\s*\.?\s*(.*)$/,
    /^\s*___(.+?)___\s*\.?\s*(.*)$/,
    /^\s*\*\*_([^*]+?)_\*\*\s*\.?\s*(.*)$/,
    /^\s*\*\*([^*]+?)\*\*\s*\.?\s*(.*)$/,
    /^\s*__([^_]+?)__\s*\.?\s*(.*)$/,
  ];
  for (const line of section.split(/\r?\n/)) {
    const match = patterns.map(pattern => pattern.exec(line)).find(Boolean);
    if (match) {
      if (current && current.description.trim()) entries.push({ name: current.name, description: stripHtml(current.description) });
      current = { name: match[1].replace(/[._]+$/, "").trim(), description: match[2] || "" };
    } else if (current) {
      current.description += "\n" + line;
    }
  }
  if (current && current.description.trim()) entries.push({ name: current.name, description: stripHtml(current.description) });
  return entries.filter(entry => entry.name && entry.description);
}

function parseActions(markdown, heading) {
  const section = new RegExp("^#{3,6}\\s+" + heading + "\\s*\\n([\\s\\S]*?)(?=^#{3,6}\\s+|$)", "im").exec(markdown)?.[1];
  return parseNamedEntries(section);
}

function parseMonster(record, year) {
  const markdown = record.content?.markdown || "";
  const firstLine = markdown.split(/\r?\n/).map(line => line.trim()).find(Boolean) || "";
  const statLine = markdown.split(/\r?\n/).map(line => line.trim()).find(line => /^_(?:[^_]+)_$/.test(line) || /^\*(?:[^*]+)\*$/.test(line) || new RegExp("^(" + sizes.join("|") + ")\\s+.+,\\s+.+$", "i").test(line)) || "";
  const statText = statLine.replace(/^[_*]+|[_*]+$/g, "").trim();
  const identity = new RegExp("^(" + sizes.join("|") + ")\\s+(.+?),\\s*(.+)$", "i").exec(statText);
  if (!identity) return null;

  const plain = stripHtml(markdown);
  const ac = /(?:\*\*)?AC(?:\*\*)?\s+(\d+)/i.exec(markdown) || /(?:\*\*)?Armor Class(?:\*\*)?\s+(\d+)/i.exec(markdown);
  const hp = /(?:\*\*)?HP(?:\*\*)?\s+(\d+)\s*\(([^)]+)\)/i.exec(markdown) || /(?:\*\*)?Hit Points(?:\*\*)?\s+(\d+)\s*\(([^)]+)\)/i.exec(markdown);
  const speed = parseSpeed(markdown);
  const abilityScores = parseAbilities(markdown);
  const cr = /(?:\*\*)?CR(?:\*\*)?\s+(\d+(?:\/\d+)?)\s*\(XP\s+([\d,]+)/i.exec(markdown) ||
    /(?:\*\*)?Challenge(?:\*\*)?\s+(\d+(?:\/\d+)?)/i.exec(markdown);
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

  const saves = /(?:\*\*)?Saving Throws(?:\*\*)?\s+([^<\n]+)/i.exec(markdown);
  if (saves) {
    const savingThrows = {};
    for (const part of stripHtml(saves[1]).split(",")) {
      const match = /^\s*(STR|DEX|CON|INT|WIS|CHA)\s+([+-]?\d+)/i.exec(part);
      if (match) savingThrows[abilityCodes[match[1].toUpperCase()]] = Number(match[2]);
    }
    if (Object.keys(savingThrows).length) content.savingThrows = savingThrows;
  }

  const skillLine = /(?:\*\*)?Skills(?:\*\*)?\s+([^<\n]+)/i.exec(markdown);
  if (skillLine) {
    const skills = {};
    for (const part of stripHtml(skillLine[1]).split(",")) {
      const match = /^\s*([^+]+?)\s+([+-]?\d+)\s*$/.exec(part);
      if (match) skills[match[1].trim().toLowerCase()] = Number(match[2]);
    }
    if (Object.keys(skills).length) content.skills = skills;
  }

  const senses = /(?:\*\*)?Senses(?:\*\*)?\s+([^<\n]+)/i.exec(markdown);
  if (senses) content.senses = { text: stripHtml(senses[1]) };
  const languages = /(?:\*\*)?Languages(?:\*\*)?\s+([^<\n]+)/i.exec(markdown);
  if (languages) content.languages = stripHtml(languages[1]).split(",").map(value => value.trim()).filter(Boolean);

  if (year === "2014") {
    const challengeIndex = markdown.search(/(?:\*\*)?Challenge(?:\*\*)?\s+\d/i);
    if (challengeIndex >= 0) {
      const traitSection = markdown.slice(challengeIndex).split(/^#{3,6}\s+Actions\s*$/im)[0];
      const traits = parseNamedEntries(traitSection);
      if (traits.length) content.traits = traits;
    }
  }

  for (const [heading, key] of [["Traits", "traits"], ["Actions", "actions"], ["Bonus Actions", "bonusActions"], ["Reactions", "reactions"], ["Legendary Actions", "legendaryActions"]]) {
    const entries = parseActions(markdown, heading);
    if (entries.length) content[key] = entries;
  }

  return { ...record, type: "monster", summary: record.summary || firstLine, content };
}

for (const edition of editions) {
  const sourcePath = path.join(root, "reference", edition.year + ".json");
  if (!fs.existsSync(sourcePath)) throw new Error("Missing reference catalog: " + sourcePath);
  const source = JSON.parse(fs.readFileSync(sourcePath, "utf8"));
  const candidates = source.records.filter(record => {
    const sourcePath = record.content?.sourcePath || "";
    if (edition.year === "2014") return /^10_Monsters\/Monsters_Each\//i.test(sourcePath) && !/Customizing_NPCs/i.test(sourcePath);
    return /^(animals|monsters-a-z)\.md$/i.test(sourcePath);
  });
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
    parserVersion: "1.2.0",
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
