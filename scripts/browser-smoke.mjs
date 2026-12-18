import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";

const html = await readFile(new URL("../index.html", import.meta.url));
const server = createServer((request, response) => {
  if (request.url === "/" || request.url === "/index.html") {
    response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    response.end(html);
    return;
  }
  if (request.url === "/data/characters/eiren.json") {
    const file = new URL("../data/characters/eiren.json", import.meta.url);
    readFile(file).then(data => {
      response.writeHead(200, { "content-type": "application/json; charset=utf-8" });
      response.end(data);
    }).catch(() => { response.writeHead(404); response.end("Starter character not found"); });
    return;
  }
  if (["/sw.js", "/manifest.webmanifest", "/icon.svg"].includes(request.url)) {
    const file = new URL("../" + request.url.slice(1), import.meta.url);
    const contentType = request.url.endsWith(".webmanifest") ? "application/manifest+json" : request.url.endsWith(".svg") ? "image/svg+xml" : "text/javascript; charset=utf-8";
    readFile(file).then(data => {
      response.writeHead(200, { "content-type": contentType });
      response.end(data);
    }).catch(() => { response.writeHead(404); response.end("Static file not found"); });
    return;
  }
  if (/^\/art\/tavern-[a-z-]+\.webp$/.test(request.url || "")) {
    readFile(new URL(".." + request.url, import.meta.url)).then(data => {
      response.writeHead(200, { "content-type": "image/webp" });
      response.end(data);
    }).catch(() => { response.writeHead(404); response.end("Artwork not found"); });
    return;
  }
  const knowledgeMatch = /^\/data\/knowledge\/(manifest\.json|reference\/(2014|2024)\.json|localized\/(2014|2024)\.json|typed\/(2014|2024)-(monsters|spells|items)\.json)$/.exec(request.url || "");
  if (knowledgeMatch) {
    const file = new URL("../data/knowledge/" + knowledgeMatch[1], import.meta.url);
    readFile(file).then(data => {
      response.writeHead(200, { "content-type": "application/json; charset=utf-8" });
      response.end(data);
    }).catch(() => { response.writeHead(404); response.end("Knowledge data not generated"); });
    return;
  }
  response.writeHead(404);
  response.end("Not found");
});

await new Promise((resolve) => server.listen(4173, "127.0.0.1", resolve));
let browser;

