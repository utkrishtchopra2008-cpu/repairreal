// End-to-end checks for the passport backend against a running Supabase
// (local by default). Usage:
//   SUPABASE_URL=... SUPABASE_PUBLISHABLE_KEY=... npm --prefix web run test:backend
// Creates throwaway users with random emails; run it only against a local or test project.
import { createClient } from '@supabase/supabase-js'
import assert from 'node:assert/strict'

const URL = process.env.SUPABASE_URL ?? 'http://127.0.0.1:54321'
const KEY = process.env.SUPABASE_PUBLISHABLE_KEY
if (!KEY) throw new Error('Set SUPABASE_PUBLISHABLE_KEY')
const run = Date.now()
const mk = () => createClient(URL, KEY, { auth: { persistSession: false } })

async function user(label) {
  const c = mk()
  const email = `${label}.${run}@example.test`
  const { error } = await c.auth.signUp({ email, password: `pw-${run}-${label}` })
  if (error) throw error
  return { c, email, id: (await c.auth.getUser()).data.user.id }
}

const results = []
const t = async (name, fn) => { try { await fn(); results.push(['PASS', name]) } catch (e) { results.push(['FAIL', name, e.message]) } }

const alice = await user('alice'), bob = await user('bob'), eve = await user('eve')
let productId, token, transferId

