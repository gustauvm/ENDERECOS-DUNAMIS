const GROUP_ORDER = ["SERVIÇOS", "SEGURANÇA/VIGILÂNCIA", "BOMBEIROS", "OUTROS"];

const grupoSelect = document.getElementById("grupoSelect");
const unidadeSelect = document.getElementById("unidadeSelect");
const cardsContainer = document.getElementById("cards");
const backTop = document.getElementById("backTop");

let units = [];
let renderedCards = [];

function normalizeText(value) {
  return value ? value.toLowerCase().trim() : "";
}

async function fetchJson(url, fallbackValue) {
  try {
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error("HTTP " + response.status);
    }
    return await response.json();
  } catch (error) {
    return fallbackValue;
  }
}

function buildDisplayUnits(rawUnits, cache) {
  return rawUnits.map((unit) => {
    const cached = cache[unit.nome];
    const addressBlocklist = new Set([
      "BASE",
      "BASE TECNICA",
      "RESERVA BASE",
      "DUNAMIS INSS/PROCESSOS/RESCISAO INDIRETA",
    ]);
    const blockAddress = addressBlocklist.has(unit.nome);
    const displayName = cached?.nome || unit.nome;
    const endereco = blockAddress ? null : cached?.endereco || unit.endereco || null;
    const grupos = unit.grupos || [];
    if (unit.nome.toUpperCase().startsWith("RB ")) {
      grupos.push("RB");
    }
    return {
      key: unit.nome,
      nome: displayName,
      endereco,
      grupos,
    };
  });
}

const DEDUPE_EXCEPTIONS = new Set([
  "DUNAMIS BASE RH",
  "DUNAMIS BASE OPERACIONAL",
]);

function baseNameForDedup(name) {
  const trimmed = name.trim();
  if (DEDUPE_EXCEPTIONS.has(trimmed)) {
    return trimmed;
  }
  let base = trimmed.replace(/^RB\s+/i, "").replace(/^DUNAMIS\s+/i, "");
  base = base.replace(/^HOSPITAL\s+/i, "");
  base = base.replace(/\s+/g, " ").trim();
  return base || trimmed;
}

function dedupeUnits(list) {
  const map = new Map();
  list.forEach((unit) => {
    const baseName = baseNameForDedup(unit.nome);
    const dedupeKey = normalizeText(baseName);
    const existing = map.get(dedupeKey);
    const isPrefixed = /^RB\s+|^DUNAMIS\s+/i.test(unit.nome);
    const displayName = isPrefixed ? baseName : unit.nome;
    if (!existing) {
      map.set(dedupeKey, {
        key: baseName,
        nome: displayName,
        endereco: unit.endereco,
        grupos: Array.from(new Set(unit.grupos)),
        _prefixed: isPrefixed,
      });
      return;
    }

    existing.grupos = Array.from(new Set([...existing.grupos, ...unit.grupos]));
    if (!existing.endereco && unit.endereco) {
      existing.endereco = unit.endereco;
    }
    if (existing._prefixed && !isPrefixed) {
      existing.nome = unit.nome;
      existing.key = baseName;
      existing._prefixed = false;
    }
  });
  return Array.from(map.values()).map(({ _prefixed, ...unit }) => unit);
}

function createBadge(text) {
  const badge = document.createElement("span");
  badge.className = "badge";
  badge.textContent = text;
  return badge;
}

function createActionButton(label, className, onClick, href) {
  if (href) {
    const link = document.createElement("a");
    link.className = `action-btn ${className || ""}`.trim();
    link.textContent = label;
    link.href = href;
    link.target = "_blank";
    link.rel = "noopener";
    return link;
  }
  const button = document.createElement("button");
  button.className = `action-btn ${className || ""}`.trim();
  button.textContent = label;
  button.type = "button";
  button.addEventListener("click", onClick);
  return button;
}

