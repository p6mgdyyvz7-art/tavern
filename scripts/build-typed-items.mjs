import fs from "node:fs";
import path from "node:path";

const root = path.join(process.cwd(), "data/knowledge");
const output = path.join(root, "typed");
fs.mkdirSync(output, { recursive: true });

const editions = [
  { year: "2014", rulesetId: "dnd5e-2014" },
  { year: "2024", rulesetId: "dnd5e-2024" },
];
const rarities = ["very rare", "uncommon", "common", "rare", "legendary", "artifact", "varies"];

function clean(value) {
  return String(value || "").replace(/<br\s*\/?>/gi, " ").replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&mdash;/g, "—")
    .replace(/&ndash;/g, "–").replace(/&#39;/g, "'").replace(/&quot;/g, '"')
    .replace(/\s+/g, " ").trim();
}

function slug(value) {
  return String(value).toLowerCase().normalize("NFKD").replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

function parseQuantity(value) {
  const text = String(value || "").replace(/,/g, "").trim();
  if (/^\d+\/\d+$/.test(text)) {
    const [a, b] = text.split("/").map(Number);
    return a / b;
  }
  const fractions = { "½": 0.5, "¼": 0.25, "¾": 0.75, "1½": 1.5, "1¼": 1.25, "1¾": 1.75 };
  if (fractions[text] !== undefined) return fractions[text];
  const n = Number(text);
  return Number.isFinite(n) ? n : null;
}

function parseCost(value) {
  const match = /(1[½¼¾]|[\d,]+(?:\/\d+)?|[½¼¾])\s*(gp|sp|cp)\b/i.exec(String(value || ""));
  if (!match) return null;
  const quantity = parseQuantity(match[1]);
  return quantity === null ? null : { quantity, denomination: match[2].toLowerCase() };
}

function parseWeight(value) {
  const match = /(1[½¼¾]|[\d,]+(?:\/\d+)?|[½¼¾])\s*lb\.?/i.exec(String(value || ""));
  if (!match) return null;
  return parseQuantity(match[1]);
}

function markdownTableRows(markdown, headerName) {
  const lines = markdown.split(/\r?\n/);
  const index = lines.findIndex(line => line.trim().startsWith("|") && line.toLowerCase().includes(headerName.toLowerCase()));
  if (index < 0) return [];
  const rows = [];
  for (const line of lines.slice(index + 1)) {
    if (!line.trim().startsWith("|")) break;
    if (/^\s*\|[\s:|-]+\|\s*$/.test(line)) continue;
    const cells = line.split("|").slice(1, -1).map(cell => clean(cell.replace(/\*\*/g, "").replace(/~/g, "").replace(/\*/g, "")));
    if (cells.length >= 3 && cells[0]) rows.push(cells);
  }
  return rows;
}

function htmlTableRows(markdown, requiredHeaders) {
  const table = /<table[\s\S]*?<\/table>/i.exec(markdown)?.[0];
  if (!table) return [];
  const rows = [];
  for (const row of table.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const cells = [...row[1].matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi)].map(cell => clean(cell[1]));
    if (cells.length < requiredHeaders) continue;
    if (cells[0].toLowerCase() === "item" || cells[0].toLowerCase() === "armor") continue;
    rows.push(cells);
  }
  return rows;
}

function namedDescriptions(markdown) {
  const result = new Map();
  const lines = markdown.split(/\r?\n/);
  let current = null;
  const patterns = [
    /^\s*\*\*\*(.+?)\*\*\*\s*\.?\s*(.*)$/,
    /^\s*___(.+?)___\s*\.?\s*(.*)$/,
    /^\s*\*\*_([^*]+?)_\*\*\s*\.?\s*(.*)$/,
    /^\s*\*\*([^*]+?)\*\*\s*\.?\s*(.*)$/,
  ];
  for (const line of lines) {
    const match = patterns.map(pattern => pattern.exec(line)).find(Boolean);
    if (match) {
      if (current) result.set(slug(current.name), current.description.trim());
      current = { name: match[1].replace(/[._]+$/, "").trim(), description: match[2] || "" };
    } else if (current) current.description += "\n" + line;
  }
  if (current) result.set(slug(current.name), current.description.trim());
  return result;
}