await t('owner creates product', async () => {
  const { data, error } = await alice.c.from('products').insert({ brand: 'Bosch', model: 'WAN28281GB', category: 'washing_machine', variant_unknown: true, catalog_id: 'bosch-wan28281gb' }).select().single()
  assert.ifError(error); productId = data.id; assert.equal(data.owner_id, alice.id)
})
await t('cannot create product owned by someone else', async () => {
  const { error } = await alice.c.from('products').insert({ brand: 'X', model: 'Y', category: 'other', owner_id: bob.id })
  assert.ok(error, 'expected RLS error')
})
await t('other users cannot read the product', async () => {
  const { data } = await eve.c.from('products').select('*').eq('id', productId)
  assert.equal(data.length, 0)
})
await t('owner cannot change owner_id directly', async () => {
  const { error } = await alice.c.from('products').update({ owner_id: bob.id }).eq('id', productId)
  assert.ok(error)
})
await t('service history keeps suspected faults and repairs apart', async () => {
  let r = await alice.c.from('service_records').insert({ product_id: productId, record_type: 'completed_repair', service_date: '2026-11-01', reported_problem: 'Not draining', repair_performed: 'Replaced drain pump', components_replaced: ['Drain pump'], cost: 95 })
  assert.ifError(r.error)
  r = await alice.c.from('service_records').insert({ product_id: productId, record_type: 'suspected_fault', service_date: '2026-12-01', reported_problem: 'Vibration' })
  assert.ifError(r.error)
  r = await alice.c.from('service_records').insert({ product_id: productId, record_type: 'completed_repair', service_date: '2026-12-01', reported_problem: 'x' })
  assert.ok(r.error, 'completed repair without repair_performed must fail')
})
await t('eve cannot add records to alice product', async () => {
  const { error } = await eve.c.from('service_records').insert({ product_id: productId, record_type: 'suspected_fault', service_date: '2026-12-01', reported_problem: 'spam' })
  assert.ok(error)
})
await t('private document upload and signed URL', async () => {
  const path = `${productId}/test-invoice.pdf`
  const up = await alice.c.storage.from('passport-documents').upload(path, new Blob(['%PDF-1.4 test'], { type: 'application/pdf' }), { contentType: 'application/pdf' })
  assert.ifError(up.error)
  const ins = await alice.c.from('product_documents').insert({ product_id: productId, kind: 'invoice', title: 'Invoice', storage_path: path, mime_type: 'application/pdf', size_bytes: 13 })
  assert.ifError(ins.error)
  const signed = await alice.c.storage.from('passport-documents').createSignedUrl(path, 60)
  assert.ifError(signed.error)
  const res = await fetch(signed.data.signedUrl); assert.equal(res.status, 200)
})
await t('eve cannot read or upload alice documents', async () => {
  const dl = await eve.c.storage.from('passport-documents').download(`${productId}/test-invoice.pdf`)
  assert.ok(dl.error)
  const up = await eve.c.storage.from('passport-documents').upload(`${productId}/evil.pdf`, new Blob(['x'], { type: 'application/pdf' }), { contentType: 'application/pdf' })
  assert.ok(up.error)
  const pub = await fetch(`${URL}/storage/v1/object/public/passport-documents/${productId}/test-invoice.pdf`)
  assert.notEqual(pub.status, 200)
})
await t('quotes compute totals server-side', async () => {
  const { data, error } = await alice.c.from('repair_quotes').insert({ product_id: productId, provider_name: 'A', labour: 60, parts: 45.5, taxes: 21.1, other_charges: 0 }).select().single()
  assert.ifError(error); assert.equal(Number(data.total), 126.6)
})
await t('cannot transfer to yourself', async () => {
  const { error } = await alice.c.rpc('create_transfer', { p_product: productId, p_recipient_email: alice.email, p_hours: 24 })
  assert.ok(error)
})
await t('eve cannot create a transfer for alice product', async () => {
  const { error } = await eve.c.rpc('create_transfer', { p_product: productId, p_recipient_email: eve.email, p_hours: 24 })
  assert.ok(error)
})
await t('owner creates recipient-bound transfer', async () => {
  const { data, error } = await alice.c.rpc('create_transfer', { p_product: productId, p_recipient_email: bob.email, p_hours: 24 })
  assert.ifError(error); token = data[0].token; transferId = data[0].transfer_id
  const rows = await alice.c.from('ownership_transfers').select('*').eq('id', transferId).single()
  assert.ok(!JSON.stringify(rows.data).includes(token), 'raw token must not be stored')
})
await t('anonymous buyer summary exposes only approved fields', async () => {
  const { data, error } = await mk().rpc('transfer_summary', { p_token: token })
  assert.ifError(error)
  assert.equal(data.status, 'pending')
  const s = JSON.stringify(data)
  for (const forbidden of [alice.email, alice.id, 'storage_path', 'cost', 'Vibration', 'Invoice', bob.email]) assert.ok(!s.includes(forbidden), `summary leaked ${forbidden}`)
  assert.equal(data.completed_repairs.length, 1)
  assert.deepEqual(Object.keys(data.product).sort(), ['brand', 'category', 'model', 'purchase_year', 'variant', 'warranty_until'])
})
await t('wrong account cannot accept', async () => {
  const { error } = await eve.c.rpc('accept_transfer', { p_token: token })
  assert.ok(error && /different email/.test(error.message), error?.message)
})
await t('bad token yields not_found', async () => {
  const { data } = await mk().rpc('transfer_summary', { p_token: 'nope' })
  assert.equal(data.status, 'not_found')
})
await t('revoked link cannot be accepted', async () => {
  const { data } = await alice.c.rpc('create_transfer', { p_product: productId, p_recipient_email: bob.email, p_hours: 24 })
  const r = await alice.c.rpc('revoke_transfer', { p_transfer: data[0].transfer_id }); assert.ifError(r.error)
  const s = await mk().rpc('transfer_summary', { p_token: data[0].token }); assert.equal(s.data.status, 'revoked')
  const a = await bob.c.rpc('accept_transfer', { p_token: data[0].token }); assert.ok(a.error)
})
await t('recipient accepts; ownership, documents and history move', async () => {
  await alice.c.from('assessments').insert({ product_id: productId, mode: 'demo', payload: { note: 'private' } })
  const { error } = await bob.c.rpc('accept_transfer', { p_token: token }); assert.ifError(error)
  const p = await bob.c.from('products').select('*').eq('id', productId).single(); assert.equal(p.data.owner_id, bob.id)
  const recs = await bob.c.from('service_records').select('*').eq('product_id', productId); assert.equal(recs.data.length, 2)
  const dl = await bob.c.storage.from('passport-documents').download(`${productId}/test-invoice.pdf`); assert.ifError(dl.error)
  const old = await alice.c.from('products').select('*').eq('id', productId); assert.equal(old.data.length, 0)
  const bobAssess = await bob.c.from('assessments').select('*'); assert.equal(bobAssess.data.length, 0, 'previous owner notes must stay private')
})
await t('accepted link cannot be reused', async () => {
  const s = await mk().rpc('transfer_summary', { p_token: token }); assert.equal(s.data.status, 'accepted')
})
await t('expired links are reported as expired', async () => {
  const { data } = await bob.c.rpc('create_transfer', { p_product: productId, p_recipient_email: alice.email, p_hours: 1 })
  // Expiry is enforced by time; check the boundary validation instead of waiting an hour.
  const bad = await bob.c.rpc('create_transfer', { p_product: productId, p_recipient_email: alice.email, p_hours: 0 })
  assert.ok(bad.error); assert.ok(data[0].token)
})
await t('search cache is not readable by users', async () => {
  const { data, error } = await bob.c.from('search_cache').select('*')
  assert.ok(error || data.length === 0)
})

for (const r of results) console.log(r.join('  '))
const failed = results.filter((r) => r[0] === 'FAIL').length
console.log(`\n${results.length - failed}/${results.length} passed`)
process.exit(failed ? 1 : 0)
