// Product Passport data access. Every call runs as the signed-in user, so
// Row Level Security decides what is visible; nothing here trusts ownership
// data from the browser.
import type { ProductCategory } from '@shared/catalog.ts'
import { requireSupabase } from '../lib/supabase'

export interface Product {
  id: string
  owner_id: string
  brand: string
  model: string
  variant: string | null
  variant_unknown: boolean
  category: ProductCategory
  catalog_id: string | null
  serial_number: string | null
  purchase_date: string | null
  retailer: string | null
  warranty_until: string | null
  notes: string | null
  created_at: string
  updated_at: string
}
export type ProductInput = Omit<Product, 'id' | 'owner_id' | 'created_at' | 'updated_at'>

export interface ServiceRecord {
  id: string
  product_id: string
  record_type: 'suspected_fault' | 'completed_repair'
  service_date: string
  reported_problem: string
  repair_performed: string | null
  components_replaced: string[]
  cost: number | null
  currency: string
  provider_name: string | null
  created_at: string
}
export type ServiceRecordInput = Omit<ServiceRecord, 'id' | 'created_at'>

export type DocumentKind = 'invoice' | 'photo' | 'warranty' | 'manual' | 'repair_receipt' | 'other'
export interface ProductDocument {
  id: string
  product_id: string
  service_record_id: string | null
  kind: DocumentKind
  title: string
  storage_path: string
  mime_type: string
  size_bytes: number
  created_at: string
}

export interface RepairQuote {
  id: string
  product_id: string
  provider_name: string
  quote_date: string
  currency: string
  labour: number
  parts: number
  taxes: number
  other_charges: number
  total: number
  parts_replaced: string[]
  description: string | null
  repair_warranty: string | null
  created_at: string
}
export type RepairQuoteInput = Omit<RepairQuote, 'id' | 'created_at' | 'total'>

export interface Transfer {
  id: string
  product_id: string
  recipient_email: string
  status: 'pending' | 'accepted' | 'revoked'
  expires_at: string
  created_at: string
  accepted_at: string | null
}

export interface TransferSummary {
  status: 'pending' | 'accepted' | 'revoked' | 'expired' | 'not_found'
  expires_at?: string
  recipient_hint?: string
  product?: { brand: string; model: string; variant: string | null; category: ProductCategory; purchase_year: number | null; warranty_until: string | null }
  completed_repairs?: { service_date: string; repair_performed: string; components_replaced: string[] }[]
  document_counts?: Record<string, number>
  records_are_owner_reported?: boolean
}

export const BUCKET = 'passport-documents'
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024
export const ALLOWED_UPLOAD_TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/heic']

function check<T>(res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message)
  return res.data as T
}

// ------------------------------------------------------------------ products
export async function listProducts(): Promise<Product[]> {
  return check(await requireSupabase().from('products').select('*').order('created_at', { ascending: false }))
}
export async function getProduct(id: string): Promise<Product | null> {
  return check(await requireSupabase().from('products').select('*').eq('id', id).maybeSingle())
}
export async function createProduct(input: ProductInput): Promise<Product> {
  return check(await requireSupabase().from('products').insert(input).select('*').single())
}
export async function updateProduct(id: string, input: Partial<ProductInput>): Promise<Product> {
  return check(await requireSupabase().from('products').update(input).eq('id', id).select('*').single())
}
export async function deleteProduct(id: string): Promise<void> {
  const sb = requireSupabase()
  const docs = await listDocuments(id)
  if (docs.length) await sb.storage.from(BUCKET).remove(docs.map((d) => d.storage_path))
  check(await sb.from('products').delete().eq('id', id))
}

// ----------------------------------------------------------- service records
export async function listServiceRecords(productId: string): Promise<ServiceRecord[]> {
  return check(await requireSupabase().from('service_records').select('*').eq('product_id', productId).order('service_date', { ascending: false }))
}
export async function createServiceRecord(input: ServiceRecordInput): Promise<ServiceRecord> {
  return check(await requireSupabase().from('service_records').insert(input).select('*').single())
}
export async function deleteServiceRecord(id: string): Promise<void> {
  check(await requireSupabase().from('service_records').delete().eq('id', id))
}

// ----------------------------------------------------------------- documents
export async function listDocuments(productId: string): Promise<ProductDocument[]> {
  return check(await requireSupabase().from('product_documents').select('*').eq('product_id', productId).order('created_at', { ascending: false }))
}

