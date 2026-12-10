// Repair-shop discovery adapter. Live results come from the `repair-shops`
// Edge Function (OpenStreetMap + TinyFish, keys server-side). Demo listings
// are fictional and only shown when the user explicitly asks for them.
import type { ShopEnrichResponse, ShopResult, ShopSearchResponse } from '@shared/shop-types.ts'
import { invokeFunction } from '../lib/supabase'

export type { ShopResult, ShopSearchResponse, ShopEnrichResponse }

export interface ShopQuery {
  locality?: string
  lat?: number
  lon?: number
  radiusKm: number
  category: string
  brand?: string
}

export async function searchShops(q: ShopQuery): Promise<ShopSearchResponse> {
  return invokeFunction<ShopSearchResponse>('repair-shops', { action: 'search', ...q })
}

export async function enrichShop(url: string, category: string, brand?: string): Promise<ShopEnrichResponse> {
  return invokeFunction<ShopEnrichResponse>('repair-shops', { action: 'enrich', url, category, brand })
}

export function demoShops(brand: string): ShopResult[] {
  const now = new Date().toISOString()
  const base = { lat: null, lon: null, distanceKm: null, email: null, website: null, verification: 'unverified_listing' as const, source: { provider: 'demo' as const, url: null, retrievedAt: now } }
  return [
    { ...base, id: 'demo-1', name: 'Example Appliance Repairs (fictional)', address: 'Fictional address for demonstration', phone: null, categories: ['washing machine'], brandsListed: [brand].filter(Boolean), tier: 'lists_brand', snippet: 'Fictional listing used to demonstrate the layout. Not a real business.' },
    { ...base, id: 'demo-2', name: 'Sample Electronics Workshop (fictional)', address: 'Fictional address for demonstration', phone: null, categories: ['appliance repair'], brandsListed: [], tier: 'lists_category', snippet: 'Fictional listing: it mentions appliance repair but no specific brands.' },
    { ...base, id: 'demo-3', name: 'Placeholder Repair Shop (fictional)', address: 'Fictional address for demonstration', phone: null, categories: [], brandsListed: [], tier: 'nearby_listing', snippet: 'Fictional listing: a nearby business with no stated repair categories.' },
  ]
}
