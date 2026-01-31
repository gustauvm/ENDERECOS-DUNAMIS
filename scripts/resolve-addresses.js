const fs = require("fs");
const path = require("path");

const DATA_PATH = path.join(__dirname, "..", "data", "units.json");
const CACHE_PATH = path.join(__dirname, "..", "data", "units_cache.json");

const apiKey = process.env.GOOGLE_PLACES_API_KEY;
if (!apiKey) {
  console.error("Defina GOOGLE_PLACES_API_KEY antes de rodar este script.");
  process.exit(1);
}

const context = process.env.PLACES_CONTEXT || "Brasil";

function readJson(filePath, fallback) {
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch (error) {
    return fallback;
  }
}

function writeJson(filePath, data) {
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2));
}

async function fetchJson(url) {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }
  return response.json();
}

async function searchPlace(query) {
  const url = new URL("https://maps.googleapis.com/maps/api/place/textsearch/json");
  url.searchParams.set("query", query);
  url.searchParams.set("key", apiKey);
  const data = await fetchJson(url.toString());
  if (!data.results || data.results.length === 0) {
    return null;
  }
  const result = data.results[0];
  return {
    nome: result.name,
    endereco: result.formatted_address,
    place_id: result.place_id,
    source: "places_text_search",
  };
}

async function geocodeAddress(query) {
  const url = new URL("https://maps.googleapis.com/maps/api/geocode/json");
  url.searchParams.set("address", query);
  url.searchParams.set("key", apiKey);
  const data = await fetchJson(url.toString());
  if (!data.results || data.results.length === 0) {
    return null;
  }
  const result = data.results[0];
  return {
    nome: null,
    endereco: result.formatted_address,
    place_id: result.place_id,
    source: "geocode",
  };
}

async function resolveAddress(unit) {
  const baseQuery = `${unit.nome}, ${context}`;
  const place = await searchPlace(baseQuery);
  if (place) {
    return place;
  }
  return geocodeAddress(baseQuery);
}

async function run() {
  const units = readJson(DATA_PATH, []);
  const cache = readJson(CACHE_PATH, {});
  let updated = 0;

  for (const unit of units) {
    if (unit.endereco) {
      continue;
    }
    if (cache[unit.nome]?.endereco) {
      continue;
    }

    console.log(`Buscando endereco para: ${unit.nome}`);
    try {
      const resolved = await resolveAddress(unit);
      if (resolved && resolved.endereco) {
        cache[unit.nome] = {
          nome: resolved.nome || unit.nome,
          endereco: resolved.endereco,
          place_id: resolved.place_id,
          source: resolved.source,
        };
        updated += 1;
        console.log(`  OK -> ${resolved.endereco}`);
      } else {
        console.log("  Nao encontrado");
      }
    } catch (error) {
      console.error(`  Falha: ${error.message}`);
    }
  }

  writeJson(CACHE_PATH, cache);
  console.log(`Finalizado. Novos enderecos adicionados: ${updated}`);
}

run();
