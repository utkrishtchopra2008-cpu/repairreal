import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { ProductCategory } from '@shared/catalog.ts'
import { catalogById, matchProduct, type CatalogModel } from '../services/catalogService'
import { useAuth } from './AuthContext'

/** The product every section works on. Kept in localStorage per browser. */
export interface SelectedProduct {
  /** Passport id when the product is saved, else null. */
  passportId: string | null
  brand: string
  model: string
  variant: string | null
  variantUnknown: boolean
  category: ProductCategory
  catalogId: string | null
}

interface ProductState {
  product: SelectedProduct | null
  catalog: CatalogModel | null
  /** Changes whenever a different product is chosen. */
  productKey: string | null
  selectProduct: (p: Omit<SelectedProduct, 'catalogId'> & { catalogId?: string | null }) => void
  clearProduct: () => void
  /** Component chosen in the explorer (kept while moving between sections). */
  selectedComponentId: string | null
  setSelectedComponentId: (id: string | null) => void
}

const KEY = 'rp.selectedProduct'
const ProductContext = createContext<ProductState | null>(null)

/** The selection is stored per user so one account never sees another's. */
function load(userId: string | null): SelectedProduct | null {
  if (!userId) return null
  try {
    const raw = localStorage.getItem(KEY)
    const saved = raw ? (JSON.parse(raw) as { userId: string; product: SelectedProduct }) : null
    return saved && saved.userId === userId ? saved.product : null
  } catch {
    return null
  }
}

export function keyFor(p: SelectedProduct | null, userId: string | null = null): string | null {
  if (!p) return null
  return [userId ?? '', p.passportId ?? 'adhoc', p.brand.toLowerCase(), p.model.toUpperCase(), (p.variant ?? '').toLowerCase()].join('|')
}

export function ProductProvider({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth()
  const userId = user?.id ?? null
  const [owner, setOwner] = useState<string | null>(userId)
  const [product, setProduct] = useState<SelectedProduct | null>(() => load(userId))
  const [selectedComponentId, setSelectedComponentId] = useState<string | null>(null)

  // When the signed-in account changes, load that account's selection (or none).
  if (!loading && owner !== userId) {
    setOwner(userId)
    setProduct(load(userId))
    setSelectedComponentId(null)
  }

  useEffect(() => {
    if (!owner) return
    if (product) localStorage.setItem(KEY, JSON.stringify({ userId: owner, product }))
    else localStorage.removeItem(KEY)
  }, [product, owner])

  const selectProduct = useCallback<ProductState['selectProduct']>((p) => {
    const match = p.catalogId !== undefined ? catalogById(p.catalogId) : matchProduct(p.brand, p.model)
    // Category must agree with the catalog entry, otherwise it is not "supported".
    const catalogId = match && match.category === p.category ? match.id : null
    setProduct({ ...p, variant: p.variantUnknown ? null : p.variant, catalogId })
    setSelectedComponentId(null)
  }, [])

  const clearProduct = useCallback(() => {
    setProduct(null)
    setSelectedComponentId(null)
  }, [])

  const value = useMemo<ProductState>(() => ({
    product,
    catalog: catalogById(product?.catalogId),
    productKey: keyFor(product, owner),
    selectProduct,
    clearProduct,
    selectedComponentId,
    setSelectedComponentId,
  }), [product, owner, selectProduct, clearProduct, selectedComponentId])

  return <ProductContext.Provider value={value}>{children}</ProductContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export function useProduct(): ProductState {
  const ctx = useContext(ProductContext)
  if (!ctx) throw new Error('useProduct outside ProductProvider')
  return ctx
}