function itemRecord(base, name, content, suffix) {
  return {
    id: base.rulesetId + ".equipment." + slug(name) + (suffix ? "." + suffix : ""),
    type: "item",
    rulesetId: base.rulesetId,
    name,
    aliases: [],
    summary: content.description ? content.description.split(/[.!?]\s/)[0].slice(0, 240) : name,
    tags: ["equipment", "adventuring-gear", base.year],
    relations: [],
    sourceId: base.sourceId,
    licenseId: base.licenseId,
    content,
  };
}

function parseMagicItem(record, year) {
  const markdown = record.content?.markdown || "";
  const lines = markdown.split(/\r?\n/);
  const metaIndex = lines.findIndex(line => /^[_*].*[_*]$/.test(line.trim()) && (rarities.some(rarity => line.toLowerCase().includes(rarity)) || /rarity by figurine/i.test(line)));
  if (metaIndex < 0) return null;
  const meta = lines[metaIndex].trim().replace(/^[_*]+|[_*]+$/g, "").trim();
  const categoryMatch = /^([A-Za-z][A-Za-z ]*?)(?:\s*\(|,)/.exec(meta);
  const category = categoryMatch?.[1]?.trim().toLowerCase() || "";
  if (!category) return null;
  const parentheticalComma = meta.indexOf("),");
  const rarityStart = parentheticalComma >= 0 ? parentheticalComma + 2 : meta.indexOf(",") + 1;
  const rarityText = meta.slice(rarityStart).trim();
  const rarityMatches = [...new Set(rarityText.match(/very rare|uncommon|common|rare|legendary|artifact|varies/gi) || [])].map(value => value.toLowerCase());
  if (/rarity by figurine/i.test(rarityText) && !rarityMatches.includes("varies")) rarityMatches.push("varies");
  const attunement = /requires attunement/i.exec(meta);
  const requirements = /requires attunement(?:\s+by\s+([^)]*))?/i.exec(meta)?.[1]?.trim() || "";
  const description = lines.slice(metaIndex + 1).join("\n").trim();
  return {
    ...record,
    type: "item",
    content: {
      category,
      itemType: category,
      ...(rarityMatches.length ? { rarity: rarityMatches.join(", ") } : rarityText ? { rarity: rarityText } : {}),
      requiresAttunement: !!attunement,
      ...(requirements ? { attunementRequirements: requirements } : {}),
      description,
      sourceMarkdown: markdown,
      parsing: { method: "srd-item-parser-v1", sourceYear: year },
    },
  };
}


function parseMarkdownArmorRows(record, base) {
  const markdown = record.content?.markdown || "";
  const lines = markdown.split(/\r?\n/);
  const result = [];
  let armorCategory = "light";
  for (const line of lines) {
    if (!/^\s*\|/.test(line)) continue;
    const cells = line.split("|").slice(1, -1).map(value => clean(value.replace(/\*\*/g, "")));
    if (cells.length < 6) continue;
    const first = cells[0].toLowerCase();
    if (first === "light armor") { armorCategory = "light"; continue; }
    if (first === "medium armor") { armorCategory = "medium"; continue; }
    if (first === "heavy armor") { armorCategory = "heavy"; continue; }
    if (first === "armor" || first === "name") continue;
    const [name, costText, acText, strengthText, stealthText, weightText] = cells;
    if (!name) continue;
    const baseAc = /(\d+)/.exec(acText);
    if (!baseAc) continue;
    const isShield = /shield/i.test(name);
    const dexCap = /max\s*(\d+)/i.exec(acText);
    const usesDex = /dex modifier/i.test(acText);
    const content = {
      category: isShield ? "shield" : "armor",
      armorCategory: isShield ? "shield" : armorCategory,
      baseAC: Number(baseAc[1]),
      dexterityModifier: usesDex ? (dexCap ? "capped" : "full") : "none",
      stealthDisadvantage: /disadvantage/i.test(stealthText),
      isShield,
      ...(dexCap ? { dexterityCap: Number(dexCap[1]) } : {}),
      ...(Number(/str\s*(\d+)/i.exec(strengthText)?.[1]) ? { strengthRequirement: Number(/str\s*(\d+)/i.exec(strengthText)[1]) } : {}),
      ...(parseWeight(weightText) !== null ? { weight: parseWeight(weightText) } : {}),
      ...(parseCost(costText) ? { cost: parseCost(costText) } : {}),
      sourceRow: cells,
      parsing: { method: "srd-armor-markdown-parser-v1", sourceYear: base.year },
    };
    result.push({
      id: base.rulesetId + ".armor." + slug(name),
      type: "armor",
      rulesetId: base.rulesetId,
      name,
      aliases: [],
      summary: name + " · AC " + content.baseAC,
      tags: ["equipment", "armor", base.year],
      relations: [],
      sourceId: base.sourceId,
      licenseId: base.licenseId,
      content,
    });
  }
  return result;
}

