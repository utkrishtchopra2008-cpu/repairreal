// Repair-shop discovery.
//   action "search": OpenStreetMap (Nominatim geocoding + Overpass) for nearby
//                    businesses with real coordinates, plus TinyFish web search
//                    for businesses that publicly list the appliance or brand.
//   action "enrich": TinyFish agent reads one business website the user picked
//                    and extracts what that site explicitly lists.
// Nothing is invented: every field comes from a named source with its URL,
// and every result is labelled as an unverified listing.
import { corsHeaders, fail, json, requireUser, serviceClient, sha256, str } from "../_shared/http.ts";
import type { ShopResult, ShopSearchResponse, ShopEnrichResponse, ShopTier } from "../_shared/shop-types.ts";

const TINYFISH_KEY = Deno.env.get("TINYFISH_API_KEY") ?? "";
const UA = "RepairPassport/1.0 (repair-shop discovery)";
const SEARCH_TTL_MS = 24 * 3600 * 1000;
const ENRICH_TTL_MS = 7 * 24 * 3600 * 1000;
const OVERPASS_URLS = (Deno.env.get("OVERPASS_URLS") ??
  "https://overpass-api.de/api/interpreter,https://maps.mail.ru/osm/tools/overpass/api/interpreter")
  .split(",").map((s) => s.trim()).filter(Boolean);

const CATEGORY_WORDS: Record<string, string[]> = {
  washing_machine: ["washing machine", "washer", "laundry appliance"],
  dishwasher: ["dishwasher"],
  refrigerator: ["fridge", "refrigerator", "freezer"],
  dryer: ["tumble dryer", "dryer"],
  oven: ["oven", "cooker"],
  microwave: ["microwave"],
  television: ["television", " tv "],
  laptop: ["laptop", "computer"],
  smartphone: ["phone", "smartphone"],
  other: [],
};
const CATEGORY_LABEL: Record<string, string> = {
  washing_machine: "washing machine", dishwasher: "dishwasher", refrigerator: "fridge freezer",
  dryer: "tumble dryer", oven: "oven", microwave: "microwave", television: "TV",
  laptop: "laptop", smartphone: "phone", other: "appliance",
};

// ------------------------------------------------------------------ cache
async function cacheGet(key: string, ttl: number) {
  try {
    const { data } = await serviceClient().from("search_cache").select("payload, created_at").eq("cache_key", key).maybeSingle();
    if (data && Date.now() - new Date(data.created_at).getTime() < ttl) return data.payload;
  } catch (e) { console.warn("cache read failed", e); }
  return null;
}
async function cachePut(key: string, payload: unknown) {
  try {
    await serviceClient().from("search_cache").upsert({ cache_key: key, payload, created_at: new Date().toISOString() });
  } catch (e) { console.warn("cache write failed", e); }
}

// ---------------------------------------------------------------- helpers
function haversineKm(a: [number, number], b: [number, number]) {
  const R = 6371, toR = (d: number) => (d * Math.PI) / 180;
  const dLat = toR(b[0] - a[0]), dLon = toR(b[1] - a[1]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toR(a[0])) * Math.cos(toR(b[0])) * Math.sin(dLon / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(h)) * 10) / 10;
}

function tierFor(text: string, category: string, brand: string): { tier: ShopTier; categories: string[]; brands: string[] } {
  const t = ` ${text.toLowerCase()} `;
  const cats = (CATEGORY_WORDS[category] ?? []).filter((w) => t.includes(w));
  const generic = /appliance repair|appliance service|domestic appliance|white goods/.test(t);
  const brands = brand && t.includes(brand.toLowerCase()) ? [brand] : [];
  const categories = [...new Set([...cats.map((c) => c.trim()), ...(generic ? ["appliance repair"] : [])])];
  const tier: ShopTier = brands.length && (cats.length || generic) ? "lists_brand" : (cats.length || generic) ? "lists_category" : "nearby_listing";
  return { tier, categories, brands };
}

async function fetchJson(url: string, init: RequestInit = {}, timeoutMs = 20000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...init, signal: ctrl.signal });
    const body = await res.json().catch(() => null);
    return { status: res.status, body };
  } finally { clearTimeout(timer); }
}