export function validateUpload(file: File): string | null {
  if (!ALLOWED_UPLOAD_TYPES.includes(file.type)) return 'Upload a PDF or an image (JPEG, PNG, WebP, HEIC).'
  if (file.size > MAX_UPLOAD_BYTES) return 'Files must be 10 MB or smaller.'
  if (file.size === 0) return 'That file is empty.'
  return null
}

export async function uploadDocument(productId: string, file: File, kind: DocumentKind, title: string, serviceRecordId: string | null = null): Promise<ProductDocument> {
  const problem = validateUpload(file)
  if (problem) throw new Error(problem)
  const sb = requireSupabase()
  const safe = file.name.toLowerCase().replace(/[^a-z0-9._-]+/g, '-').slice(-80)
  const path = `${productId}/${crypto.randomUUID()}-${safe}`
  const up = await sb.storage.from(BUCKET).upload(path, file, { contentType: file.type, upsert: false })
  if (up.error) throw new Error(up.error.message)
  const res = await sb.from('product_documents').insert({
    product_id: productId, service_record_id: serviceRecordId, kind, title: title.trim() || file.name,
    storage_path: path, mime_type: file.type, size_bytes: file.size,
  }).select('*').single()
  if (res.error) {
    await sb.storage.from(BUCKET).remove([path])
    throw new Error(res.error.message)
  }
  return res.data as ProductDocument
}

/** Short-lived signed URL; documents are never public. */
export async function documentUrl(doc: ProductDocument): Promise<string> {
  const { data, error } = await requireSupabase().storage.from(BUCKET).createSignedUrl(doc.storage_path, 120)
  if (error) throw new Error(error.message)
  return data.signedUrl
}

export async function deleteDocument(doc: ProductDocument): Promise<void> {
  const sb = requireSupabase()
  const rm = await sb.storage.from(BUCKET).remove([doc.storage_path])
  if (rm.error) throw new Error(rm.error.message)
  check(await sb.from('product_documents').delete().eq('id', doc.id))
}

// -------------------------------------------------------------------- quotes
export async function listQuotes(productId: string): Promise<RepairQuote[]> {
  return check(await requireSupabase().from('repair_quotes').select('*').eq('product_id', productId).order('created_at'))
}
export async function createQuote(input: RepairQuoteInput): Promise<RepairQuote> {
  return check(await requireSupabase().from('repair_quotes').insert(input).select('*').single())
}
export async function deleteQuote(id: string): Promise<void> {
  check(await requireSupabase().from('repair_quotes').delete().eq('id', id))
}

// --------------------------------------------------------------- assessments
export async function saveAssessment(productId: string | null, mode: 'live' | 'demo', payload: unknown): Promise<void> {
  check(await requireSupabase().from('assessments').insert({ product_id: productId, mode, payload }))
}
export async function listAssessments(productId: string): Promise<{ id: string; mode: string; payload: unknown; created_at: string }[]> {
  return check(await requireSupabase().from('assessments').select('id, mode, payload, created_at').eq('product_id', productId).order('created_at', { ascending: false }))
}

// ----------------------------------------------------------------- transfers
export async function listTransfers(productId: string): Promise<Transfer[]> {
  return check(await requireSupabase().from('ownership_transfers')
    .select('id, product_id, recipient_email, status, expires_at, created_at, accepted_at')
    .eq('product_id', productId).order('created_at', { ascending: false }))
}
export async function createTransfer(productId: string, recipientEmail: string, hours: number): Promise<{ transfer_id: string; token: string; expires_at: string }> {
  const rows = check(await requireSupabase().rpc('create_transfer', { p_product: productId, p_recipient_email: recipientEmail, p_hours: hours }))
  return (rows as { transfer_id: string; token: string; expires_at: string }[])[0]
}
export async function revokeTransfer(id: string): Promise<void> {
  check(await requireSupabase().rpc('revoke_transfer', { p_transfer: id }))
}
export async function transferSummary(token: string): Promise<TransferSummary> {
  return check(await requireSupabase().rpc('transfer_summary', { p_token: token })) as TransferSummary
}
export async function acceptTransfer(token: string): Promise<string> {
  return check(await requireSupabase().rpc('accept_transfer', { p_token: token })) as string
}
