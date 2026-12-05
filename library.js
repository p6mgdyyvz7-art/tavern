(() => {
  const STANDARD_CATEGORIES = [
    {id:"uncategorized",name:"Без категории"},
    {id:"weapon",name:"Оружие"},
    {id:"armor",name:"Броня"},
    {id:"potion",name:"Зелья"},
    {id:"gear",name:"Снаряжение"},
    {id:"consumable",name:"Расходники"},
    {id:"treasure",name:"Сокровища"}
  ];
  const STANDARD_ITEMS = [
    {id:"short-sword",name:"Короткий меч",emoji:"⚔️",categoryId:"weapon",weight:1,ac:0,description:"Лёгкое клинковое оружие."},
    {id:"leather-armor",name:"Кожаный доспех",emoji:"🦺",categoryId:"armor",weight:5,ac:1,description:"Лёгкая броня."},
    {id:"healing-potion",name:"Зелье лечения",emoji:"🧪",categoryId:"potion",weight:.25,ac:0,description:"Алое зелье с целебным эффектом."},
    {id:"torch",name:"Факел",emoji:"🔥",categoryId:"gear",weight:.5,ac:0,description:"Источник света на ограниченное время."},
    {id:"hemp-rope",name:"Пеньковая верёвка, 15 м",emoji:"🪢",categoryId:"gear",weight:5,ac:0,description:"Прочная верёвка для походов и лазания."},
    {id:"rations",name:"Походный паёк",emoji:"🥖",categoryId:"consumable",weight:1,ac:0,description:"Запас еды на один день."}
  ];
  let idCounter = 0;
  const makeId = prefix => prefix + "-" + Date.now().toString(36) + "-" + (++idCounter).toString(36);
  const byId = id => STANDARD_CATEGORIES.find(x => x.id === id) || state.library.categories.find(x => x.id === id) || STANDARD_CATEGORIES[0];
  const normalizeLibrary = raw => {
    const source = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
    const usedCategoryIds = new Set(STANDARD_CATEGORIES.map(x => x.id));
    const categories = (Array.isArray(source.categories) ? source.categories : [])
      .filter(x => x && typeof x === "object" && !Array.isArray(x))
      .map(x => ({id:String(x.id || makeId("cat")),name:String(x.name || "").trim()}))
      .filter(x => x.name && !usedCategoryIds.has(x.id) && (usedCategoryIds.add(x.id), true));
    const categoryIds = new Set(STANDARD_CATEGORIES.concat(categories).map(x => x.id));
    const usedTemplateIds = new Set();
    const templates = (Array.isArray(source.templates) ? source.templates : [])
      .filter(x => x && typeof x === "object" && !Array.isArray(x))
      .map(x => {
        let id = String(x.id || makeId("item"));
        if (usedTemplateIds.has(id)) id = makeId("item");
        usedTemplateIds.add(id);
        const weight = Number(x.weight), ac = Number(x.ac);
        return {
          id,
          name:String(x.name || "Без названия"),
          emoji:String(x.emoji || "🎒"),
          categoryId:categoryIds.has(String(x.categoryId)) ? String(x.categoryId) : "uncategorized",
          weight:Number.isFinite(weight) ? Math.max(0,weight) : 0,
          ac:Number.isFinite(ac) ? ac : 0,
          description:String(x.description || ""),
          properties:Array.isArray(x.properties) ? x.properties : [],
          basedOnId:x.basedOnId == null ? null : String(x.basedOnId),
          createdAt:String(x.createdAt || new Date().toISOString()),
          updatedAt:String(x.updatedAt || x.createdAt || new Date().toISOString())
        };
      });
    return {categories,templates};
  };
  state.library = normalizeLibrary(state.library);

  const el = id => document.getElementById(id);
  const allCategories = () => STANDARD_CATEGORIES.concat(state.library.categories);
  const categoryOptions = selected => allCategories().map(c =>
    '<option value="' + esc(c.id) + '"' + (c.id === selected ? " selected" : "") + '>' + esc(c.name) + '</option>'
  ).join("");
  const allEntries = () =>
    STANDARD_ITEMS.map(x => ({...x,source:"standard"}))
      .concat(state.library.templates.map(x => ({...x,source:"personal"})));
  const switchTab = name => {
    const button = document.querySelector('.tab[data-tab="' + name + '"]');
    if (button) button.click();
  };
  const renderLibrary = () => {
    const list = el("libraryList");
    if (!list) return;
    const search = (el("librarySearch")?.value || "").trim().toLocaleLowerCase("ru");
    const scope = el("libraryScope")?.value || "all";
    const category = el("libraryCategory")?.value || "all";
    const categorySelect = el("libraryCategory");
    const previousCategory = categorySelect.value;
    categorySelect.innerHTML = '<option value="all">Все категории</option>' + categoryOptions("");
    if ([...categorySelect.options].some(o => o.value === previousCategory)) categorySelect.value = previousCategory;
    const filtered = allEntries().filter(item => {
      if (scope !== "all" && item.source !== scope) return false;
      if (category !== "all" && item.categoryId !== category) return false;
      const haystack = (item.name + " " + item.description).toLocaleLowerCase("ru");
      return !search || haystack.includes(search);
    });
    if (!filtered.length) {
      list.innerHTML = '<div class="library-empty">' +
        (search || category !== "all" || scope !== "all" ? "Ничего не найдено. Измени поиск или создай собственный предмет." : "Пока здесь пусто. Можно выбрать предмет из каталога или создать свой.") +
        '</div>';
      return;
    }
    list.innerHTML = filtered.map(item => {
      const cat = byId(item.categoryId);
      const sourceLabel = item.source === "standard" ? "Каталог Tavern" : "Моя библиотека";
      const actions = '<button class="primary" data-library-add="' + esc(item.id) + '" data-source="' + item.source + '">В сумку</button>' +
        (item.source === "personal"
          ? '<button data-library-edit="' + esc(item.id) + '">Изменить</button><button class="danger" data-library-delete="' + esc(item.id) + '">Удалить</button>'
          : '');
      return '<article class="library-item"><div class="library-item-head"><span class="library-item-icon">' + esc(item.emoji) +
        '</span><div style="min-width:0;flex:1"><b>' + esc(item.name) + '</b><div class="library-item-meta">' +
        esc(cat.name) + ' · ' + sourceLabel + ' · ' + Number(item.weight || 0) + ' кг' +
        (Number(item.ac) ? ' · бонус КД ' + (Number(item.ac) > 0 ? "+" : "") + Number(item.ac) : '') +
        '</div></div></div>' +
        (item.description ? '<div class="library-item-description">' + esc(item.description) + '</div>' : '') +
        '<div class="library-item-actions">' + actions + '</div></article>';
    }).join("");
  };

  const createTemplate = template => {
    state.library.templates.push({
      id:makeId("item"),
      name:template.name,
      emoji:template.emoji,
      categoryId:template.categoryId,
      weight:template.weight,
      ac:template.ac,
      description:template.description,
      properties:[],
      basedOnId:template.basedOnId || null,
      createdAt:new Date().toISOString(),
      updatedAt:new Date().toISOString()
    });
  };
  const openTemplateForm = existing => {
    const editing = !!existing;
    const item = existing || {name:"",emoji:"🎒",categoryId:"uncategorized",weight:0,ac:0,description:""};
    modal(editing ? "Изменить предмет библиотеки" : "Новый предмет библиотеки",
      '<div class="field"><label>Название</label><input id="libName" maxlength="100" value="' + esc(item.name) + '" placeholder="Например, амулет защиты"></div>' +
      '<div class="grid2"><div class="field"><label>Значок</label><input id="libEmoji" maxlength="12" value="' + esc(item.emoji) + '"></div>' +
      '<div class="field"><label>Категория</label><select id="libCategory">' + categoryOptions(item.categoryId) + '</select></div>' +
      '<div class="field"><label>Вес, кг</label><input id="libWeight" type="number" min="0" step="0.01" value="' + Number(item.weight || 0) + '"></div>' +
      '<div class="field"><label>Бонус к КД</label><input id="libAC" type="number" step="any" value="' + Number(item.ac || 0) + '"></div></div>' +
      '<div class="field"><label>Описание</label><textarea id="libDescription" maxlength="2000">' + esc(item.description) + '</textarea></div>' +
      '<div class="tiny">Это шаблон библиотеки. Уже добавленные персонажам экземпляры не изменятся.</div>' +
      '<div class="actions"><button class="primary" id="saveLibraryTemplate">Сохранить</button></div>');
    el("saveLibraryTemplate").onclick = () => {
      const name = el("libName").value.trim();
      const weight = Number(el("libWeight").value);
      const ac = Number(el("libAC").value);
      if (!name) return alert("Укажи название предмета.");
      if (!Number.isFinite(weight) || weight < 0) return alert("Вес должен быть неотрицательным числом.");
      if (!Number.isFinite(ac)) return alert("Бонус к КД должен быть числом.");
      const values = {
        name,
        emoji:el("libEmoji").value.trim() || "🎒",
        categoryId:el("libCategory").value,
        weight,
        ac,
        description:el("libDescription").value
      };
      if (editing) {
        Object.assign(existing, values, {updatedAt:new Date().toISOString()});
      } else {
        createTemplate(values);
      }
      closeModal();
      save();
    };
  };

  const addTemplateToBag = (template, source) => {
    const quantityText = prompt("Сколько предметов добавить?", "1");
    if (quantityText === null) return;
    const quantity = Number(quantityText);
    if (!Number.isSafeInteger(quantity) || quantity < 1) return alert("Укажи целое количество от 1 и выше.");
    const instance = {
      id:nextItemId(),
      templateId:source + ":" + template.id,
      name:template.name,
      emoji:template.emoji || "🎒",
      qty:quantity,
      weight:Number(template.weight) || 0,
      ac:Number(template.ac) || 0,
      description:template.description || "",
      properties:Array.isArray(template.properties) ? structuredClone(template.properties) : []
    };
    const wasChoosingCell = Number.isInteger(pendingBagSlot);
    const targetSlot = wasChoosingCell ? pendingBagSlot : freeBagSlot();
    if (!addToBag(instance, targetSlot)) {
      if (freeBagSlot() < 0 && !state.items.some(x => x.templateId === instance.templateId)) {
        return alert("Сумка полна. Освободи ячейку или увеличь вместимость.");
      }
      return alert("Не удалось добавить предмет в выбранную ячейку.");
    }
    if (wasChoosingCell) {
      pendingBagSlot = null;
      switchTab("bag");
    }
    save();
  };

  const openCategoryManager = () => {
    const rows = state.library.categories.length
      ? state.library.categories.map(c =>
        '<div class="row between" style="margin:7px 0"><span>' + esc(c.name) + '</span><div class="row">' +
        '<button class="small" data-rename-category="' + esc(c.id) + '">Переименовать</button>' +
        '<button class="small danger" data-delete-category="' + esc(c.id) + '">Удалить</button></div></div>'
      ).join("")
      : '<p class="tiny">Пользовательских категорий пока нет.</p>';
    modal("Категории библиотеки",
      '<div class="field"><label>Новая категория</label><input id="newLibraryCategory" maxlength="40" placeholder="Например, магические предметы"></div>' +
      '<button class="primary" id="addLibraryCategory">Добавить категорию</button><div style="margin-top:14px">' + rows + '</div>' +
      '<div class="tiny" style="margin-top:12px">Стандартные категории нельзя переименовать или удалить. При удалении своей категории её предметы перейдут в «Без категории».</div>');
    el("addLibraryCategory").onclick = () => {
      const name = el("newLibraryCategory").value.trim();
      if (!name) return alert("Введи название категории.");
      const duplicate = allCategories().some(c => c.name.toLocaleLowerCase("ru") === name.toLocaleLowerCase("ru"));
      if (duplicate) return alert("Категория с таким названием уже существует.");
      state.library.categories.push({id:makeId("cat"),name});
      save();
      openCategoryManager();
    };
    document.querySelectorAll("[data-rename-category]").forEach(button => {
      button.onclick = () => {
        const category = state.library.categories.find(c => c.id === button.dataset.renameCategory);
        if (!category) return;
        const name = prompt("Новое название категории", category.name);
        if (name === null) return;
        const cleaned = name.trim();
        if (!cleaned) return alert("Название категории не может быть пустым.");
        if (allCategories().some(c => c.id !== category.id && c.name.toLocaleLowerCase("ru") === cleaned.toLocaleLowerCase("ru"))) return alert("Категория с таким названием уже существует.");
        category.name = cleaned;
        save();
        openCategoryManager();
      };
    });
    document.querySelectorAll("[data-delete-category]").forEach(button => {
      button.onclick = () => {
        const id = button.dataset.deleteCategory;
        const category = state.library.categories.find(c => c.id === id);
        if (!category || !confirm('Удалить категорию «' + category.name + '»? Её предметы перейдут в «Без категории».')) return;
        state.library.templates.forEach(item => { if (item.categoryId === id) item.categoryId = "uncategorized"; });
        state.library.categories = state.library.categories.filter(c => c.id !== id);
        save();
        openCategoryManager();
      };
    });
  };

  const originalRender = render;
  render = function() {
    originalRender();
    renderLibrary();
  };

  el("addItem").onclick = () => {
    pendingBagSlot = Number.isInteger(pendingBagSlot) ? pendingBagSlot : null;
    el("libraryScope").value = "all";
    el("libraryCategory").value = "all";
    el("librarySearch").value = "";
    switchTab("library");
    renderLibrary();
  };
  el("createLibraryItem").onclick = () => openTemplateForm(null);
  el("manageLibraryCategories").onclick = openCategoryManager;
  el("librarySearch").addEventListener("input", renderLibrary);
  el("libraryScope").addEventListener("change", renderLibrary);
  el("libraryCategory").addEventListener("change", renderLibrary);
  el("libraryList").addEventListener("click", event => {
    const add = event.target.closest("[data-library-add]");
    if (add) {
      const source = add.dataset.source;
      const template = source === "standard"
        ? STANDARD_ITEMS.find(x => x.id === add.dataset.libraryAdd)
        : state.library.templates.find(x => x.id === add.dataset.libraryAdd);
      if (template) addTemplateToBag(template, source);
      return;
    }
    const edit = event.target.closest("[data-library-edit]");
    if (edit) {
      const template = state.library.templates.find(x => x.id === edit.dataset.libraryEdit);
      if (template) openTemplateForm(template);
      return;
    }
    const remove = event.target.closest("[data-library-delete]");
    if (remove) {
      const template = state.library.templates.find(x => x.id === remove.dataset.libraryDelete);
      if (!template || !confirm('Удалить шаблон «' + template.name + '» из личной библиотеки? Уже добавленные предметы персонажей сохранятся.')) return;
      state.library.templates = state.library.templates.filter(x => x.id !== template.id);
      save();
    }
  });

  render();
})();