// ------------------------------------------------------------- providers
async function geocode(locality: string) {
  const u = new URL("https://nominatim.openstreetmap.org/search");
  u.searchParams.set("q", locality);
  u.searchParams.set("format", "jsonv2");
  u.searchParams.set("limit", "1");
  const { status, body } = await fetchJson(u.toString(), { headers: { "User-Agent": UA, "Accept-Language": "en" } }, 10000);
  if (status !== 200 || !Array.isArray(body) || !body.length) return null;
  return { lat: Number(body[0].lat), lon: Number(body[0].lon), label: String(body[0].display_name ?? locality) };
}

async function overpass(lat: number, lon: number, radiusM: number, category: string, brand: string, now: string): Promise<ShopResult[]> {
  // A bounding box is far cheaper for Overpass than "around"; results are
  // then filtered by true distance below.
  const dLat = radiusM / 111320;
  const dLon = radiusM / (111320 * Math.max(Math.cos((lat * Math.PI) / 180), 0.01));
  const bbox = `(${(lat - dLat).toFixed(5)},${(lon - dLon).toFixed(5)},${(lat + dLat).toFixed(5)},${(lon + dLon).toFixed(5)})`;
  const q = `[out:json][timeout:25];(
    nwr["craft"~"^(electronics_repair|appliance_repair)$"]${bbox};
    nwr["shop"~"^(appliance|repair)$"]${bbox};
    nwr["service:appliance:repair"="yes"]${bbox};
  );out center tags 80;`;
  // Public Overpass servers are often at capacity, so try each mirror in turn.
  let body: any = null;
  const errors: string[] = [];
  // A busy primary server usually frees up within seconds, so it gets a second try last.
  const attempts = [...OVERPASS_URLS, OVERPASS_URLS[0]];
  for (const [i, endpoint] of attempts.entries()) {
    if (i === attempts.length - 1) await new Promise((r) => setTimeout(r, 2500));
    try {
      const r = await fetchJson(endpoint, {
        method: "POST",
        headers: { "User-Agent": UA, "Content-Type": "application/x-www-form-urlencoded" },
        body: "data=" + encodeURIComponent(q),
      }, 40000);
      if (r.status === 200 && Array.isArray(r.body?.elements)) { body = r.body; break; }
      errors.push(`${new URL(endpoint).host} HTTP ${r.status}`);
    } catch (e) {
      errors.push(`${new URL(endpoint).host} ${(e as Error).name === "AbortError" ? "timeout" : (e as Error).message}`);
    }
  }
  if (!body) throw new Error(`OpenStreetMap servers unavailable (${errors.join("; ")})`);
  const out: ShopResult[] = [];
  for (const el of body.elements as Record<string, any>[]) {
    const tags = el.tags ?? {};
    if (!tags.name) continue; // unnamed objects are not useful listings
    const eLat = el.lat ?? el.center?.lat, eLon = el.lon ?? el.center?.lon;
    if (typeof eLat !== "number" || typeof eLon !== "number") continue;
    const addr = [tags["addr:housenumber"], tags["addr:street"], tags["addr:city"], tags["addr:postcode"]].filter(Boolean).join(", ") || null;
    const text = Object.entries(tags).map(([k, v]) => `${k} ${v}`).join(" ").replace(/_/g, " ");
    const t = tierFor(text, category, brand);
    out.push({
      id: `osm-${el.type}-${el.id}`,
      name: String(tags.name),
      address: addr,
      lat: eLat, lon: eLon,
      distanceKm: haversineKm([lat, lon], [eLat, eLon]),
      phone: tags.phone ?? tags["contact:phone"] ?? null,
      website: tags.website ?? tags["contact:website"] ?? null,
      email: tags.email ?? tags["contact:email"] ?? null,
      categories: t.categories,
      brandsListed: t.brands,
      tier: t.tier,
      snippet: [tags.shop && `shop=${tags.shop}`, tags.craft && `craft=${tags.craft}`, tags.repair && `repair=${tags.repair}`].filter(Boolean).join(" · ") || null,
      source: { provider: "openstreetmap", url: `https://www.openstreetmap.org/${el.type}/${el.id}`, retrievedAt: now },
      verification: "unverified_listing",
    });
  }
  return out.filter((r) => (r.distanceKm ?? 0) <= radiusM / 1000)
    .sort((a, b) => (a.distanceKm ?? 0) - (b.distanceKm ?? 0)).slice(0, 40);
}

