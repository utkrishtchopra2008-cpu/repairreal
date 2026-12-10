// Contract types for the `repair-shops` Edge Function, shared with the web app.

/** How strongly a listing relates to the user's product. Never implies parts stock. */
export type ShopTier =
  | "nearby_listing"     // a business near the user; repair capability not stated
  | "lists_category"     // the source explicitly mentions the appliance category / appliance repair
  | "lists_brand";       // the source explicitly mentions the product's brand

export interface ShopResult {
  id: string;
  name: string;
  address: string | null;
  lat: number | null;
  lon: number | null;
  /** Kilometres, only when both points are real coordinates. */
  distanceKm: number | null;
  phone: string | null;
  website: string | null;
  email: string | null;
  categories: string[];
  brandsListed: string[];
  tier: ShopTier;
  snippet: string | null;
  source: { provider: "openstreetmap" | "tinyfish_search" | "tinyfish_agent" | "demo"; url: string | null; retrievedAt: string };
  verification: "unverified_listing";
}

export interface ShopSearchRequest {
  action: "search";
  locality?: string;
  lat?: number;
  lon?: number;
  radiusKm?: number;
  category: string;
  brand?: string;
}

export interface ShopEnrichRequest {
  action: "enrich";
  url: string;
  brand?: string;
  category: string;
}

export interface ShopSearchResponse {
  ok: true;
  origin: { label: string; lat: number | null; lon: number | null; source: "browser" | "openstreetmap_geocoder" | "none" };
  results: ShopResult[];
  providers: { name: string; status: "ok" | "unconfigured" | "error" | "skipped"; detail?: string }[];
  cached: boolean;
}

export interface ShopEnrichResponse {
  ok: true;
  url: string;
  extracted: {
    businessName: string | null;
    address: string | null;
    phone: string | null;
    applianceCategoriesListed: string[];
    brandsListed: string[];
    servicesSummary: string | null;
  };
  source: { provider: "tinyfish_agent"; url: string; retrievedAt: string };
  cached: boolean;
}
