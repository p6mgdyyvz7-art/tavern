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
    if (dialog.type() === "confirm" && dialog.message().startsWith("Убрать Эйрена?")) await dialog.accept();
    else if (dialog.type() === "prompt") await dialog.accept("1");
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
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.waitForFunction(() => !!navigator.serviceWorker?.controller, null, { timeout: 10000 });

  await page.waitForFunction(() => JSON.parse(localStorage.getItem("tavern-state") || "{}").character?.starterCharacterId === "eiren-betweenstars");
  const starterState = await page.evaluate(() => JSON.parse(localStorage.getItem("tavern-state")));
  assert.equal(starterState.character.name, "Эйрен Междузвёздный", "a clean first launch should install Eiren");
  assert.equal(starterState.character.build.classChoice.name, "Бард");
  assert.equal(starterState.character.build.speciesChoice.name, "Полуэльф");
  assert.equal(starterState.character.build.subclassChoice.name, "Коллегия знаний");
  assert.equal(starterState.character.companion.name, "Клякса");
  assert.ok(starterState.items.some(item => item.name === "Камертон последней ноты"));
  assert.equal(await page.locator("#starterStoryPanel").isVisible(), true);
  await page.locator("#removeStarterCharacter").click();
  assert.equal(await page.locator("#charName").innerText(), "Безымянный искатель");
  assert.equal((await page.evaluate(() => JSON.parse(localStorage.getItem("tavern-state")))).starterCharacterDismissed, true);
  await page.reload();
  await page.waitForFunction(() => !!navigator.serviceWorker?.controller, null, { timeout: 10000 });
  assert.equal(await page.locator("#charName").innerText(), "Безымянный искатель", "dismissed Eiren must not return after reload");
  assert.equal(await page.locator("#starterStoryPanel").isVisible(), false);

  // Tavern's original background presets must be selectable and saved as functional background snapshots.
  await page.locator("#editChar").click();
  for (let step = 0; step < 3; step++) await page.locator("#builderNext").click();
  const backgroundPreset = page.locator("#bdBackgroundPreset");
  assert.equal(await backgroundPreset.locator("option").count(), 19, "the builder should offer at least 15 original Tavern backgrounds");
  await backgroundPreset.selectOption("tavern-bg-02");
  assert.equal(await page.locator("#bdBackground").inputValue(), "Охотник на чудовищ");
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


  await page.getByRole("button", { name: "Библиотека" }).click();

  // Create a weapon through the actual editor.
  await page.locator("#createLibraryItem").click();
  await page.locator("#libName").fill("Тестовый длинный меч");
  await page.locator("#libKind").selectOption("weapon");
  await page.locator("#libRuleset").selectOption("dnd5e-2014");
  await page.locator("#libDamageDice").fill("1d8");
  await page.locator("#libVersatileDice").fill("1d10");
  await page.locator("#libDamageType").selectOption("slashing");
  await page.locator("#libWeaponProperties").fill("versatile");
  await page.locator("#saveLibraryTemplate").click();

  const weaponCard = page.locator(".library-item").filter({ hasText: "Тестовый длинный меч" });
  await page.locator("#librarySearch").fill("versatile");
  assert.equal(await weaponCard.count(), 1, "search should find a weapon by structured property ID");
  await page.locator("#librarySearch").fill("");
  await weaponCard.getByRole("button", { name: "В сумку" }).click();

  // Create medium armor and verify the editor's Dexterity cap default.
  await page.locator("#createLibraryItem").click();
  await page.locator("#libName").fill("Тестовый кольчужный доспех");
  await page.locator("#libKind").selectOption("armor");
  await page.locator("#libRuleset").selectOption("dnd5e-2014");
  await page.locator("#libArmorType").selectOption("medium");
  await page.locator("#libArmorAC").fill("14");
  assert.equal(await page.locator("#libDexMax").inputValue(), "2");
  await page.locator("#saveLibraryTemplate").click();
  assert.deepEqual(unexpectedDialogs, [], "armor template save should not raise a validation dialog");
  const savedArmorTemplate = await page.evaluate(() => JSON.parse(localStorage.getItem("tavern-state")).library.templates.find(item => item.name === "Тестовый кольчужный доспех"));
  assert.ok(savedArmorTemplate, "medium armor template should be persisted before it is added to the bag");
  await page.locator("#librarySearch").fill("Тестовый кольчужный доспех");
  const armorCard = page.locator(".library-item").filter({ hasText: "Тестовый кольчужный доспех" });
  await armorCard.getByRole("button", { name: "В сумку" }).click();
  await page.locator("#librarySearch").fill("");

  // Verify snapshots, not just the visible catalogue cards.
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem("tavern-state")));
  const weapon = stored.items.find((item) => item.name === "Тестовый длинный меч");
  const armor = stored.items.find((item) => item.name === "Тестовый кольчужный доспех");
  assert.ok(weapon, "weapon instance should be saved in the inventory");
  assert.equal(weapon.kind, "weapon");
  assert.equal(weapon.weapon.damage.dice, "1d8");
  assert.equal(weapon.weapon.versatileDamage.dice, "1d10");
  assert.deepEqual(weapon.weapon.properties.map((property) => property.id), ["versatile"]);
  assert.ok(armor, "armor instance should be saved in the inventory");
  assert.equal(armor.kind, "armor");
  assert.equal(armor.armor.armorType, "medium");
  assert.equal(armor.armor.baseAC, 14);
  assert.equal(armor.armor.dexterity.maxBonus, 2);

  // Editing a library template must not mutate the already-issued inventory snapshot.
  await weaponCard.getByRole("button", { name: "Изменить" }).click();
  await page.locator("#libDamageDice").fill("1d12");
  await page.locator("#saveLibraryTemplate").click();
  const afterTemplateEdit = await page.evaluate(() => JSON.parse(localStorage.getItem("tavern-state")));
  assert.equal(afterTemplateEdit.library.templates.find(item => item.name === "Тестовый длинный меч").weapon.damage.dice, "1d12");
  assert.equal(afterTemplateEdit.items.find(item => item.name === "Тестовый длинный меч").weapon.damage.dice, "1d8");

  // Dexterity 16 gives +3, capped to +2 by medium armor: AC 14 + 2 = 16.
  await page.getByRole("button", { name: "Персонаж", exact: true }).click();
  await page.locator("#editChar").click();
  for (let step = 0; step < 4; step++) await page.locator("#builderNext").click();
  await page.locator("#bdStat_ЛОВ").fill("16");
  await page.locator("#builderNext").click();
  await page.locator("#builderNext").click();
  assert.equal(await page.locator("#ac").innerText(), "10");

  await page.getByRole("button", { name: "Инвентарь" }).click();
  const armorSlot = page.locator(".slot.filled").filter({ hasText: "Тестовый кольчужный доспех" });
  await armorSlot.click();
  await armorSlot.click();
  await page.locator("#equipItem").click();
  await page.locator('[data-pick="Броня"]').click();

  await page.getByRole("button", { name: "Персонаж", exact: true }).click();
  assert.equal(await page.locator("#ac").innerText(), "16");
  await page.getByRole("button", { name: "Экипировка" }).click();
  assert.equal(await page.locator("#gearAC").innerText(), "16");

  // A shield adds its bonus on top of worn armor without replacing the armor base AC.
  await page.getByRole("button", { name: "Библиотека" }).click();
  await page.locator("#createLibraryItem").click();
  await page.locator("#libName").fill("Тестовый щит");
  await page.locator("#libKind").selectOption("armor");
  await page.locator("#libRuleset").selectOption("dnd5e-2014");
  await page.locator("#libArmorType").selectOption("shield");
  await page.locator("#libArmorAC").fill("2");
  await page.locator("#saveLibraryTemplate").click();

  const shieldCard = page.locator(".library-item").filter({ hasText: "Тестовый щит" });
  await shieldCard.getByRole("button", { name: "В сумку" }).click();
  const afterShield = await page.evaluate(() => JSON.parse(localStorage.getItem("tavern-state")));
  const shield = afterShield.items.find((item) => item.name === "Тестовый щит");
  assert.ok(shield, "shield instance should be saved in the inventory");
  assert.equal(shield.armor.armorType, "shield");
  assert.equal(shield.armor.baseAC, null);
  assert.equal(shield.armor.shieldBonus, 2);
  assert.equal(shield.armor.dexterity.applies, false);

  await page.getByRole("button", { name: "Инвентарь" }).click();
  const shieldSlot = page.locator(".slot.filled").filter({ hasText: "Тестовый щит" });
  await shieldSlot.click();
  await shieldSlot.click();
  await page.locator("#equipItem").click();
  await page.locator('[data-pick="Левая"]').click();

  await page.getByRole("button", { name: "Персонаж", exact: true }).click();
  assert.equal(await page.locator("#ac").innerText(), "18");

  // Standard templates can be copied into the personal library without changing the source entry.
  await page.getByRole("button", { name: "Библиотека" }).click();
  await page.locator("#librarySearch").fill("Короткий меч");
  const standardSword = page.locator(".library-item").filter({ hasText: "Короткий меч" }).first();
  await standardSword.getByRole("button", { name: "Скопировать" }).click();
  const copied = await page.evaluate(() => JSON.parse(localStorage.getItem("tavern-state")));
  const personalSword = copied.library.templates.find(item => item.basedOnId === "standard:short-sword");
  assert.ok(personalSword, "copied standard template should appear in personal library");
  assert.equal(personalSword.kind, "weapon");
  assert.equal(personalSword.weapon.damage.dice, "1d6");
  assert.deepEqual(personalSword.weapon.properties.map(property => property.id), ["finesse", "light"]);
  await page.reload();
  await page.getByRole("button", { name: "Библиотека" }).click();
  const persisted = await page.evaluate(() => JSON.parse(localStorage.getItem("tavern-state")));
  const persistedSword = persisted.library.templates.find(item => item.basedOnId === "standard:short-sword");
  assert.ok(persistedSword, "personal library should persist after page reload");
  await page.locator('[data-library-details="' + persistedSword.id + '"]').click();
  await page.locator("#modalRoot .modal h2").waitFor();
  const detailsText = await page.locator("#modalRoot .modal").innerText();
  assert.match(detailsText, /Оружие/, "details modal should show structured weapon information");
  await page.locator("#closeModal").click();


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
  const abolethDetails = await page.locator("#knowledgeResults").innerText();
  assert.match(abolethDetails, /135/, "2014 monster card should show parsed hit points");
  assert.match(abolethDetails, /Класс брони/, "2014 monster card should show parsed armor class");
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

  // Five independent character slots, character switching, level-up and manual scores.
  await page.locator('[data-tab="characters"]').click();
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
  assert.ok(compactLayout.height <= 32, "skill tiles should be compact, at most 32px high: " + JSON.stringify(compactLayout));
  assert.ok(parseFloat(compactLayout.panelPadding) <= 10, "character sheet panels should use compact padding");
  let savedCharacters = await page.evaluate(() => JSON.parse(localStorage.getItem("tavern-state")));
  assert.equal(savedCharacters.characters.length, 2, "creating a second character should not overwrite the first");
  assert.ok(savedCharacters.characters.some(entry => entry.character.name === "Тестовый странник"));
  assert.ok(savedCharacters.characters.some(entry => entry.character.name === "Второй странник"));

  await page.locator("#levelUpChar").click();
  await page.locator("#saveAbilityChanges").click();
  assert.equal((await page.evaluate(() => JSON.parse(localStorage.getItem("tavern-state")).character.level)), 2, "level-up should increment the active character by one");
  await page.locator("#editAbilityScores").click();
  await page.locator("#ability_СИЛ").fill("17");
  await page.locator("#saveAbilityChanges").click();
  assert.equal((await page.evaluate(() => JSON.parse(localStorage.getItem("tavern-state")).character.stats.СИЛ)), 17, "manual ability changes should persist");

  await page.locator("#editSkills").click();
  await page.locator("#skill_Акробатика").fill("7");
  await page.locator("#saveSkillChanges").click();
  assert.equal((await page.evaluate(() => JSON.parse(localStorage.getItem("tavern-state")).character.manualSkills["Акробатика"])), 7, "manual skill bonuses should persist independently");

  await page.locator('[data-tab="characters"]').click();
  await page.locator(".character-slot").filter({ hasText: "Тестовый странник" }).locator("[data-open-character]").click();
  assert.equal(await page.locator("#charName").innerText(), "Тестовый странник", "switching characters should restore the selected character");
  assert.equal((await page.evaluate(() => JSON.parse(localStorage.getItem("tavern-state")).character.level)), 1, "level changes must stay with their own character");

  const existingPage = await browser.newPage();
  await existingPage.goto("http://127.0.0.1:4173");
  await existingPage.evaluate(() => localStorage.setItem("tavern-state", JSON.stringify({
    character:{name:"Сохранённый герой",class:"Следопыт",level:4,stats:{СИЛ:10,ЛОВ:16,ТЕЛ:12,ИНТ:10,МДР:14,ХАР:8}},
    items:[],equipment:{},effects:[]
  })));
  await existingPage.reload();
  assert.equal(await existingPage.locator("#charName").innerText(), "Сохранённый герой", "existing user saves must never be replaced by the starter");
  await existingPage.close();

  assert.deepEqual(unexpectedDialogs, [], "browser should not emit unexpected validation dialogs");
  assert.deepEqual(pageErrors, [], "browser should not emit uncaught JavaScript errors");
  console.log("Browser smoke tests passed: structured weapon and armor creation, inventory snapshots, AC/equipment calculations, standard-template copying, both SRD editions and typed catalogs, plus full character creation with reference access on all six steps.");
} finally {
  if (browser) await browser.close();
  await new Promise((resolve) => server.close(resolve));
}
