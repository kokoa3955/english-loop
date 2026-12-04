import Dexie, { type Table } from 'dexie'
import type { SupabaseClient } from '@supabase/supabase-js'
import { type Entry, type Row, validateEntry } from './model'

type Cached = { scope: string; id: string; row: Row }
type Operation = { seq?: number; scope: string; id: string; operation: string; expected: number | null; entry: Entry; sent: boolean }
type Conflict = { scope: string; id: string; remote: Row | null }
type Meta = { scope: string; cursor: number; synced: number }
class Cache extends Dexie {
  rows!: Table<Cached, [string, string]>
  queue!: Table<Operation, number>
  conflicts!: Table<Conflict, [string, string]>
  meta!: Table<Meta, string>
  constructor(name: string) {
    super(name)
    this.version(1).stores({ rows: '[scope+id],scope', queue: '++seq,scope,[scope+id]', conflicts: '[scope+id],scope', meta: 'scope' })
  }
}
export const db = new Cache('english-loop-v1')
export const guestScope = 'device-preview'
export function unwrap(row: Row): Entry {
  const { revision: _, base: __, ...item } = row
  return item
}
export async function saveEntries(scope: string, values: Entry[], cache = db) {
  const valid = values.map(value => ({ item: validateEntry(value), base: value.base, revision: "revision" in value ? value.revision : undefined }))
  await cache.transaction('rw', cache.rows, cache.queue, async () => {
    for (const { item, base, revision: viewRevision } of valid) {
      const current = await cache.rows.get([scope, item.id])
      const previous = await cache.queue.where('[scope+id]').equals([scope, item.id]).last()
      if (current && current.row.kind !== item.kind) throw new Error('データの種類を変更できません')
      if (jsonEqual(current && unwrap(current.row), item)) continue
      const revision = current?.row.revision ?? 0
      if ((base && (base.updated !== current?.row.updated || revision < base.revision)) ||
          (viewRevision !== undefined && viewRevision !== revision && item.updated <= (current?.row.updated ?? 0))) {
        throw Error('この項目は更新されています。開き直して最新の内容を確認してください。')
      }
      await cache.rows.put({ scope, id: item.id, row: { ...item, revision } })
      if (scope === guestScope) continue
      if (previous && !previous.sent) await cache.queue.update(previous.seq!, { entry: item })
      else await cache.queue.add({ scope, id: item.id, operation: crypto.randomUUID(), expected: previous ? null : revision, entry: item, sent: false })
    }
  })
}
function jsonEqual(a: unknown, b: unknown) { return JSON.stringify(a) === JSON.stringify(b) }
function decodeRow(value: unknown): Row {
  const item = validateEntry(value)
  const revision = Number((value as Row).revision)
  if (!Number.isSafeInteger(revision) || revision < 1) throw new Error('クラウドの更新番号が不正です')
  return { ...item, revision }
}
export async function useConflict(scope: string, id: string, keepLocal: boolean, cache = db) {
  await cache.transaction('rw', cache.rows, cache.queue, cache.conflicts, async () => {
    const conflict = await cache.conflicts.get([scope, id])
    const local = await cache.rows.get([scope, id])
    if (!conflict || !local) return
    await cache.queue.where('[scope+id]').equals([scope, id]).delete()
    if (keepLocal) {
      const revision = conflict.remote?.revision ?? 0
      await cache.rows.put({ ...local, row: { ...local.row, revision } })
      await cache.queue.add({ scope, id, operation: crypto.randomUUID(), expected: revision, entry: unwrap(local.row), sent: false })
    } else if (conflict.remote) await cache.rows.put({ scope, id, row: conflict.remote })
    else await cache.rows.delete([scope, id])
    await cache.conflicts.delete([scope, id])
  })
}
type PushResult = { operation: string; revision?: number; conflict?: unknown }
export type Transport = {
  push(commands: { operation: string; expected: number; entry: Entry }[]): Promise<PushResult[]>
  pull(after: number): Promise<unknown[]>
}
export function supabaseTransport(client: SupabaseClient): Transport {
  return {
    async push(operations) {
      const { data, error } = await client.rpc('el_push', { operations })
      if (error) throw Error(error.message)
      if (!Array.isArray(data)) throw Error('同期結果を確認できません')
      return data
    },
    async pull(after) {
      const { data, error } = await client.from('el_entries').select('id,kind,body,created,updated,deleted,revision').gt('revision', after).order('revision').limit(200)
      if (error) throw Error(error.message)
      return data || []
    },
  }
}

