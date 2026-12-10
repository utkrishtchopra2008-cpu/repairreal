// Product / component information adapter.
// Today it reads the bundled catalog (supabase/functions/_shared/catalog.ts).
// A future backend endpoint can replace these functions without UI changes.
import {
  CATALOG, findCatalogModel, getCatalogModel,
  type CatalogComponent, type CatalogModel,
} from '@shared/catalog.ts'

export type { CatalogComponent, CatalogModel }

export const catalogSource = {
  kind: 'bundled' as const,
  label: 'Bundled component catalog (curated, schematic)',
}

export function supportedModels(): CatalogModel[] {
  return CATALOG
}

export function matchProduct(brand: string, model: string): CatalogModel | null {
  return findCatalogModel(brand, model)
}

export function catalogById(id: string | null | undefined): CatalogModel | null {
  return getCatalogModel(id)
}

export function componentById(cat: CatalogModel | null, id: string | null | undefined): CatalogComponent | null {
  if (!cat || !id) return null
  return cat.components.find((c) => c.id === id) ?? null
}
