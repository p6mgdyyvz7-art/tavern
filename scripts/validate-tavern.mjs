import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const html = readFileSync("index.html", "utf8");
const scripts = [...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/gi)]
  .map((match) => match[1])
  .filter((source) => source.trim());

assert.ok(scripts.length > 0, "index.html must contain at least one non-empty script");

for (const [index, source] of scripts.entries()) {
  try {
    new Function(source);
  } catch (error) {
    throw new Error("Inline script #" + (index + 1) + " has invalid JavaScript: " + error.message);
  }
}

const required = [
  ["weapon model", /kind:\s*["']weapon["']|kind\s*===?\s*["']weapon["']/],
  ["armor model", /kind:\s*["']armor["']|kind\s*===?\s*["']armor["']/],
  ["2014 ruleset", /dnd5e-2014/],
  ["2024 ruleset", /dnd5e-2024/],
  ["weapon damage", /damage/],
  ["armor Dexterity rule", /dexterity/],
  ["inventory snapshot", /structuredClone/],
  ["legacy AC compatibility", /item\.ac|\.ac\)\s*\|\|\s*0/],
  ["armor class calculation", /armorClassValue/],
];

for (const [label, pattern] of required) {
  assert.match(html, pattern, "Missing expected feature: " + label);
}

console.log("Validated " + scripts.length + " inline JavaScript block(s) and " + required.length + " Tavern feature invariants.");