function parseArmorRows(record, base) {
  const markdown = record.content?.markdown || "";
  const table = /<table[\s\S]*?<\/table>/i.exec(markdown)?.[0];
  if (!table) return [];
  const result = [];
  let armorCategory = "light";
  for (const row of table.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const header = /<th[^>]*colspan/i.test(row[1]);
    if (header) {
      const label = clean(row[1]).toLowerCase();
      if (label.includes("medium armor")) armorCategory = "medium";
      else if (label.includes("heavy armor")) armorCategory = "heavy";
      else if (label.includes("light armor")) armorCategory = "light";
      else if (label.includes("shield")) armorCategory = "shield";
      continue;
    }
    const cells = [...row[1].matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi)].map(cell => clean(cell[1]));
    if (cells.length < 6) continue;
    const [name, acText, strengthText, stealthText, weightText, costText] = cells;
    if (!name || name.toLowerCase() === "armor") continue;
    const baseAc = /(\d+)/.exec(acText);
    if (!baseAc) continue;
    const isShield = armorCategory === "shield" || /shield/i.test(name);
    const dexCap = /max\s*(\d+)/i.exec(acText);
    const usesDex = /dex modifier/i.test(acText);
    const content = {
      category: isShield ? "shield" : "armor",
      armorCategory: isShield ? "shield" : armorCategory,
      baseAC: Number(baseAc[1]),
      dexterityModifier: usesDex ? (dexCap ? "capped" : "full") : "none",
      stealthDisadvantage: /disadvantage/i.test(stealthText),
      isShield,
      ...(dexCap ? { dexterityCap: Number(dexCap[1]) } : {}),
      ...(Number(/str\s*(\d+)/i.exec(strengthText)?.[1]) ? { strengthRequirement: Number(/str\s*(\d+)/i.exec(strengthText)[1]) } : {}),
      ...(parseWeight(weightText) !== null ? { weight: parseWeight(weightText) } : {}),
      ...(parseCost(costText) ? { cost: parseCost(costText) } : {}),
      sourceRow: cells,
      parsing: { method: "srd-armor-table-parser-v1", sourceYear: base.year },
    };
    result.push({
      id: base.rulesetId + ".armor." + slug(name),
      type: "armor",
      rulesetId: base.rulesetId,
      name,
      aliases: [],
      summary: name + " · AC " + content.baseAC,
      tags: ["equipment", "armor", base.year],
      relations: [],
      sourceId: base.sourceId,
      licenseId: base.licenseId,
      content,
    });
  }
  return result;
}