async function tinyfishSearch(query: string, category: string, brand: string, now: string): Promise<ShopResult[]> {
  const u = new URL("https://api.search.tinyfish.ai");
  u.searchParams.set("query", query);
  u.searchParams.set("language", "en");
  const { status, body } = await fetchJson(u.toString(), { headers: { "X-API-Key": TINYFISH_KEY } }, 20000);
  if (status !== 200 || !Array.isArray(body?.results)) {
    throw new Error(body?.error?.code ? `TinyFish ${body.error.code}` : `TinyFish HTTP ${status}`);
  }
  return (body.results as Record<string, any>[]).slice(0, 15).map((r, i) => {
    const text = `${r.title ?? ""} ${r.snippet ?? ""}`;
    const t = tierFor(text, category, brand);
    let host = "";
    try { host = new URL(r.url).hostname.replace(/^www\./, ""); } catch { /* ignore */ }
    return {
      id: `tf-${i}-${host}`,
      name: String(r.title ?? r.site_name ?? host).slice(0, 160),
      address: null, lat: null, lon: null, distanceKm: null,
      phone: null, website: typeof r.url === "string" ? r.url : null, email: null,
      categories: t.categories, brandsListed: t.brands, tier: t.tier,
      snippet: typeof r.snippet === "string" ? r.snippet.slice(0, 400) : null,
      source: { provider: "tinyfish_search", url: typeof r.url === "string" ? r.url : null, retrievedAt: now },
      verification: "unverified_listing",
    } satisfies ShopResult;
  });
}

const ENRICH_SCHEMA = {
  type: "object",
  properties: {
    business_name: { type: ["string", "null"] },
    address: { type: ["string", "null"] },
    phone: { type: ["string", "null"] },
    appliance_categories_listed: { type: "array", items: { type: "string" } },
    brands_listed: { type: "array", items: { type: "string" } },
    services_summary: { type: ["string", "null"] },
  },
  required: ["business_name", "address", "phone", "appliance_categories_listed", "brands_listed", "services_summary"],
};

async function tinyfishEnrich(url: string) {
  const goal = "Read this repair business website. Extract ONLY information the site states explicitly: the business name, " +
    "street address, phone number, the appliance categories it says it repairs, and the appliance brands it explicitly names " +
    "as serviced. Use null or an empty list when the site does not state something. Do not guess, do not fill forms, " +
    "do not contact the business.";
  const { status, body } = await fetchJson("https://agent.tinyfish.ai/v1/automation/run", {
    method: "POST",
    headers: { "X-API-Key": TINYFISH_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ url, goal, browser_profile: "lite", output_schema: ENRICH_SCHEMA }),
  }, 90000);
  if (status !== 200 || body?.status !== "COMPLETED" || !body?.result) {
    throw new Error(body?.error?.message ?? body?.error?.code ?? `TinyFish agent HTTP ${status}`);
  }
  const r = body.result as Record<string, unknown>;
  const s = (v: unknown, n = 200) => (typeof v === "string" && v.trim() ? v.trim().slice(0, n) : null);
  const l = (v: unknown) => (Array.isArray(v) ? v.filter((x) => typeof x === "string").map((x) => (x as string).slice(0, 60)).slice(0, 20) : []);
  return {
    businessName: s(r.business_name), address: s(r.address), phone: s(r.phone, 40),
    applianceCategoriesListed: l(r.appliance_categories_listed), brandsListed: l(r.brands_listed),
    servicesSummary: s(r.services_summary, 600),
  };
}