try {
  browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();
  const pageErrors = [];
  page.on("pageerror", error => pageErrors.push(error.message));
  const unexpectedDialogs = [];
  page.on("dialog", async (dialog) => {
    if (dialog.type() === "confirm" && dialog.message().startsWith("Удалить персонажа «Эйрен Междузвёздный»?")) await dialog.accept();
    else if (dialog.type() === "prompt") await dialog.accept("1");
    else if (dialog.type() === "alert" && dialog.message().startsWith("Получено опыта:")) await dialog.accept();
    else { unexpectedDialogs.push(dialog.message()); await dialog.accept(); }
  });

  await page.goto("http://127.0.0.1:4173");
  try {
    await page.waitForFunction(async () => {
      if (!("serviceWorker" in navigator)) return false;
      const registrations = await navigator.serviceWorker.getRegistrations();
      return registrations.some(registration => !!registration.active);
    }, null, { timeout: 15000 });
  } catch (error) {
    const registrations = await page.evaluate(async () => "serviceWorker" in navigator
      ? (await navigator.serviceWorker.getRegistrations()).map(registration => ({
          scope: registration.scope,
          installing: registration.installing?.state || null,
          waiting: registration.waiting?.state || null,
          active: registration.active?.state || null
        }))
      : []);
    throw new Error("Service Worker did not activate: " + JSON.stringify(registrations) + "; " + error.message);
  }
  // Each test page starts in a fresh context. Wait for the worker to claim it without racing a reload.
  await page.waitForFunction(() => !!navigator.serviceWorker?.controller, null, { timeout: 15000 });

  await page.waitForFunction(() => JSON.parse(localStorage.getItem("tavern-state") || "{}").character?.starterCharacterId === "eiren-betweenstars");
  const starterState = await page.evaluate(() => JSON.parse(localStorage.getItem("tavern-state")));
  assert.equal(starterState.character.name, "Эйрен Междузвёздный", "a clean first launch should install Eiren");
  assert.equal(starterState.character.build.classChoice.name, "Бард");
  assert.equal(starterState.character.build.speciesChoice.name, "Полуэльф");
  assert.equal(starterState.character.build.subclassChoice.name, "Коллегия знаний");
  assert.equal(starterState.character.companion.name, "Клякса");
  assert.ok(starterState.items.some(item => item.name === "Камертон последней ноты"));

  // A browser save export must include the active character and the complete slot payload.
  const [saveDownload] = await Promise.all([
    page.waitForEvent("download"),
    page.locator("#exportTavernSave").click()
  ]);
  const exportedPath = await saveDownload.path();
  assert.ok(exportedPath, "save export should produce a downloadable JSON file");
  const exportedSave = JSON.parse(await readFile(exportedPath, "utf8"));
  assert.equal(exportedSave.activeCharacterId, "eiren-betweenstars");
  assert.equal(exportedSave.characters[0].character.name, "Эйрен Междузвёздный");
  assert.ok(exportedSave.characters[0].equipment.Броня, "export should retain equipped armor");
  assert.ok(exportedSave.characters[0].character.spellcasting, "export should retain spellcasting data");
  await page.locator(".character-slot").filter({ hasText: "Эйрен Междузвёздный" }).locator("[data-open-character]").click();
  assert.equal(await page.locator("#starterStoryPanel").isVisible(), true);
  await page.locator("#removeStarterCharacter").click();
  await page.locator("#characterSelect:not(.hidden)").waitFor();
  assert.equal(await page.getByText("Эйрен Междузвёздный",{exact:true}).filter({visible:true}).count(), 0, "deleting Eiren returns to a roster without him");
  assert.equal((await page.evaluate(() => JSON.parse(localStorage.getItem("tavern-state")))).starterCharacterDismissed, true);
  await page.reload();
  await page.waitForFunction(() => !!navigator.serviceWorker?.controller, null, { timeout: 10000 });
  assert.equal(await page.locator("#characterSlotsCount").innerText(), "0 / 5", "a dismissed starter must leave the roster empty after reload");
  assert.equal(await page.locator("#characterSlots [data-open-character]").count(), 0);

  // Tavern's original background presets must be selectable and saved as functional background snapshots.
  await page.locator('[data-create-character="0"]').click();
  await page.locator("#bdName").fill("Безымянный искатель");
  for (let step = 0; step < 3; step++) await page.locator("#builderNext").click();
  await page.locator("#builderBody summary").filter({hasText:"Предыстории Tavern с игровыми свойствами"}).click();
  const backgroundPreset = page.locator("#bdBackgroundPreset");
  assert.ok(await backgroundPreset.locator("option").count() >= 16, "the builder should offer at least 15 original Tavern backgrounds");
  await backgroundPreset.selectOption("tavern-bg-02");
  assert.match(await page.locator("#builderBody").innerText(), /Охотник на чудовищ/);
  for (let step = 0; step < 3; step++) await page.locator("#builderNext").click();
  const backgroundState = await page.evaluate(() => JSON.parse(localStorage.getItem("tavern-state")));
  const chosenBackground = backgroundState.character.build.backgroundChoice;
  assert.equal(chosenBackground.name, "Охотник на чудовищ");
  assert.match(chosenBackground.content.markdown, /Владение навыками:\*\* Выживание, Внимательность/);
  assert.match(chosenBackground.content.markdown, /Особенность:/);
  assert.equal(await page.locator("#bdBiography").count(), 0, "the builder should close after saving");
  await page.locator("#editChar").click();
  for (let step = 0; step < 3; step++) await page.locator("#builderNext").click();
  const biographyEdit = page.locator("#bdBiography");
  await biographyEdit.fill("Я вырос на окраине леса и поклялся найти того, кто сжёг мой дом.");
  await page.locator("#builderNext").click();
  await page.locator("#builderNext").click();
  const finalBiography = page.locator("#bdBiographyFinal");
  assert.equal(await finalBiography.inputValue(), "Я вырос на окраине леса и поклялся найти того, кто сжёг мой дом.");
  await finalBiography.fill("Я вырос на окраине леса. Моя история начинается с пропавшего брата.");
  await page.locator("#builderNext").click();
  const biographyState = await page.evaluate(() => JSON.parse(localStorage.getItem("tavern-state")));
  assert.equal(biographyState.character.biography, "Я вырос на окраине леса. Моя история начинается с пропавшего брата.");


  // Character languages combine automatic proficiencies with freely added player choices.
  await page.locator("#characterLanguages").getByRole("button", { name: "Изменить" }).click();
  await page.locator("#customCharacterLanguage").fill("Древний торговый");
  await page.locator("#saveCharacterLanguages").click();
  const languageState = await page.evaluate(() => JSON.parse(localStorage.getItem("tavern-state")));
  assert.deepEqual(languageState.character.manualLanguages, ["Древний торговый"]);
  assert.match(await page.locator("#characterLanguages").innerText(), /Древний торговый/);

  // The removed item-library UI must stay absent; items are added through inventory and the SRD reference.
  assert.equal(await page.getByRole("button", { name: "Библиотека" }).count(), 0);

  // The full SRD reference catalog must be served by the application, searchable, and edition-filtered.
  await page.getByRole("button", { name: "Справочник" }).click();
  await page.locator("#knowledgeCount").waitFor();
  await page.waitForFunction(() => document.querySelector("#knowledgeStatus")?.textContent?.includes("Загружено"));
  const catalogCount = await page.locator("#knowledgeCount").innerText();
  assert.match(catalogCount, /[0-9]/, "reference catalog should report loaded records");
  const statusText = await page.locator("#knowledgeStatus").innerText();
  assert.match(statusText, /Загружено/, "reference catalog should load both editions");
    const typedCountMatch = statusText.match(/структурировано\s*([\d\s\u00a0\u202f]+)игровых\s*записей\s*в каталогах/);
  const typedCount = Number(typedCountMatch?.[1].replace(/\D/g, "") || 0);
  assert.ok(typedCount > 1246, "typed item catalogs should load alongside monsters and spells");
  await page.locator("#knowledgeEdition").selectOption("2014");
  await page.locator("#knowledgeSearch").fill("Кислотная стрела");
  const acidArrow2014 = page.locator("#knowledgeResults .library-item").filter({ hasText: "Кислотная стрела" }).filter({ hasText: "Структурированная карточка" }).first();
  await acidArrow2014.getByRole("button", { name: "Открыть запись" }).click();
  assert.equal(await page.locator(".spell-card").count(), 1, "2014 spell should render a structured spell card");
  const acidArrow2014Details = await page.locator("#knowledgeResults").innerText();
  assert.match(acidArrow2014Details, /90 футов/, "2014 spell card should show parsed range");
  assert.match(acidArrow2014Details, /4(?:d|к)4/i, "2014 spell card should show its Russian translated damage dice");
  await page.locator("#knowledgeResults").getByRole("button", { name: "← К результатам" }).click();
  await page.locator("#knowledgeSearch").fill("Adamantine Armor");
  const adamantineCard = page.locator("#knowledgeResults .library-item").filter({ hasText: "Adamantine Armor" }).filter({ hasText: "Структурированная карточка" }).first();
  await adamantineCard.getByRole("button", { name: "Открыть запись" }).click();
  assert.equal(await page.locator(".item-card").count(), 1, "2014 magic item should render a structured item card");
  await page.locator("#knowledgeResults").getByRole("button", { name: "← К результатам" }).click();
  await page.locator("#knowledgeSearch").fill("Стёганый");
  const paddedArmor2014 = page.locator("#knowledgeResults .library-item").filter({ hasText: "Стёганый" }).filter({ hasText: "Структурированная карточка" }).first();
  await paddedArmor2014.getByRole("button", { name: "Открыть запись" }).click();
  assert.equal(await page.locator(".armor-card").count(), 1, "2014 armor should render a structured armor card");
  await page.locator("#knowledgeResults").getByRole("button", { name: "← К результатам" }).click();
  await page.locator("#knowledgeSearch").fill("Aboleth");
  const abolethCard = page.locator("#knowledgeResults .library-item").filter({ hasText: "Aboleth" }).filter({ hasText: "Структурированная карточка" }).first();
  await abolethCard.getByRole("button", { name: "Открыть запись" }).click();
  assert.equal(await page.locator(".monster-stat-grid").count(), 1, "2014 monster should render a structured ability-score block");
  const oldAboleth = page.locator("#knowledgeResults details summary").filter({hasText:"Отличия редакции (2014)"});
  if(await oldAboleth.count()) await oldAboleth.click();
  const abolethDetails = await page.locator("#knowledgeResults").innerText();
  assert.match(abolethDetails, /135/, "2014 monster card should show parsed hit points");
  assert.match(abolethDetails, /Класс (?:брони|доспеха)/i, "2014 monster card should show parsed armor class");
  await page.locator("#knowledgeResults").getByRole("button", { name: "← К результатам" }).click();
  await page.locator("#knowledgeSearch").fill("Fireball");
  await page.locator("#knowledgeResults").getByRole("button", { name: "Открыть запись" }).first().click();
  assert.match(await page.locator("#knowledgeResults").innerText(), /Fireball/i, "reference entry should open");
  await page.locator("#knowledgeResults").getByRole("button", { name: "← К результатам" }).click();
  await page.locator("#knowledgeEdition").selectOption("2024");
  await page.locator("#knowledgeSearch").fill("Acid Arrow");
  const acidArrow2024 = page.locator("#knowledgeResults .library-item").filter({ hasText: "Acid Arrow" }).filter({ hasText: "Структурированная карточка" }).first();
  await acidArrow2024.getByRole("button", { name: "Открыть запись" }).click();
  assert.equal(await page.locator(".spell-card").count(), 1, "2024 spell should render a structured spell card");
  assert.match(await page.locator("#knowledgeResults").innerText(), /Компоненты/, "2024 spell card should show its components");
  await page.locator("#knowledgeResults").getByRole("button", { name: "← К результатам" }).click();
  await page.locator("#knowledgeSearch").fill("Backpack");
  const backpackCard = page.locator("#knowledgeResults .library-item").filter({ hasText: "Backpack" }).filter({ hasText: "Структурированная карточка" }).first();
  await backpackCard.getByRole("button", { name: "Открыть запись" }).click();
  assert.equal(await page.locator(".item-card").count(), 1, "2024 adventuring gear should render a structured item card");
  assert.match(await page.locator("#knowledgeResults").innerText(), /5 фунтов/, "2024 gear card should show its localized weight");
  await page.locator("#knowledgeResults").getByRole("button", { name: "← К результатам" }).click();
  await page.locator("#knowledgeSearch").fill("Padded Armor");
  const paddedArmorCard = page.locator("#knowledgeResults .library-item").filter({ hasText: "Padded Armor" }).filter({ hasText: "Структурированная карточка" }).first();
  await paddedArmorCard.getByRole("button", { name: "Открыть запись" }).click();
  assert.equal(await page.locator(".armor-card").count(), 1, "2024 armor should render a structured armor card");
  assert.match(await page.locator("#knowledgeResults").innerText(), /Базовый КД/, "2024 armor card should show base AC");
  await page.locator("#knowledgeResults").getByRole("button", { name: "← К результатам" }).click();
  await page.locator("#knowledgeSearch").fill("Allosaurus");
  const allosaurusCard = page.locator("#knowledgeResults .library-item").filter({ hasText: "Allosaurus" }).filter({ hasText: "Структурированная карточка" }).first();
  await allosaurusCard.getByRole("button", { name: "Открыть запись" }).click();
  assert.equal(await page.locator(".monster-stat-grid").count(), 1, "2024 monster should render a structured ability-score block");
  assert.match(await page.locator("#knowledgeResults").innerText(), /Скорость/, "2024 monster card should show parsed movement speeds");
  await page.locator("#knowledgeResults").getByRole("button", { name: "← К результатам" }).click();
  await page.locator("#knowledgeSearch").fill("Fireball");
  await page.locator("#knowledgeResults").getByRole("button", { name: "Открыть запись" }).first().click();
  assert.match(await page.locator("#knowledgeResults").innerText(), /Fireball/i, "2024 edition entry should open independently");
  await page.locator("#knowledgeResults").getByRole("button", { name: "← К результатам" }).click();
  await page.locator("#knowledgeEdition").selectOption("all");
  await page.locator("#knowledgeSearch").fill("Лечение ран");
  const cure = page.locator("#knowledgeResults .library-item").filter({ has: page.getByText("Лечение ран", {exact:true}) });
  assert.equal(await cure.count(), 1, "both editions should share a single reference entry");
  await cure.getByRole("button", {name:"Открыть запись"}).click();
  assert.equal(await page.getByRole("img", {name:"Чернильная гравюра: Лечение ран"}).count(), 1);
  assert.match(await page.locator(".spell-card").innerText(), /2d8/i);
  const oldCure = page.locator('[aria-label="Отличия редакции 2014"]');
  assert.match(await oldCure.innerText(), /1к8/i);
  await page.locator("#knowledgeResults").getByRole("button", { name: "← К результатам" }).click();
  await page.locator("#knowledgeSearch").fill("Рапира");
  const rapier = page.locator("#knowledgeResults .library-item").filter({ has: page.getByText("Рапира", {exact:true}) });
  assert.equal(await rapier.count(), 1, "rapier must open as a single reference card derived from both equipment tables");
  await rapier.getByRole("button", {name:"Открыть запись"}).click();
  assert.match(await page.locator("#knowledgeResults").innerText(), /Досаждение/);
  assert.equal(await page.getByRole("img", {name:"Рапира с ажурной гардой"}).count(), 1);
  await page.locator("#knowledgeResults").getByRole("button", { name: "← К результатам" }).click();
  await page.locator("#knowledgeSearch").fill("");


  // Character creation must keep the entire reference browser available on every step.
  await page.getByRole("button", { name: "Персонаж", exact: true }).click();
  await page.locator("#editChar").click();
  await page.locator("#bdRuleset").selectOption("dnd5e-2024");
  await page.locator("#bdName").fill("Тестовый странник");

  const checkFullReference = async () => {
    await page.locator("#openReference").click();
    await page.locator("#builderRefSearch").fill("Fireball");
    await page.locator("#builderRefContent [data-ref-open]").first().waitFor();
    await page.locator("#builderRefContent [data-ref-open]").first().click();
    await page.locator("#refDetailClose").click();
    await page.locator("#refClose").click();
    assert.ok(await page.locator("#builderNext").count(), "reference browser should return to the same builder step");
  };

  const selectBuilderChoice = async (buttonId, query, exactName) => {
    await page.locator("#" + buttonId).click();
    await page.locator("#builderRefSearch").fill(query);
    const result = page.locator("#builderRefContent .reference-result").filter({
      has: page.getByText(exactName, { exact: true })
    }).first();
    await result.locator("[data-ref-open]").click();
    assert.equal(await page.locator("#refUse").isVisible(), true, "add-to-character action should be visible immediately in the reference detail");
    assert.equal(await page.locator("#refUse").evaluate(el => el.parentElement.classList.contains("reference-detail-actions")), true, "add-to-character action should be in the sticky top action bar");
    await page.locator("#refUse").click();
  };

  await checkFullReference(); // Step 1: general details
  await page.locator("#builderNext").click();

  await selectBuilderChoice("bdBrowseSpecies", "Драконорождённый", "Драконорождённый");
  await checkFullReference(); // Step 2: species
  await page.locator("#builderNext").click();

  await selectBuilderChoice("bdBrowseClass", "Воин", "Воин");
  assert.ok(await page.locator("[data-class-skill]").count() >= 2, "2024 fighter should expose selectable class skills");
  await page.locator("[data-class-skill]").nth(0).check();
  await page.locator("[data-class-skill]").nth(1).check();
  await checkFullReference(); // Step 3: class
  await page.locator("#builderNext").click();

  await selectBuilderChoice("bdBrowseBackground", "Солдат", "Солдат");
  await checkFullReference(); // Step 4: background
  await page.locator("#builderNext").click();

  await selectBuilderChoice("bdBrowseFeat", "Бдительность", "Бдительность");
  for (const [ability, score] of [["СИЛ", 15], ["ЛОВ", 14], ["ТЕЛ", 13], ["ИНТ", 12], ["МДР", 10], ["ХАР", 8]]) {
    await page.locator("#bdStat_" + ability).fill(String(score));
  }
  await checkFullReference(); // Step 5: ability scores and feats
  await page.locator("#builderNext").click();

  await checkFullReference(); // Step 6: final review
  await page.locator("#builderNext").click();

  const createdCharacter = await page.evaluate(() => JSON.parse(localStorage.getItem("tavern-state")).character);
  assert.equal(createdCharacter.name, "Тестовый странник");
  assert.equal(createdCharacter.build.rulesetId, "dnd5e-2024");
  assert.equal(createdCharacter.build.speciesChoice.name, "Драконорождённый");
  assert.equal(createdCharacter.build.classChoice.name, "Воин");
  assert.equal(createdCharacter.build.backgroundChoice.name, "Солдат");
  assert.ok(createdCharacter.build.feats.some(feat => feat.name === "Бдительность"));
  assert.equal(createdCharacter.stats.СИЛ, 15);
  assert.equal(createdCharacter.stats.ХАР, 8);
  assert.equal(await page.locator("#charName").innerText(), "Тестовый странник");

  // Five independent character slots, XP progression, and combat mode.
  await page.locator('#backToCharacters').click();
  assert.equal(await page.locator("#characterSlots .character-slot").count(), 5, "the character section should show exactly five slots");
  await page.locator('[data-create-character="1"]').click();
  await page.locator("#bdName").fill("Второй странник");
  for (let step = 0; step < 5; step++) await page.locator("#builderNext").click();
  await page.locator("#builderNext").click();
  assert.equal(await page.locator("#charName").innerText(), "Второй странник");
  await page.locator('[data-tab="character"]').click();
  const compactLayout = await page.evaluate(() => {
    const tiles = [...document.querySelectorAll("#skillsList .skill-cell")];
    const first = tiles[0];
    const tileStyle = first ? getComputedStyle(first) : null;
    const panelStyle = getComputedStyle(document.querySelector("#character>.panel"));
    return { count: tiles.length, height: first?.getBoundingClientRect().height ?? 0, paddingTop: tileStyle?.paddingTop, panelPadding: panelStyle.paddingTop };
  });
  assert.equal(compactLayout.count, 18, "all 18 skills should remain visible");
  assert.equal(await page.locator("#skillsList .skill-group").count(), 5, "skills are grouped by their five relevant abilities");
  assert.ok(compactLayout.height <= 36, "grouped skill tiles should remain compact: " + JSON.stringify(compactLayout));
  assert.ok(parseFloat(compactLayout.panelPadding) <= 10, "character sheet panels should use compact padding");
  let savedCharacters = await page.evaluate(() => JSON.parse(localStorage.getItem("tavern-state")));
  assert.equal(savedCharacters.characters.length, 2, "creating a second character should not overwrite the first");
  assert.ok(savedCharacters.characters.some(entry => entry.character.name === "Тестовый странник"));
  assert.ok(savedCharacters.characters.some(entry => entry.character.name === "Второй странник"));

  // XP is the only level-up path: 1000 XP raises the character and persists.
  await page.locator("#addExperience").click();
  await page.locator("#experienceAmount").fill("1000");
  await page.locator("#saveExperience").click();
  assert.equal((await page.evaluate(() => JSON.parse(localStorage.getItem("tavern-state")).character.level)), 2, "1000 XP should raise the active character by one level");
  assert.equal((await page.evaluate(() => JSON.parse(localStorage.getItem("tavern-state")).character.experience)), 0, "XP remainder should be preserved after level-up");

  await page.locator("#editAbilityScores").click();
  await page.locator("#ability_СИЛ").fill("17");
  await page.locator("#saveAbilityChanges").click();
  assert.equal((await page.evaluate(() => JSON.parse(localStorage.getItem("tavern-state")).character.stats.СИЛ)), 17, "manual ability changes should persist");

  await page.locator("#editSkills").click();
  await page.locator("#skill_Акробатика").fill("7");
  await page.locator("#saveSkillChanges").click();
  assert.equal((await page.evaluate(() => JSON.parse(localStorage.getItem("tavern-state")).character.manualSkills["Акробатика"])), 7, "manual skill bonuses should persist independently");

  await page.locator('#backToCharacters').click();
  await page.locator(".character-slot").filter({ hasText: "Тестовый странник" }).locator("[data-open-character]").click();
  assert.equal(await page.locator("#charName").innerText(), "Тестовый странник", "switching characters should restore the selected character");
  assert.equal((await page.evaluate(() => JSON.parse(localStorage.getItem("tavern-state")).character.level)), 1, "level changes must stay with their own character");

  // Combat screen: HP, initiative, always-available unarmed strike, hit dice and character-local persistence.
  await page.locator('[data-tab="combat"]').click();
  const combatMaxHp = Number(await page.locator("#combatHpMax").innerText());
  assert.ok(combatMaxHp > 0, "combat screen should derive maximum HP for a built character");
  assert.equal(Number(await page.locator("#combatHpCurrent").innerText()), combatMaxHp, "new combat state should start at maximum HP");
  await page.locator("#combatHpAmount").fill("3");
  await page.locator('[data-combat-hp="damage"]').click();
  assert.equal(Number(await page.locator("#combatHpCurrent").innerText()), combatMaxHp - 3, "damage should reduce current HP");
  await page.locator("#rollCombatInitiative").click();
  assert.notEqual(await page.locator("#combatInitResult").innerText(), "Бросок ещё не сделан", "initiative should display a d20 result");

  const unarmedAttack = page.locator('#combatAttacks [data-attack-card="unarmed-strike"]').first();
  assert.equal(await unarmedAttack.count(), 1, "every character should have an unarmed strike without equipping a weapon");
  assert.equal(await page.locator("#addCombatAttack").count(), 0, "combat should not expose manual attack creation");
  assert.equal(await page.locator('#combatAttacks [data-roll-attack^="custom-"]').count(), 0, "manual custom attacks should not appear in combat");
  await unarmedAttack.locator("[data-roll-attack]").click();
  assert.match(await unarmedAttack.locator(".combat-attack-result").innerText(), /d20:/, "unarmed strike should roll an attack");
  await unarmedAttack.locator("[data-roll-damage]").click();
  assert.match(await unarmedAttack.locator(".combat-attack-result").innerText(), /Урон:/, "unarmed strike should roll damage");

  await page.locator("#combatHitDiceAmount").fill("1");
  await page.locator("#spendCombatHitDice").click();
  let combatSave = await page.evaluate(() => JSON.parse(localStorage.getItem("tavern-state")));
  assert.equal(combatSave.character.combat.spentHitDice, 1, "short rest should spend one hit die");
  await page.locator("#longCombatRest").click();
  combatSave = await page.evaluate(() => JSON.parse(localStorage.getItem("tavern-state")));
  assert.equal(combatSave.character.combat.spentHitDice, 0, "long rest should restore hit dice for a level-one character");
  assert.equal(combatSave.character.combat.currentHp, combatMaxHp, "long rest should restore HP");
  assert.equal(combatSave.character.combat.attacks.length, 0, "manual attacks should not be stored as combat attack sources");

  await page.locator('#backToCharacters').click();
  await page.locator(".character-slot").filter({ hasText: "Второй странник" }).locator("[data-open-character]").click();
  const secondCombat = await page.evaluate(() => JSON.parse(localStorage.getItem("tavern-state")).character.combat);
  assert.equal(secondCombat.spentHitDice, 0, "combat resources should remain independent between characters");
  assert.equal(secondCombat.attacks.length, 0, "custom attacks should not leak to another character");

  // The initial character-selection screen must work with real touch input, not only desktop mouse clicks.
  const mobileContext = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const mobilePage = await mobileContext.newPage();
  const mobileErrors = [];
  mobilePage.on("pageerror", error => mobileErrors.push(error.message));
  await mobilePage.goto("http://127.0.0.1:4173");
  await mobilePage.locator("#characterSlots [data-open-character]").first().waitFor();
  const mobileOpen = mobilePage.locator("#characterSlots [data-open-character]").first();
  const mobileBox = await mobileOpen.boundingBox();
  assert.ok(mobileBox && mobileBox.width > 0 && mobileBox.height > 0, "mobile character entry button must have a tappable area");
  await mobilePage.touchscreen.tap(mobileBox.x + mobileBox.width / 2, mobileBox.y + mobileBox.height / 2);
  await mobilePage.locator("#appWorkspace:not(.hidden)").waitFor();
  assert.equal(await mobilePage.locator("#charName").innerText(), "Эйрен Междузвёздный", "a touch tap on the initial character menu must enter the selected character");
  assert.deepEqual(mobileErrors, [], "mobile character selection must not produce JavaScript errors");
  await mobileContext.close();

  const existingPage = await browser.newPage();
  await existingPage.goto("http://127.0.0.1:4173");
  await existingPage.evaluate(() => localStorage.setItem("tavern-state", JSON.stringify({
    character:{name:"Сохранённый герой",class:"Следопыт",level:4,stats:{СИЛ:10,ЛОВ:16,ТЕЛ:12,ИНТ:10,МДР:14,ХАР:8}},
    items:[],equipment:{},effects:[]
  })));
  await existingPage.reload();
  await existingPage.locator(".character-slot").filter({ hasText: "Сохранённый герой" }).locator("[data-open-character]").click();
  assert.equal(await existingPage.locator("#charName").innerText(), "Сохранённый герой", "existing user saves must never be replaced by the starter");
  await existingPage.close();

  assert.deepEqual(unexpectedDialogs, [], "browser should not emit unexpected validation dialogs");
  assert.deepEqual(pageErrors, [], "browser should not emit uncaught JavaScript errors");
  console.log("Browser smoke tests passed: character creation, XP progression, per-character combat state, HP, initiative, automatic unarmed attacks, damage dice, hit dice, rests, equipment and both SRD editions.");
} finally {
  if (browser) await browser.close();
  await new Promise((resolve) => server.close(resolve));
}