for (const edition of editions) {
  const referencePath = path.join(root, "reference", edition.year + ".json");
  const source = JSON.parse(fs.readFileSync(referencePath, "utf8"));
  const base = {
    year: edition.year,
    rulesetId: edition.rulesetId,
    sourceId: edition.year === "2014" ? "wotc-srd-5.1" : "wotc-srd-5.2.1",
    licenseId: "cc-by-4.0",
  };
  const typed = [];
  const rejected = [];
  const magicCandidates = source.records.filter(record => record.tags?.includes("magic-items") && (record.content?.markdown || "").split(/\r?\n/).some(line => /^[_*].*[_*]$/.test(line.trim()) && (rarities.some(rarity => line.toLowerCase().includes(rarity)) || /rarity by figurine/i.test(line))));
  for (const record of magicCandidates) {
    const parsed = parseMagicItem(record, edition.year);
    if (parsed) typed.push(parsed);
    else rejected.push({ id: record.id, name: record.name, sourcePath: record.content?.sourcePath || null, reason: "missing item metadata" });
  }

  const gearRecord = edition.year === "2014"
    ? source.records.find(record => record.name === "Adventuring Gear" && record.content?.sourcePath?.includes("Adventuring_Gear"))
    : source.records.find(record => record.name === "Ammunition (Varies)" && record.content?.sourcePath === "equipment.md");
  if (gearRecord) {
    const descriptions = namedDescriptions(gearRecord.content.markdown || "");
    const rows = edition.year === "2014"
      ? markdownTableRows(gearRecord.content.markdown || "", "Item")
      : htmlTableRows(gearRecord.content.markdown || "", 3);
    for (const cells of rows) {
      const name = cells[0].replace(/^~\s*/, "").trim();
      if (!name || /^(ammunition|arcane focus|druidic focus)$/i.test(name) && cells[1] === "" && cells[2] === "") continue;
      const weightIndex = edition.year === "2014" ? 2 : 1;
      const costIndex = edition.year === "2014" ? 1 : 2;
      const weight = parseWeight(cells[weightIndex]);
      const cost = parseCost(cells[costIndex]);
      const description = descriptions.get(slug(name)) || "";
      const content = {
        category: "adventuring gear",
        itemType: "adventuring gear",
        ...(weight !== null ? { weight } : {}),
        ...(cost ? { cost } : {}),
        ...(description ? { description } : {}),
        sourceRow: cells,
        parsing: { method: "srd-equipment-table-parser-v1", sourceYear: edition.year },
      };
      typed.push(itemRecord(base, name, content, "gear"));
    }
  }

  if (edition.year === "2024") {
    const armorRecord = source.records.find(record => record.name === "Armor" && record.content?.sourcePath === "equipment.md");
    if (armorRecord) typed.push(...parseArmorRows(armorRecord, base));
  } else {
    const armorRecord = source.records.find(record => record.content?.sourcePath === "04_Equipment/Armor.md" && (record.content?.markdown || "").includes("| Armor"));
    const parsedArmor = armorRecord ? parseMarkdownArmorRows(armorRecord, base) : [];
    console.log("Typed 2014 armor source:", armorRecord?.name || "not found", "parsed rows:", parsedArmor.length);
    typed.push(...parsedArmor);
  }

  const unique = new Map();
  for (const record of typed) {
    const key = record.type + ":" + slug(record.name);
    if (!unique.has(key)) unique.set(key, record);
    else {
      const current = unique.get(key);
      const primary = current.content.sourceMarkdown ? current.content : null;
      const merged = { ...current.content, ...Object.fromEntries(Object.entries(record.content).filter(([field, value]) => value !== undefined && value !== "")) };
      if (primary) {
        for (const field of ["category", "itemType", "rarity", "requiresAttunement", "attunementRequirements", "description", "sourceMarkdown"]) {
          if (primary[field] !== undefined) merged[field] = primary[field];
        }
      }
      current.content = merged;
    }
  }
  const records = [...unique.values()];
  const catalog = {
    rulesetId: edition.rulesetId,
    sourceCommit: source.sourceCommit,
    parserVersion: "1.0.0",
    entityType: "item",
    candidateCount: records.length + rejected.length,
    typedCount: records.length,
    rejectedCount: rejected.length,
    records,
    rejected,
  };
  fs.writeFileSync(path.join(output, edition.year + "-items.json"), JSON.stringify(catalog, null, 2) + "\n");
  console.log("Typed items " + edition.year + ": " + records.length + " records; " + magicCandidates.length + " magic-item candidates; " + rejected.length + " rejected.");
}

const manifestPath = path.join(root, "manifest.json");
const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
for (const edition of editions) {
  const ruleset = manifest.rulesets.find(item => item.id === edition.rulesetId);
  const catalog = JSON.parse(fs.readFileSync(path.join(output, edition.year + "-items.json"), "utf8"));
  if (!ruleset) throw new Error("Ruleset is not registered in manifest: " + edition.rulesetId);
  const declarations = (ruleset.typedCatalogs || []).filter(item => item.entityType !== "item");
  declarations.push({ entityType: "item", file: "typed/" + edition.year + "-items.json", recordCount: catalog.typedCount });
  ruleset.typedCatalogs = declarations;
}
fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + "\n");
