/* Каталог: клиентские фильтры (ПГ/ПО, отделка, цвет), сортировка,
   счётчик, bottom sheet. Внутри группы — ИЛИ, между группами — И.
   Отделка и цвет — связные фасеты: когда выбраны обе группы, карточка
   видима только при паре «выбранная отделка : выбранный цвет» из
   фактических вариантов модели (data-fc) — у моделей с двумя
   покрытиями цвет принадлежит конкретному покрытию. При выборе
   отделок список цветов сужается до встречающихся в их парах.
   При активном фильтре цвета карточка перекрашивается: картинка
   меняется на вариант первого выбранного пользователем цвета,
   который есть у модели (data-img-<slug цвета>), с коротким fade.
   При ровно одном выбранном «Типе полотна» карточки моделей с кадрами
   обоих типов показывают кадр этого glazing (данные data-img-pg/po,
   в комбинации с цветом — data-img-<цвет>--pg/po; багрепорт владелицы
   19.08.2026: Палитра 11-4 в списке глухих выглядела остеклённой).
   Саму перекраску (фото, цена, свотчи) делает общий компонент
   карточек cards.js (window.DSDCards) — он же обслуживает клики
   по свотчам; фильтр передаёт ему приоритет цветов, при смене
   набора цветов локальный выбор на карточках сбрасывается.
   Состояние фильтров и сортировки зеркалится в query-параметры URL
   (replaceState) — выборку можно пошарить и восстановить по ссылке.
   Без JS виден весь каталог (сортировка скрыта через .no-js). */