// ---------------------------------------------------------------- handler
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders(req) });
  if (req.method !== "POST") return fail(req, 405, "method_not_allowed", "Use POST.");
  if (!(await requireUser(req))) return fail(req, 401, "unauthorized", "Sign in to search for repair help.");

  let raw: Record<string, unknown>;
  try { raw = await req.json(); } catch { return fail(req, 400, "bad_json", "Request body must be JSON."); }
  const category = str(raw.category, 40) || "other";
  const brand = str(raw.brand, 80);
  const now = new Date().toISOString();

  if (raw.action === "enrich") {
    const url = str(raw.url, 500);
    let parsed: URL;
    try { parsed = new URL(url); } catch { return fail(req, 400, "bad_url", "A valid website URL is required."); }
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return fail(req, 400, "bad_url", "Only web URLs can be read.");
    if (!TINYFISH_KEY) return fail(req, 503, "tinyfish_unconfigured", "Website detail extraction needs TINYFISH_API_KEY on the server.");
    const key = "enrich:" + (await sha256(parsed.toString()));
    const hit = await cacheGet(key, ENRICH_TTL_MS);
    if (hit) return json(req, 200, { ...hit, cached: true });
    try {
      const extracted = await tinyfishEnrich(parsed.toString());
      const resp: ShopEnrichResponse = { ok: true, url: parsed.toString(), extracted, source: { provider: "tinyfish_agent", url: parsed.toString(), retrievedAt: now }, cached: false };
      await cachePut(key, resp);
      return json(req, 200, resp);
    } catch (e) {
      return fail(req, 502, "tinyfish_error", `Could not read that website: ${(e as Error).message}`);
    }
  }

  // action: search
  const locality = str(raw.locality, 120);
  const lat = typeof raw.lat === "number" && Math.abs(raw.lat) <= 90 ? raw.lat : null;
  const lon = typeof raw.lon === "number" && Math.abs(raw.lon) <= 180 ? raw.lon : null;
  const radiusKm = Math.min(Math.max(Number(raw.radiusKm) || 8, 1), 25);
  if (!locality && (lat === null || lon === null)) return fail(req, 400, "missing_location", "Enter a locality or postcode, or share your location.");

  // Coordinates are rounded to ~100 m before they are used as a cache key.
  const key = "search:" + (await sha256(JSON.stringify({
    locality: locality.toLowerCase(), lat: lat?.toFixed(3), lon: lon?.toFixed(3), radiusKm, category, brand: brand.toLowerCase(),
  })));
  const hit = await cacheGet(key, SEARCH_TTL_MS);
  if (hit) return json(req, 200, { ...hit, cached: true });

  const providers: ShopSearchResponse["providers"] = [];
  let origin: ShopSearchResponse["origin"] = { label: locality || "Your location", lat, lon, source: lat !== null ? "browser" : "none" };
  if (lat === null && locality) {
    try {
      const g = await geocode(locality);
      if (g) origin = { label: g.label, lat: g.lat, lon: g.lon, source: "openstreetmap_geocoder" };
      providers.push({ name: "OpenStreetMap geocoder", status: g ? "ok" : "error", detail: g ? undefined : "Location not found" });
    } catch (e) {
      providers.push({ name: "OpenStreetMap geocoder", status: "error", detail: (e as Error).message });
    }
  }

  const results: ShopResult[] = [];
  const jobs: Promise<void>[] = [];
  if (origin.lat !== null && origin.lon !== null) {
    jobs.push(overpass(origin.lat, origin.lon, radiusKm * 1000, category, brand, now)
      .then((r) => { results.push(...r); providers.push({ name: "OpenStreetMap", status: "ok", detail: `${r.length} named listings` }); })
      .catch((e) => { providers.push({ name: "OpenStreetMap", status: "error", detail: (e as Error).message }); }));
  } else {
    providers.push({ name: "OpenStreetMap", status: "skipped", detail: "No coordinates for this location" });
  }
  if (TINYFISH_KEY) {
    const place = locality || origin.label;
    const q = `${brand ? brand + " " : ""}${CATEGORY_LABEL[category] ?? "appliance"} repair near ${place}`;
    jobs.push(tinyfishSearch(q, category, brand, now)
      .then((r) => { results.push(...r); providers.push({ name: "TinyFish web search", status: "ok", detail: `${r.length} web results` }); })
      .catch((e) => { providers.push({ name: "TinyFish web search", status: "error", detail: (e as Error).message }); }));
  } else {
    providers.push({ name: "TinyFish web search", status: "unconfigured", detail: "TINYFISH_API_KEY is not set on the server" });
  }
  await Promise.all(jobs);

  const resp: ShopSearchResponse = { ok: true, origin, results, providers, cached: false };
  if (providers.some((p) => p.status === "ok") && !providers.some((p) => p.status === "error")) await cachePut(key, resp);
  return json(req, 200, resp);
});