function createCard(unit) {
  const card = document.createElement("article");
  card.className = "card";
  card.dataset.nome = normalizeText(unit.nome);
  card.dataset.grupos = unit.grupos.map(normalizeText).join("|");

  const title = document.createElement("h2");
  title.textContent = unit.nome;

  const address = document.createElement("p");
  address.className = "address";
  const addressText = unit.endereco || "Endereço não informado.";
  address.textContent = addressText;

  const badgeRow = document.createElement("div");
  badgeRow.className = "group-badges";
  unit.grupos.forEach((group) => badgeRow.appendChild(createBadge(group)));

  card.appendChild(title);
  card.appendChild(address);
  card.appendChild(badgeRow);

  const destinationQuery = unit.endereco || unit.nome;
  const mapLink = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(destinationQuery)}`;
  const map = document.createElement("div");
  map.className = "map";
  const iframe = document.createElement("iframe");
  iframe.loading = "lazy";
  iframe.referrerPolicy = "no-referrer-when-downgrade";
  iframe.src = `https://www.google.com/maps?q=${encodeURIComponent(destinationQuery)}&output=embed`;
  map.appendChild(iframe);
  card.appendChild(map);

  const status = document.createElement("p");
  status.className = "notice";

  const actions = document.createElement("div");
  actions.className = "actions";

  actions.appendChild(createActionButton("Ver no Google Maps", "secondary", null, mapLink));

  const message = `Endereço da unidade ${unit.nome}: ${addressText}. Link: ${mapLink}`;
  const copyButton = createActionButton("Copiar endereço + mensagem", "", async () => {
    try {
      await navigator.clipboard.writeText(message);
      status.textContent = "Mensagem copiada para a área de transferência.";
    } catch (error) {
      const textArea = document.createElement("textarea");
      textArea.value = message;
      document.body.appendChild(textArea);
      textArea.select();
      document.execCommand("copy");
      textArea.remove();
      status.textContent = "Mensagem copiada.";
    }
  });
  actions.appendChild(copyButton);

  const whatsappLink = `https://wa.me/?text=${encodeURIComponent(message)}`;
  actions.appendChild(createActionButton("Compartilhar no WhatsApp", "neutral", null, whatsappLink));

  card.appendChild(actions);

  const routeBlock = document.createElement("div");
  routeBlock.className = "route";
  const input = document.createElement("input");
  input.type = "text";
  input.placeholder = "Origem (endereço ou cidade)";

  const routeButtons = document.createElement("div");
  routeButtons.className = "route-buttons";

  const useMyLocation = createActionButton("Traçar com minha localização", "secondary", () => {
    if (!navigator.geolocation) {
      status.textContent = "Geolocalização não suportada neste navegador.";
      return;
    }
    status.textContent = "Obtendo localização...";
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const origin = `${position.coords.latitude},${position.coords.longitude}`;
        const routeLink = `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(origin)}&destination=${encodeURIComponent(destinationQuery)}&travelmode=driving`;
        window.open(routeLink, "_blank", "noopener");
        status.textContent = "Rota aberta no Google Maps.";
      },
      () => {
        status.textContent = "Não foi possível acessar a localização.";
      },
      { timeout: 8000 }
    );
  });

  const routeManual = createActionButton("Traçar com origem", "secondary", () => {
    const origin = input.value.trim();
    if (!origin) {
      status.textContent = "Informe uma origem para traçar a rota.";
      return;
    }
    const routeLink = `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(origin)}&destination=${encodeURIComponent(destinationQuery)}&travelmode=driving`;
    window.open(routeLink, "_blank", "noopener");
  });

  routeButtons.appendChild(useMyLocation);
  routeButtons.appendChild(routeManual);

  routeBlock.appendChild(input);
  routeBlock.appendChild(routeButtons);

  card.appendChild(routeBlock);
  card.appendChild(status);
  return card;
}

function populateFilters() {
  const groupSet = new Set();
  units.forEach((unit) => unit.grupos.forEach((group) => groupSet.add(group)));

  const orderedGroups = [
    ...GROUP_ORDER.filter((group) => groupSet.has(group)),
    ...[...groupSet].filter((group) => !GROUP_ORDER.includes(group)).sort(),
  ];

  if (!orderedGroups.includes("BOMBEIROS")) {
    orderedGroups.splice(2, 0, "BOMBEIROS");
  }

  orderedGroups.forEach((group) => {
    const option = document.createElement("option");
    option.value = group;
    option.textContent = group;
    grupoSelect.appendChild(option);
  });

  units
    .slice()
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"))
    .forEach((unit) => {
      const option = document.createElement("option");
      option.value = unit.key;
      option.textContent = unit.nome;
      unidadeSelect.appendChild(option);
    });
}

function renderCards() {
  cardsContainer.innerHTML = "";
  renderedCards = units.map((unit) => {
    const card = createCard(unit);
    cardsContainer.appendChild(card);
    return { unit, card };
  });
}

function applyFilters() {
  const selectedGroup = grupoSelect.value;
  const selectedUnit = unidadeSelect.value;

  renderedCards.forEach(({ unit, card }) => {
    const matchesGroup = selectedGroup ? unit.grupos.includes(selectedGroup) : true;
    const matchesUnit = selectedUnit ? unit.key === selectedUnit : true;
    const shouldHighlight = matchesGroup && matchesUnit;
    card.classList.toggle("highlight", shouldHighlight);
    card.style.opacity = shouldHighlight || (!selectedGroup && !selectedUnit) ? "1" : matchesGroup || matchesUnit ? "0.85" : "0.5";
  });

  if (selectedUnit) {
    const target = renderedCards.find((item) => item.unit.key === selectedUnit);
    if (target) {
      target.card.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  } else if (selectedGroup) {
    const target = renderedCards.find((item) => item.unit.grupos.includes(selectedGroup));
    if (target) {
      target.card.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }
}

async function init() {
  const rawUnits = await fetchJson("./data/units.json", []);
  const cache = await fetchJson("./data/units_cache.json", {});
  const mergedUnits = dedupeUnits(buildDisplayUnits(rawUnits, cache));
  const hiddenUnits = new Set([
    "ALPHAVILLE FACITIES",
    "BASE",
    "BASE TECNICA",
    "INSS/PROCESSOS/RESCISAO INDIRETA",
    "DUNAMIS INSS/PROCESSOS/RESCISAO INDIRETA",
  ]);
  const priority = new Map([
    ["DUNAMIS BASE RH", 0],
    ["DUNAMIS BASE OPERACIONAL", 1],
  ]);

  units = mergedUnits
    .filter((unit) => !hiddenUnits.has(unit.nome) && !hiddenUnits.has(unit.key))
    .sort((a, b) => {
    const aPriority = priority.has(a.key) ? priority.get(a.key) : null;
    const bPriority = priority.has(b.key) ? priority.get(b.key) : null;
    if (aPriority !== null || bPriority !== null) {
      return (aPriority ?? 999) - (bPriority ?? 999);
    }
    return a.nome.localeCompare(b.nome, "pt-BR");
  });
  populateFilters();
  renderCards();
  applyFilters();
}

grupoSelect.addEventListener("change", applyFilters);
unidadeSelect.addEventListener("change", applyFilters);

window.addEventListener("scroll", () => {
  backTop.classList.toggle("show", window.scrollY > 400);
});

backTop.addEventListener("click", () => {
  window.scrollTo({ top: 0, behavior: "smooth" });
});

init();