(function () {
  'use strict';
  var form = document.getElementById('filters-form');
  var grid = document.getElementById('catalog-grid');
  if (!form || !grid) { return; }

  var cards = Array.prototype.slice.call(grid.querySelectorAll('.card'));
  var countEl = document.getElementById('count-num');
  var emptyEl = document.getElementById('catalog-empty');
  var chipsEl = document.getElementById('active-chips');

  /* Порядок выбора цветов пользователем: первый выбранный — приоритет
     перекраски карточек. Снятые цвета выбывают, новые встают в конец. */
  var colorOrder = [];
  /* Общий компонент карточек (cards.js, подключён перед catalog.js) */
  var cardsApi = window.DSDCards;
  /* Последний переданный компоненту набор цветов: локальный выбор на
     карточке сбрасываем только при реальной смене цветового фильтра */
  var lastColorsKey = null;

  function checked(nameAttr) {
    return Array.prototype.slice.call(form.querySelectorAll('input[name="' + nameAttr + '"]:checked'));
  }

  function syncColorOrder() {
    var vals = checked('color').map(function (i) { return i.value; });
    colorOrder = colorOrder.filter(function (v) { return vals.indexOf(v) !== -1; });
    vals.forEach(function (v) {
      if (colorOrder.indexOf(v) === -1) { colorOrder.push(v); }
    });
  }

  /* ---- Связные фасеты отделка × цвет ---- */
  var colorInputs = Array.prototype.slice.call(form.querySelectorAll('input[name="color"]'));

  function cardPairs(card) {
    return (card.dataset.fc || '').split(' ').filter(function (p) {
      return p.indexOf(':') !== -1;
    });
  }

  /* При выбранных отделках скрываем цвета, не встречающиеся в их парах;
     выбор со скрытого цвета снимается. Без выбранных отделок — все цвета. */
  function updateColorOptions(facing) {
    var allowed = null;
    if (facing.length) {
      allowed = {};
      cards.forEach(function (card) {
        cardPairs(card).forEach(function (p) {
          var i = p.indexOf(':');
          if (facing.indexOf(p.slice(0, i)) !== -1) {
            allowed[p.slice(i + 1)] = true;
          }
        });
      });
    }
    colorInputs.forEach(function (input) {
      var hide = !!allowed && !allowed[input.value];
      var label = input.closest('label');
      (label || input).hidden = hide;
      if (hide && input.checked) { input.checked = false; }
    });
  }

  /* ---- Чипы покрытий над каталогом (идея владельцев 14.08.2026,
     по образцу mk-doors.ru): клик выбирает ровно одну отделку в фасете
     «Отделка» («Все» — сброс), дальше работает обычный apply() —
     сужение цветов, счётчик, чипы, URL. Синхронизация двусторонняя:
     чип подсвечен, только когда в фильтре выбрана ровно его отделка
     (несколько галочек в чекбоксах — активен только сам фильтр). ---- */
  var facingTabs = Array.prototype.slice.call(
    document.querySelectorAll('.facing-tab[data-facing]'));
  var quickFilters = Array.prototype.slice.call(
    document.querySelectorAll('[data-quick-filter]'));
  var facingInputs = Array.prototype.slice.call(
    form.querySelectorAll('input[name="facing"]'));

  function updateFacingTabs() {
    var vals = checked('facing').map(function (i) { return i.value; });
    facingTabs.forEach(function (tab) {
      var v = tab.dataset.facing || '';
      var on = v ? (vals.length === 1 && vals[0] === v) : vals.length === 0;
      tab.setAttribute('aria-pressed', String(on));
    });
    quickFilters.forEach(function (tab) {
      var on = checked(tab.dataset.quickFilter).some(function (input) {
        return input.value === tab.dataset.value;
      });
      tab.setAttribute('aria-pressed', String(on));
    });
  }

  quickFilters.forEach(function (tab) {
    tab.addEventListener('click', function () {
      var input = form.querySelector('input[name="' + tab.dataset.quickFilter +
        '"][value="' + tab.dataset.value + '"]');
      if (input) { input.checked = !input.checked; apply(); }
    });
  });

  facingTabs.forEach(function (tab) {
    tab.addEventListener('click', function () {
      var v = tab.dataset.facing || '';
      facingInputs.forEach(function (input) {
        input.checked = input.value === v;
      });
      apply();
    });
  });

  function facetMatch(card, facing, colors) {
    var f = (card.dataset.facing || '').split(' ');
    var c = (card.dataset.colors || '').split(' ');
    if (facing.length && colors.length) {
      /* Обе группы выбраны: нужна пара «выбранная отделка : выбранный
         цвет» из фактических вариантов модели, а не независимое
         пересечение (у Аляски шампань — только эмаль). */
      return cardPairs(card).some(function (p) {
        var i = p.indexOf(':');
        return facing.indexOf(p.slice(0, i)) !== -1 &&
               colors.indexOf(p.slice(i + 1)) !== -1;
      });
    }
    return (!facing.length || facing.some(function (v) { return f.indexOf(v) !== -1; })) &&
           (!colors.length || colors.some(function (v) { return c.indexOf(v) !== -1; }));
  }

  function apply() {
    var glazing = checked('glazing').map(function (i) { return i.value; });
    var facing = checked('facing').map(function (i) { return i.value; });
    /* Сужение списка цветов — до чтения выбранных цветов: снятый
       вместе со скрытием цвет не должен участвовать в фильтрации */
    updateColorOptions(facing);
    syncColorOrder();
    if (cardsApi) {
      /* Смена набора цветов фильтра — сброс локального выбора карточек
         к состоянию фильтра; прочие фильтры локальный выбор не трогают */
      var colorsKey = colorOrder.join(',');
      if (colorsKey !== lastColorsKey) {
        lastColorsKey = colorsKey;
        cardsApi.setFilterColors(colorOrder);
      }
      /* Тип полотна: при ровно одном выбранном карточки с кадрами обоих
         типов показывают кадр этого glazing (сброс/оба — приоритет
         у цвета/дефолта); перекраску делает paint ниже */
      if (cardsApi.setFilterGlazing) {
        cardsApi.setFilterGlazing(glazing.length === 1 ? glazing[0] : null);
      }
    }
    var colors = checked('color').map(function (i) { return i.value; });
    var stockOnly = checked('stock').length > 0;
    var shown = 0;

    cards.forEach(function (card) {
      var g = (card.dataset.glazing || '').split(' ');
      var match =
        (!stockOnly || card.dataset.stock === '1') &&
        (!glazing.length || glazing.some(function (v) { return g.indexOf(v) !== -1; })) &&
        facetMatch(card, facing, colors);
      card.hidden = !match;
      if (match) {
        shown += 1;
        if (cardsApi) { cardsApi.paint(card); }
      }
    });

    if (countEl) { countEl.textContent = String(shown); }
    if (emptyEl) { emptyEl.hidden = shown !== 0; }
    renderChips();
    updateFacingTabs();
    updateUrl();
  }

  /* ---- Состояние в URL: ?stock=…&glazing=…&facing=…&color=…&sort=… ---- */
  var FILTER_NAMES = ['stock', 'glazing', 'facing', 'color'];

  function updateUrl() {
    if (!window.URLSearchParams || !window.history || !history.replaceState) { return; }
    var params = new URLSearchParams(window.location.search);
    FILTER_NAMES.forEach(function (name) {
      /* Для цвета сохраняем порядок выбора пользователем, а не порядок в DOM */
      var vals = name === 'color' ? colorOrder.slice()
        : checked(name).map(function (i) { return i.value; });
      if (vals.length) { params.set(name, vals.join(',')); } else { params.delete(name); }
    });
    if (sortSel && sortSel.value !== 'default') {
      params.set('sort', sortSel.value);
    } else {
      params.delete('sort');
    }
    var qs = params.toString();
    history.replaceState(null, '',
      window.location.pathname + (qs ? '?' + qs : '') + window.location.hash);
  }

  function restoreFromUrl() {
    if (!window.URLSearchParams) { return; }
    var params = new URLSearchParams(window.location.search);
    FILTER_NAMES.forEach(function (name) {
      var raw = params.get(name);
      if (!raw) { return; }
      var vals = raw.split(',');
      Array.prototype.forEach.call(
        form.querySelectorAll('input[name="' + name + '"]'),
        function (input) { input.checked = vals.indexOf(input.value) !== -1; });
      if (name === 'color') {
        /* Восстанавливаем и порядок выбора цветов (важен для перекраски).
           Значения сверяем со списком реальных инпутов, а не подставляем
           в селектор: кривой ?color=… не роняет инициализацию */
        var known = Array.prototype.map.call(
          form.querySelectorAll('input[name="color"]'),
          function (input) { return input.value; });
        colorOrder = vals.filter(function (v) {
          return known.indexOf(v) !== -1;
        });
      }
    });
    var sort = params.get('sort');
    if (sortSel && sort) {
      for (var i = 0; i < sortSel.options.length; i += 1) {
        if (sortSel.options[i].value === sort) { sortSel.value = sort; break; }
      }
    }
  }

  function renderChips() {
    if (!chipsEl) { return; }
    chipsEl.textContent = '';
    var active = checked('stock').concat(checked('glazing'), checked('facing'), checked('color'));
    chipsEl.hidden = active.length === 0;
    active.forEach(function (input) {
      var label = input.closest('label');
      var text = label ? label.textContent.trim() : input.value;
      var chip = document.createElement('span');
      chip.className = 'chip';
      chip.appendChild(document.createTextNode(text));
      var x = document.createElement('button');
      x.type = 'button';
      x.textContent = '✕';
      x.setAttribute('aria-label', 'Убрать фильтр: ' + text);
      x.addEventListener('click', function () {
        input.checked = false;
        apply();
      });
      chip.appendChild(x);
      chipsEl.appendChild(chip);
    });
  }

  form.addEventListener('change', apply);
  form.addEventListener('reset', function () {
    window.setTimeout(apply, 0);
  });

  /* ---- Сортировка: по цене (вверх/вниз) и по названию ----
     «Цена по запросу» (нет data-price) всегда уходит в конец списка. */
  var sortSel = document.getElementById('sort');
  var origOrder = cards.slice();
  function sortCards() {
    var mode = sortSel.value;
    var arr = origOrder.slice();
    if (mode === 'price-asc' || mode === 'price-desc') {
      var dir = mode === 'price-asc' ? 1 : -1;
      arr.sort(function (a, b) {
        var pa = parseInt(a.dataset.price, 10);
        var pb = parseInt(b.dataset.price, 10);
        var na = isNaN(pa);
        var nb = isNaN(pb);
        if (na && nb) { return 0; }
        if (na) { return 1; }
        if (nb) { return -1; }
        return (pa - pb) * dir;
      });
    } else if (mode === 'name') {
      arr.sort(function (a, b) {
        return (a.dataset.name || '').localeCompare(b.dataset.name || '', 'ru');
      });
    }
    arr.forEach(function (card) { grid.appendChild(card); });
  }
  if (sortSel) {
    sortSel.addEventListener('change', function () {
      sortCards();
      updateUrl();
    });
  }

  /* ---- Bottom sheet на мобильном ---- */
  var panel = document.getElementById('filters');
  var openBtn = document.querySelector('.filters-open');
  var closeBtn = document.querySelector('.filters-close');
  var applyBtn = document.querySelector('.filters-apply');
  var backdrop = document.querySelector('.filters-backdrop');

  function setOpen(open) {
    if (!panel) { return; }
    panel.classList.toggle('is-open', open);
    if (openBtn) { openBtn.setAttribute('aria-expanded', String(open)); }
    if (backdrop) { backdrop.hidden = !open; }
    document.body.style.overflow = open ? 'hidden' : '';
    /* Фокус: при открытии — внутрь шторки, при закрытии — на кнопку-триггер */
    if (open) {
      if (closeBtn) { closeBtn.focus(); }
    } else if (openBtn) {
      openBtn.focus();
    }
  }
  if (openBtn) { openBtn.addEventListener('click', function () { setOpen(true); }); }
  if (closeBtn) { closeBtn.addEventListener('click', function () { setOpen(false); }); }
  if (applyBtn) { applyBtn.addEventListener('click', function () { setOpen(false); }); }
  if (backdrop) { backdrop.addEventListener('click', function () { setOpen(false); }); }
  document.addEventListener('keydown', function (e) {
    /* Только при открытой шторке — иначе сбросили бы чужой скролл-лок (бургер-меню) */
    if (e.key === 'Escape' && panel && panel.classList.contains('is-open')) { setOpen(false); }
  });

  /* Старт: восстановить состояние из URL, затем применить */
  restoreFromUrl();
  apply();
  if (sortSel && sortSel.value !== 'default') { sortCards(); }
})();