export async function synchronize(scope: string, transport: Transport, cache = db, signal?: AbortSignal) {
  if (scope === guestScope) return
  const check = () => signal?.throwIfAborted()
  async function pull() {
    while (true) {
      check()
      const cursor = (await cache.meta.get(scope))?.cursor ?? 0
      const remote = (await transport.pull(cursor)).map(decodeRow)
      check()
      if (!remote.length) return
      await cache.transaction('rw', cache.meta, cache.rows, cache.queue, cache.conflicts, async () => {
        const current = await cache.meta.get(scope)
        let last = current?.cursor ?? 0
        for (const row of remote) {
          if (row.revision <= last) continue
          last = row.revision
          const key: [string, string] = [scope, row.id]
          const conflict = await cache.conflicts.get(key)
          if (conflict) await cache.conflicts.put({ ...conflict, remote: row })
          const pending = await cache.queue.where('[scope+id]').equals(key).first()
          const local = await cache.rows.get(key)
          if (!pending && row.revision > (local?.row.revision ?? 0)) await cache.rows.put({ scope, id: row.id, row })
        }
        await cache.meta.put({ scope, cursor: last, synced: current?.synced ?? 0 })
      })
      if (remote.length < 200) return
    }
  }
  await pull()
  while (true) {
    check()
    const batch = await cache.transaction('rw', cache.queue, cache.conflicts, async () => {
      const conflicts = new Set((await cache.conflicts.where('scope').equals(scope).toArray()).map(item => item.id))
      const result: Operation[] = []
      await cache.queue.where('scope').equals(scope).until(() => result.length === 32).each(item => {
        if (item.expected === null || conflicts.has(item.id)) return
        result.push(item)
        conflicts.add(item.id)
      })
      for (const item of result) await cache.queue.update(item.seq!, { sent: true })
      return result
    })
    if (!batch.length) break
    const results = await transport.push(batch.map(({ operation, expected, entry }) => ({ operation, expected: expected!, entry })))
    if (results.length !== batch.length || batch.some(item => !results.some(result => result.operation === item.operation))) throw Error('同期応答が不完全です')
    check()
    await cache.transaction('rw', cache.queue, cache.rows, cache.conflicts, async () => {
      for (const item of batch) {
        if (!(await cache.queue.get(item.seq!))) continue
        const status = results.find(result => result.operation === item.operation)!
        const key: [string, string] = [scope, item.id]
        if ('conflict' in status) {
          const remote = status.conflict && (status.conflict as Row).id ? decodeRow(status.conflict) : null
          await cache.conflicts.put({ scope, id: item.id, remote })
          continue
        }
        const revision = Number(status.revision)
        if (!Number.isSafeInteger(revision) || revision <= item.expected!) throw Error('更新番号が不正です')
        await cache.queue.delete(item.seq!)
        const next = await cache.queue.where('[scope+id]').equals(key).first()
        if (next) await cache.queue.update(next.seq!, { expected: revision })
        const cached = await cache.rows.get(key)
        if (cached) await cache.rows.put({ ...cached, row: { ...cached.row, revision } })
      }
    })
  }
  await pull()
  check()
  await cache.transaction('rw', cache.meta, async () => {
    const cursor = (await cache.meta.get(scope))?.cursor ?? 0
    await cache.meta.put({ scope, cursor, synced: Date.now() })
  })
}
export async function clearCache(scope: string) {
  await db.transaction('rw', db.rows, db.meta, db.queue, db.conflicts, async () => {
    await db.rows.where('scope').equals(scope).delete()
    await db.meta.delete(scope)
    await db.queue.where('scope').equals(scope).delete()
    await db.conflicts.where('scope').equals(scope).delete()
  })
}
