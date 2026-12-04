import { z } from 'zod'
import { detailKeys, entry, parseYoutube, validateEntry, youtubeUrl, type Draft, type Entry, type Row } from './model'
import { unwrap } from './store'

export const format = 'english-loop'
export const nameKey = (expression: string) => expression.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase()
export function backupOf(rows: Row[]) {
  return { format, version: 1, exportedAt: new Date().toISOString(), records: rows.map(unwrap) }
}
export function readBackup(raw: string) {
  const parsed = z.object({ format: z.literal(format), version: z.literal(1), exportedAt: z.iso.datetime(), records: z.array(z.unknown()).max(500_000) }).parse(JSON.parse(raw))
  const ids = new Set<string>()
  return parsed.records.map((value, index) => {
    try {
      const item = validateEntry(value)
      if (ids.has(item.id)) throw Error('同じIDが複数あります')
      ids.add(item.id)
      return item
    } catch (error) {
      throw Error(`レコード ${index + 1} の形式が不正です。`, { cause: error })
    }
  })
}
export function planImport(incoming: Entry[], current: Row[], replace: boolean, now = Date.now()) {
  const byId = new Map(current.map(row => [row.id, row]))
  const present = new Set(incoming.map(item => item.id))
  const existingPhrases = new Set(current.filter(row => row.kind === 'phrase').map(row => nameKey((row as Row<'phrase'>).body.expression)))
  const changed: Entry[] = []
  const remap = new Map<string, string>()
  const existingIds = new Map(current.flatMap(row => row.kind === 'phrase' && !row.deleted ? [[nameKey(row.body.expression), row.id]] : []))
  let skipped = 0
  for (const item of incoming) {
    const old = byId.get(item.id)
    if (old && item.kind !== old.kind) throw Error('同じIDに別のデータ種別があります')
    if (!replace && (old || (item.kind === 'phrase' && existingPhrases.has(nameKey(item.body.expression))))) {
      skipped++
      if (item.kind === "phrase" && !old) {
        const same = existingIds.get(nameKey(item.body.expression))
        if (same) remap.set(item.id, same)
      }
      continue
    }
    if (item.kind === 'phrase') {
      existingPhrases.add(nameKey(item.body.expression))
      existingIds.set(nameKey(item.body.expression), item.id)
    }
    changed.push({ ...item, updated: now, ...(old ? { base: { revision: old.revision, updated: old.updated } } : {}) })
  }
  if (replace) {
    for (const row of current) {
      if (!present.has(row.id) && !row.deleted) changed.push({ ...unwrap(row), deleted: true, updated: now, base: { revision: row.revision, updated: row.updated } })
    }
  }
  return { changed: changed.map(item => item.kind === "review" && remap.has(item.body.phraseId) ? { ...item, body: { ...item.body, phraseId: remap.get(item.body.phraseId)! } } : item), skipped }
}
const headers = ['expression', ...detailKeys, 'categories','tags','creator','url','causes','changes','importance','favorite','refs'] as const
function quote(value: string) {
  const safe = /^[\s]*[=+\-@]/.test(value) || /^\t/.test(value) ? "'" + value : value
  return '"' + safe.replaceAll('"', '""') + '"'
}
export function toCSV(rows: Row<'phrase'>[]) {
  return '\uFEFF' + [headers.join(','), ...rows.map(row => {
    const body = row.body
    const fields = { ...body, url: body.refs[0] ? youtubeUrl(body.refs[0]) : '', refs: JSON.stringify(body.refs) }
    return headers.map(key => quote(String(fields[key]))).join(',')
  })].join('\r\n')
}

export function parseCSV(source: string) {
  const rows: string[][] = []
  let row: string[] = [], field = '', state = 0
  const raw = source.replace(/^\uFEFF/, '')
  for (let i = 0; i < raw.length; i++) {
    const char = raw[i]
    if (state === 1) {
      if (char !== '"') field += char
      else if (raw[i+1] === '"') { field += '"'; i++ }
      else state = 2
    } else if (char === ',' || char === '\r' || char === '\n') {
      row.push(field); field = ''; state = 0
      if (char !== ',') {
        rows.push(row); row = []
        if (char === '\r' && raw[i+1] === '\n') i++
      }
    } else if (char === '"' && !field && state === 0) state = 1
    else if (state === 2 || char === '"') throw Error('CSVの引用符を確認してください')
    else field += char
  }
  if (state === 1) throw Error('CSVに閉じていない引用符があります')
  if (row.length || field || state === 2) rows.push([...row, field])
  return rows
}
export function readCSV(source: string) {
  const [head = [], ...rows] = parseCSV(source)
  const columns = head.map(name => name.trim().toLowerCase())
  if (!columns.some(name => ['expression','word','phrase','英語表現','単語'].includes(name))) throw Error('expression または word 列が必要です')
  if (new Set(columns).size !== columns.length) throw Error('同じ列名が複数あります')
  return rows.flatMap((row, index) => {
    if (row.every(cell => !cell.trim())) return []
    const obj = Object.fromEntries(columns.map((column, i) => [column, row[i] ?? '']))
    const val = (name: string) => (obj[name.toLowerCase()] ?? '').replace(/^'(?=[\s]*[=+\-@]|\t)/, '')
    const expression = val('expression') || val('word') || val('phrase') || val('英語表現') || val('単語')
    const parsed = val('url') ? parseYoutube(val('url')) : null
    try {
      if (row.length !== columns.length || (val('url') && !parsed)) throw Error('Invalid fields')
      const refs = val('refs') ? JSON.parse(val('refs')) : parsed ? [parsed] : []
      const categories = val('categories') ? val('categories').split(',').map(value => value.trim()) : val('word') || val('単語') ? ['Vocabulary'] : ['Phrase']
      return [entry('phrase', {
        ...Object.fromEntries(detailKeys.map(key => [key, val(key)])),
        expression, meaning: val('meaning') || val('日本語'), refs, creator: val('creator'), categories: categories as Draft<'phrase'>['categories'],
        tags: val('tags').split(',').map(tag => tag.trim()).filter(Boolean),
        causes: val('causes').split(',').filter(Boolean), changes: val('changes').split(',').filter(Boolean),
        importance: val('importance') ? Number(val('importance')) : 2, favorite: val('favorite') === 'true', due: Date.now(),
      })]
    } catch (error) {
      throw Error(`CSVのデータ行 ${index + 1} を確認してください。`, { cause: error })
    }
  })
}
export function download(content: string, filename: string, mime: string) {
  const url = URL.createObjectURL(new Blob([content], { type: mime }))
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 30000)
}
