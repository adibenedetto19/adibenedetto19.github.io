(function () {
  "use strict";

  var doc = document.documentElement;
  var root = doc.getAttribute("data-root") || "";
  var pageUrl = doc.getAttribute("data-url") || location.href.split("?")[0];
  var LANGS = ["en", "es"];
  var cache = {};
  var dict = null;
  var isStaticEs = location.pathname.indexOf("/es/") >= 0 || doc.lang === "es";
  var current = isStaticEs ? "es" : "en";

  function stored() {
    try { return localStorage.getItem("lang"); } catch (e) { return null; }
  }

  function store(l) {
    try { localStorage.setItem("lang", l); } catch (e) {}
  }

  function initial() {
    if (location.pathname.indexOf("/es/") >= 0) {
      store("es");
      return "es";
    }
    var q = new URLSearchParams(location.search).get("lang");
    if (LANGS.indexOf(q) >= 0) {
      store(q);
      return q;
    }
    var s = stored();
    return LANGS.indexOf(s) >= 0 ? s : "en";
  }

  function lookup(d, key) {
    if (!d || !key) return undefined;
    return key.split(".").reduce(function (o, p) {
      return o == null ? undefined : o[p];
    }, d);
  }

  function load(l) {
    if (cache[l]) return Promise.resolve(cache[l]);
    return fetch(root + "i18n/" + l + ".json")
      .then(function (r) {
        if (!r.ok) throw new Error("i18n " + r.status);
        return r.json();
      })
      .then(function (d) {
        cache[l] = d;
        return d;
      });
  }

  function apply(d, l) {
    document.querySelectorAll("[data-i18n]").forEach(function (el) {
      var v = lookup(d, el.getAttribute("data-i18n"));
      if (typeof v === "string") el.textContent = v;
    });
    document.querySelectorAll("[data-i18n-html]").forEach(function (el) {
      var v = lookup(d, el.getAttribute("data-i18n-html"));
      if (typeof v === "string") el.innerHTML = v;
    });
    document.querySelectorAll("[data-i18n-attr]").forEach(function (el) {
      el.getAttribute("data-i18n-attr").split(";").forEach(function (pair) {
        var i = pair.indexOf(":");
        if (i < 0) return;
        var attr = pair.slice(0, i).trim();
        var v = lookup(d, pair.slice(i + 1).trim());
        if (typeof v !== "string") return;
        el.setAttribute(attr, attr === "href" && !/^https?:|^mailto:|^#/.test(v) ? root + v : v);
      });
    });

    doc.lang = l;
    var canon = document.querySelector('link[rel="canonical"]');
    if (canon) canon.href = pageUrl + (l === "es" ? "?lang=es" : "");
    var og = document.querySelector('meta[property="og:locale"]');
    var ogAlt = document.querySelector('meta[property="og:locale:alternate"]');
    if (og) og.content = l === "es" ? "es_ES" : "en_US";
    if (ogAlt) ogAlt.content = l === "es" ? "en_US" : "es_ES";

    var btn = document.getElementById("lang-toggle");
    if (btn && d.meta) {
      btn.textContent = d.meta.toggle_short;
      btn.setAttribute("aria-label", d.meta.toggle_label);
      btn.setAttribute("lang", l === "en" ? "es" : "en");
    }

    dict = d;
    current = l;
    renderReadinessDemo();
    renderClassifierDemo();
  }

  function setLang(l, save) {
    if (save) store(l);
    return load(l)
      .then(function (d) { apply(d, l); })
      .catch(function () { doc.lang = "en"; })
      .then(function () { doc.classList.remove("i18n-pending"); });
  }

  /* ------------------------------------------------------------------------
     Case Study Competency Filtering & Contextual Navigation
     ------------------------------------------------------------------------ */
  function initFilters() {
    var filterButtons = document.querySelectorAll("[data-filter-btn]");
    var items = document.querySelectorAll("[data-case-item]");
    var indexRows = document.querySelectorAll("[data-case-index]");
    if (!filterButtons.length || !items.length) return;

    var statusEl = document.getElementById("filter-status");

    function applyFilter(area) {
      var visibleCount = 0;
      items.forEach(function (item) {
        var areas = (item.getAttribute("data-areas") || "").split(/\s+/);
        var show = area === "all" || areas.indexOf(area) >= 0;
        item.hidden = !show;
        if (show) visibleCount++;
      });
      indexRows.forEach(function (row) {
        var areas = (row.getAttribute("data-areas") || "").split(/\s+/);
        var show = area === "all" || areas.indexOf(area) >= 0;
        row.hidden = !show;
      });
      filterButtons.forEach(function (btn) {
        btn.setAttribute("aria-pressed", String(btn.getAttribute("data-filter-btn") === area));
      });
      if (statusEl) {
        var tpl = current === "es"
          ? "Mostrando {n} casos prácticos."
          : "Showing {n} case studies.";
        statusEl.textContent = tpl.replace("{n}", String(visibleCount));
      }
    }

    filterButtons.forEach(function (btn) {
      btn.addEventListener("click", function () {
        applyFilter(btn.getAttribute("data-filter-btn"));
      });
    });

    // Contextual jump buttons from Areas of Expertise
    document.querySelectorAll("[data-jump-filter]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var area = btn.getAttribute("data-jump-filter");
        applyFilter(area);
        var target = document.getElementById("selected-cases");
        if (target) target.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    });

    // If URL has ?area=... on case-studies.html
    var areaParam = new URLSearchParams(location.search).get("area");
    if (areaParam) {
      var match = document.querySelector('[data-filter-btn="' + areaParam + '"]');
      if (match) applyFilter(areaParam);
    }

    // If URL hash points to a hidden case study, reset filter to 'all'
    if (location.hash) {
      var targetEl = document.getElementById(location.hash.slice(1));
      if (targetEl && targetEl.hidden) applyFilter("all");
    }
  }

  /* ------------------------------------------------------------------------
     Copy Direct Link & Copy Email Utilities
     ------------------------------------------------------------------------ */
  function copyText(text, btn, doneTextEn, doneTextEs) {
    var orig = btn.getAttribute("data-orig-label") || btn.textContent;
    btn.setAttribute("data-orig-label", orig);
    var done = current === "es" ? doneTextEs : doneTextEn;

    function finish() {
      btn.textContent = done;
      setTimeout(function () {
        var key = btn.getAttribute("data-i18n");
        var restored = key && dict ? lookup(dict, key) : orig;
        btn.textContent = typeof restored === "string" ? restored : orig;
      }, 1800);
    }

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(finish).catch(finish);
    } else {
      var ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand("copy"); } catch (e) {}
      document.body.removeChild(ta);
      finish();
    }
  }

  function initCopyButtons() {
    document.querySelectorAll("[data-copy-case]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var id = btn.getAttribute("data-copy-case");
        var base = "https://adibenedetto19.github.io/case-studies.html";
        var langSuffix = current === "es" ? "?lang=es" : "";
        copyText(base + langSuffix + "#" + id, btn, "Link copied", "Enlace copiado");
      });
    });

    document.querySelectorAll("[data-copy-email]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        copyText("adibenedetto@live.com", btn, "Email copied", "Email copiado");
      });
    });
  }

  /* ------------------------------------------------------------------------
     Interactive Digital Innovation Demos (100% Fictitious Data)
     ------------------------------------------------------------------------ */
  var activeShift = "A";
  var activeSample = 0;
  var activeDemoLang = "en";

  var READINESS_DATA = {
    A: {
      name: { en: "Shift A — Morning (06:00–14:00)", es: "Turno A — Mañana (06:00–14:00)" },
      rows: [
        { process: "Inbound Receive", volume: "14,200 u", required: 18, trained: 20 },
        { process: "Sortation", volume: "21,500 u", required: 24, trained: 22 },
        { process: "Pack Single", volume: "16,800 u", required: 20, trained: 21 },
        { process: "Outbound Dock", volume: "19,000 u", required: 16, trained: 16 }
      ]
    },
    B: {
      name: { en: "Shift B — Afternoon (14:00–22:00)", es: "Turno B — Tarde (14:00–22:00)" },
      rows: [
        { process: "Inbound Receive", volume: "12,600 u", required: 16, trained: 16 },
        { process: "Sortation", volume: "24,000 u", required: 26, trained: 27 },
        { process: "Pack Single", volume: "18,400 u", required: 22, trained: 19 },
        { process: "Outbound Dock", volume: "20,500 u", required: 18, trained: 18 }
      ]
    },
    C: {
      name: { en: "Shift C — Night (22:00–06:00)", es: "Turno C — Noche (22:00–06:00)" },
      rows: [
        { process: "Inbound Receive", volume: "9,800 u", required: 12, trained: 13 },
        { process: "Sortation", volume: "18,200 u", required: 20, trained: 20 },
        { process: "Pack Single", volume: "14,100 u", required: 16, trained: 16 },
        { process: "Outbound Dock", volume: "17,600 u", required: 15, trained: 14 }
      ]
    }
  };

  function renderReadinessDemo() {
    var tbody = document.getElementById("demo-readiness-body");
    var msgEl = document.getElementById("demo-handoff-msg");
    if (!tbody || !msgEl) return;

    var shift = READINESS_DATA[activeShift];
    var isEs = current === "es";
    var gaps = [];
    var html = "";

    shift.rows.forEach(function (r) {
      var diff = r.trained - r.required;
      var statusClass = diff < 0 ? "status-warn" : "status-ok";
      var statusText;
      if (diff < 0) {
        statusText = (isEs ? "BRECHA: " : "GAP: ") + diff;
        gaps.push(r.process + " (" + diff + ")");
      } else if (diff > 0) {
        statusText = (isEs ? "CUBIERTO (+" : "COVERED (+") + diff + ")";
      } else {
        statusText = isEs ? "CUBIERTO (EXACTO)" : "COVERED (ON TARGET)";
      }

      html += "<tr>" +
        "<td><strong>" + r.process + "</strong></td>" +
        "<td>" + r.volume + "</td>" +
        "<td>" + r.required + "</td>" +
        "<td>" + r.trained + "</td>" +
        '<td><span class="status-tag ' + statusClass + '">' + statusText + "</span></td>" +
        "</tr>";
    });

    tbody.innerHTML = html;

    if (isEs) {
      msgEl.textContent =
        "[PLANIFICACIÓN L&D · " + shift.name.es + "]\n" +
        "Cobertura de formación cruzada revisada frente a volumen previsto.\n" +
        (gaps.length
          ? "Acción prioritaria: asignar formador a " + gaps.join(", ") + " al inicio de turno. Resto de procesos cubiertos al 100%."
          : "Todos los procesos cubiertos al 100% para el volumen previsto.");
    } else {
      msgEl.textContent =
        "[L&D HANDOFF · " + shift.name.en + "]\n" +
        "Cross-training readiness checked against projected volume.\n" +
        (gaps.length
          ? "Priority action: assign instructor support to " + gaps.join(", ") + " at shift start. All other processes at 100% coverage."
          : "All processes at 100% projected volume coverage.");
    }

    document.querySelectorAll("[data-shift-btn]").forEach(function (b) {
      b.setAttribute("aria-pressed", String(b.getAttribute("data-shift-btn") === activeShift));
    });
  }

  var CLASSIFIER_SAMPLES = [
    {
      note: {
        en: "Associate missed 3 barcode scans on high-priority cartons; reviewed standard verification step.",
        es: "El asociado omitió 3 escaneos de código en cajas prioritarias; se revisó el paso de verificación estándar.",
        it: "L'operatore ha saltato 3 scansioni su colli prioritari; rivista la procedura standard di verifica."
      },
      category: {
        en: "QUALITY COACHING",
        es: "COACHING DE CALIDAD",
        it: "COACHING DI QUALITÀ"
      },
      statusType: "status-warn",
      reason: {
        en: "Process defect (missed scan accuracy). Structured form prevents misfiling under productivity.",
        es: "Defecto de proceso (precisión de escaneo). El formulario estructurado evita registrarlo como productividad.",
        it: "Difetto di processo (precisione scansione). Il modulo strutturato evita l'errore di categoria."
      },
      nextStep: {
        en: "24h quality audit follow-up · Logged cleanly for site quality report",
        es: "Seguimiento de auditoría en 24h · Registrado correctamente para el informe de calidad",
        it: "Verifica qualità entro 24h · Registrato correttamente per il report di qualità"
      }
    },
    {
      note: {
        en: "Cross-trained associate on day 4 of new process at 84% of target rate; coached on workstation layout.",
        es: "Asociado en formación cruzada (día 4) al 84% del ritmo objetivo; coaching sobre disposición del puesto.",
        it: "Operatore in cross-training (giorno 4) all'84% del ritmo target; coaching su ergonomia postazione."
      },
      category: {
        en: "PERFORMANCE COACHING",
        es: "COACHING DE RENDIMIENTO",
        it: "COACHING DI PERFORMANCE"
      },
      statusType: "status-ok",
      reason: {
        en: "Ramp-up throughput & ergonomics (zero defects). Routed to performance cohort tracking.",
        es: "Ritmo en curva de aprendizaje y ergonomía (cero defectos). Asignado a seguimiento de rendimiento.",
        it: "Ritmo in curva di apprendimento ed ergonomia (zero difetti). Instradato al tracking performance."
      },
      nextStep: {
        en: "Day-7 rate check · Included in cross-training ramp-up benchmark",
        es: "Revisión de ritmo en día 7 · Incluido en la referencia de curva de aprendizaje",
        it: "Controllo ritmo giorno 7 · Incluso nel benchmark di apprendimento"
      }
    },
    {
      note: {
        en: "Incorrect shipping label applied to 2 international parcels; walked through label-check SOP together.",
        es: "Etiqueta de envío incorrecta en 2 paquetes internacionales; repaso conjunto del procedimiento de etiquetado.",
        it: "Etichetta di spedizione errata su 2 pacchi internazionali; ripasso congiunto della procedura SOP."
      },
      category: {
        en: "QUALITY COACHING",
        es: "COACHING DE CALIDAD",
        it: "COACHING DI QUALITÀ"
      },
      statusType: "status-warn",
      reason: {
        en: "Customer-impacting labeling error. Color + text indicator ensures accessibility for colorblind managers.",
        es: "Error de etiquetado con impacto en cliente. El indicador de color + texto garantiza accesibilidad para daltónicos.",
        it: "Errore di etichettatura con impatto cliente. Indicatore colore + testo accessibile anche per daltonici."
      },
      nextStep: {
        en: "Immediate SOP sign-off · Flagged for weekly quality calibration",
        es: "Confirmación inmediata de SOP · Marcado para la calibración semanal de calidad",
        it: "Conferma immediata SOP · Segnalato per calibrazione qualità settimanale"
      }
    }
  ];

  function renderClassifierDemo() {
    var samplesWrap = document.getElementById("demo-classifier-samples");
    var catEl = document.getElementById("demo-cls-cat");
    var reasonEl = document.getElementById("demo-cls-reason");
    var nextEl = document.getElementById("demo-cls-next");
    if (!samplesWrap || !catEl || !reasonEl || !nextEl) return;

    var lang = activeDemoLang;
    var btns = samplesWrap.querySelectorAll("[data-sample-idx]");
    btns.forEach(function (b, idx) {
      b.textContent = CLASSIFIER_SAMPLES[idx].note[lang];
      b.setAttribute("aria-pressed", String(idx === activeSample));
    });

    var item = CLASSIFIER_SAMPLES[activeSample];
    catEl.innerHTML = '<span class="status-tag ' + item.statusType + '">' + item.category[lang] + "</span>";
    reasonEl.textContent = item.reason[lang];
    nextEl.textContent = item.nextStep[lang];

    document.querySelectorAll("[data-demo-lang]").forEach(function (b) {
      b.setAttribute("aria-pressed", String(b.getAttribute("data-demo-lang") === lang));
    });
  }

  function initDemos() {
    var tabs = document.querySelectorAll("[data-demo-tab]");
    var panels = document.querySelectorAll("[data-demo-panel]");
    if (!tabs.length) return;

    tabs.forEach(function (tab) {
      tab.addEventListener("click", function () {
        var target = tab.getAttribute("data-demo-tab");
        tabs.forEach(function (t) {
          t.setAttribute("aria-selected", String(t === tab));
        });
        panels.forEach(function (p) {
          p.hidden = p.getAttribute("data-demo-panel") !== target;
        });
      });
    });

    document.querySelectorAll("[data-shift-btn]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        activeShift = btn.getAttribute("data-shift-btn");
        renderReadinessDemo();
      });
    });

    var copyHandoff = document.getElementById("demo-copy-handoff");
    if (copyHandoff) {
      copyHandoff.addEventListener("click", function () {
        var msg = document.getElementById("demo-handoff-msg");
        if (msg) copyText(msg.textContent, copyHandoff, "Copied", "Copiado");
      });
    }

    document.querySelectorAll("[data-sample-idx]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        activeSample = Number(btn.getAttribute("data-sample-idx")) || 0;
        renderClassifierDemo();
      });
    });

    document.querySelectorAll("[data-demo-lang]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        activeDemoLang = btn.getAttribute("data-demo-lang");
        renderClassifierDemo();
      });
    });

    renderReadinessDemo();
    renderClassifierDemo();
  }

  document.addEventListener("DOMContentLoaded", function () {
    initFilters();
    initCopyButtons();
    initDemos();

    var langBtn = document.getElementById("lang-toggle");
    if (langBtn) {
      langBtn.addEventListener("click", function () {
        var next = current === "en" ? "es" : "en";
        var p = location.pathname;
        if (next === "es" && (p === "/" || /\/index\.html$/.test(p)) && p.indexOf("/es/") === -1) {
          try { localStorage.setItem("lang", "es"); } catch (e) {}
          location.href = "es/index.html";
          return;
        }
        if (location.search.indexOf("lang=") >= 0) {
          history.replaceState(null, "", location.pathname + location.hash);
        }
        activeDemoLang = next;
        setLang(next, true);
      });
    }

    var langLinks = document.querySelectorAll('a.lang-toggle[href*="index.html"]');
    langLinks.forEach(function (link) {
      link.addEventListener("click", function () {
        var targetLang = link.getAttribute("lang");
        if (targetLang === "en" || targetLang === "es") store(targetLang);
      });
    });

    var isStaticEnRoot = location.pathname.indexOf("/es/") === -1 && document.querySelectorAll("[data-i18n]").length === 0;
    var l = initial();
    if (isStaticEnRoot) {
      store("en");
      current = "en";
      activeDemoLang = "en";
      renderReadinessDemo();
      renderClassifierDemo();
      doc.classList.remove("i18n-pending");
    } else if (location.pathname.indexOf("/es/") >= 0) {
      current = "es";
      activeDemoLang = "es";
      renderReadinessDemo();
      renderClassifierDemo();
      doc.classList.remove("i18n-pending");
    } else if (l !== "en") {
      activeDemoLang = l;
      setLang(l, false);
    } else {
      activeDemoLang = "en";
      load("en").then(function (d) { dict = d; }).catch(function () {});
      doc.classList.remove("i18n-pending");
    }
  });

  setTimeout(function () {
    doc.classList.remove("i18n-pending");
  }, 1500);
})();
