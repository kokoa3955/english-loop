import { z } from 'zod'

export const classes = ['Vocabulary', 'Phrase', 'Sound'] as const
export const reasons = ['未知の単語', '発音の認識違い', 'リンキング', 'リダクション', 'エリジョン', 'フラッピング', '音の同化', '弱形', '強勢・リズム', 'イントネーション', '話す速度', '日本語への翻訳による遅延', '音は認識できるが意味を理解できない', 'その他'] as const
export const changes = ['リンキング','リダクション','エリジョン','フラッピング','音の同化','弱形','強勢・リズム','イントネーション'] as const
export const sessionTypes = ['多聴', '精聴', '反復リスニング', '発音', 'シャドーイング', 'スピーキング', '復習', 'フレーズ分析', 'その他'] as const
export const levels = ['未学習', '文字で理解', '音を認識', '音から意味を理解', '会話で使える'] as const
export const ratings = ['Again', 'Hard', 'Good', 'Easy'] as const
export const modes = ['音を聞き取る', '音から意味をつかむ', '発音を真似する', '場面から話す', 'ランダム復習', '苦手な音を練習', '別の場面で使う'] as const
export const skillNames = ['聞き取り','意味理解','発音','実際の使用'] as const
export const preferenceId = '00000000-0000-4000-8000-000000000001'
export const day = 86_400_000
const text = z.string().max(3000).default('')
const required = z.string().trim().min(1).max(500)
const time = z.number().int().min(0).max(8_640_000_000_000_000)
const seconds = z.number().min(0).max(864000)
const list = z.array(z.string().max(80)).max(30).default([])
const choice = z.array(z.enum(classes)).max(3).default([])
const range = (min: number, max: number) => z.number().int().min(min).max(max)
const id = z.uuid()
export const mediaRef = z.object({ video: z.string().regex(/^[\w-]{11}$/), start: seconds, end: seconds.optional() })
  .refine(item => item.end === undefined || item.end > item.start, '終了位置は開始位置より後にしてください')
export const detailFields = {
  meaning: '日本語の意味', simple: 'やさしい英語での説明', scene: '使用場面', image: '状況・イメージ',
  nuance: '感情・ニュアンス', register: '文体・フォーマル度', ipa: 'IPA', kana: 'カタカナ発音',
  heard: '実際に聞こえた音', original: '元の例文', example: '応用例文', dialogue: '短い会話例',
  grammar: '文法構造', similar: '類似表現', soundHypothesis: '音声変化の仮説', memo: '自由メモ',
} as const
export type Detail = keyof typeof detailFields
export const detailKeys = Object.keys(detailFields) as Detail[]
const details = Object.fromEntries(detailKeys.map(key => [key, text])) as Record<Detail, typeof text>
const score = range(0, 4)
const phrase = z.object({
  expression: required, ...details, categories: choice, causes: list, changes: list,
  refs: z.array(mediaRef).max(20).default([]), tags: list, creator: z.string().max(120).default(''),
  favorite: z.boolean().default(false), importance: range(1, 3).default(2),
  level: score.default(0), skills: z.tuple([score, score, score, score]).default([0,0,0,0]),
  due: time.default(0), step: range(0, 6).default(0), successes: range(0, 1_000_000).default(0),
  failures: range(0, 1_000_000).default(0), lastSuccessDay: z.string().max(10).default(''),
  spacedSuccesses: range(0, 1_000_000).default(0), firstSuccess: time.default(0),
  lastReview: time.default(0),
})
const prefs = z.object({
  theme: z.enum(['system','light','dark']).default('system'), daily: range(1, 720).default(60),
  weekdays: z.array(range(0, 720)).length(7).default([0,0,0,0,0,0,0]),
  ratios: z.array(range(0, 100)).length(4).default([90,80,70,60]),
  goal: z.iso.date().default('2027-03-31'), newGoal: range(0, 100).default(3),
  reviewGoal: range(0, 200).default(10), newLimit: range(0, 200).default(10),
  reminder: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$|^$/).default(''),
  dbBudgetMb: z.number().min(1).max(100000).default(500),
  dashboardDbMb: z.number().min(0).max(100000).default(0),
  dashboardFilesMb: z.number().min(0).max(100000).default(0),
  dashboardEgressMb: z.number().min(0).max(100000).default(0),
  voice: z.string().max(300).default(''), ttsRate: z.number().min(0.5).max(2).default(1),
  displayName: z.string().max(80).default(''), lastBackup: time.default(0),
})
export const payload = {
  phrase,
  inbox: z.object({ ref: mediaRef, memo: text, categories: choice }),
  review: z.object({ phraseId: id, at: time, rating: z.enum(ratings), mode: range(0,6), level: score }),
  session: z.object({ start: time, end: time, duration: z.number().int().min(1).max(86400), type: z.enum(sessionTypes), creator: z.string().max(120).default(''), memo: text, materialId: id.optional() })
    .refine(item => item.end > item.start && item.duration <= Math.ceil((item.end-item.start)/1000), '学習時間を確認してください'),
  creator: z.object({ name: required, url: z.string().max(1500).default('') }),
  material: z.object({ title: required, ref: mediaRef, position: seconds.default(0), creator: z.string().max(120).default(''), genre: z.string().max(120).default(''), captions: z.enum(['未確認','あり','なし']).default('未確認'), difficulty: range(0,5).default(0) }),
  note: z.object({ title: required, content: text, tags: list }),
  prefs,
  plan: z.object({ date: z.iso.date(), checked: z.array(z.string().max(80)).max(20) }),
  usage: z.object({ at: time, appBytes: time }),
}
export type Kind = keyof typeof payload
export type Data<K extends Kind> = z.output<(typeof payload)[K]>
export type Draft<K extends Kind> = z.input<(typeof payload)[K]>
export type Entry<K extends Kind = Kind> = K extends Kind ? {
  id: string; kind: K; body: Data<K>; created: number; updated: number; deleted: boolean; base?: { revision: number; updated: number }
} : never
export type Row<K extends Kind = Kind> = Entry<K> & { revision: number }
const envelope = z.object({ id, kind: z.enum(Object.keys(payload) as [Kind, ...Kind[]]), body: z.unknown(), created: time, updated: time, deleted: z.boolean() })

export function validateEntry(value: unknown): Entry {
  const item = envelope.parse(value)
  if ((item.kind === 'prefs') !== (item.id === preferenceId)) throw new Error('設定の識別子が不正です')
  return { ...item, body: payload[item.kind].parse(item.body) } as Entry
}
export function entry<K extends Kind>(kind: K, body: Draft<K>, old?: Entry<K>, now = Date.now()): Entry<K> {
  const item = { id: old?.id ?? (kind === 'prefs' ? preferenceId : crypto.randomUUID()), kind, body, created: old?.created ?? now, updated: now, deleted: false }
  const validated = validateEntry(item) as Entry<K>
  if (old && 'revision' in old && typeof old.revision === 'number') validated.base = { revision: old.revision, updated: old.updated }
  return validated
}
export function ofKind<K extends Kind>(rows: Row[], kind: K, deleted = false): Row<K>[] {
  return rows.filter(row => row.kind === kind && row.deleted === deleted) as Row<K>[]
}
export const defaultPrefs = prefs.parse({})
export const creatorIdeas = ['Alban Knox', 'Nerissa Ravencroft', '海外の日常Vlog', '英語字幕付きVTuber切り抜き', '発音・リスニング解説動画']

export function safeLink(value: string): string | null {
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : null
  } catch { return null }
}
export function parseTimestamp(value: string): number | undefined {
  const input = value.trim()
  if (/^\d+(?:\.\d+)?s?$/.test(input)) return Number(input.replace(/s$/, ''))
  if (/^\d+(?::[0-5]\d){1,2}$/.test(input)) return input.split(':').reduce((total, part) => total * 60 + Number(part), 0)
  const hms = input.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/i)
  return hms && input ? Number(hms[1] || 0)*3600 + Number(hms[2] || 0)*60 + Number(hms[3] || 0) : undefined
}
export function parseYoutube(input: string): Data<'inbox'>['ref'] | null {
  const raw = input.trim()
  if (/^[\w-]{11}$/.test(raw)) return { video: raw, start: 0 }
  const safe = safeLink(raw)
  if (!safe) return null
  const url = new URL(safe)
  const segments = url.pathname.split('/').filter(Boolean)
  const host = url.hostname.toLowerCase()
  let video = ''
  if (host === 'youtu.be') video = segments[0] || ''
  else if (['youtube.com', 'www.youtube.com', 'm.youtube.com', 'www.youtube-nocookie.com'].includes(host)) {
    if (url.pathname === '/watch') video = url.searchParams.get('v') ?? ''
    else if (['shorts','live','embed','v'].includes(segments[0])) video = segments[1] || ''
  }
  const result = mediaRef.safeParse({ video, start: parseTimestamp(url.searchParams.get('t') ?? url.searchParams.get('start') ?? url.hash.replace(/^#t=/, '')) ?? 0 })
  return result.success ? result.data : null
}
export function youtubeUrl(ref: { video: string; start: number }) {
  return 'https://www.youtube.com/watch?v=' + ref.video + '&t=' + Math.floor(ref.start) + 's'
}
export function clock(seconds: number) {
  const s = Math.max(0, Math.floor(seconds))
  return [Math.floor(s / 60), String(s % 60).padStart(2, '0')].join(':')
}
const jpDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tokyo', year: 'numeric', month: '2-digit', day: '2-digit' })
export const dateKey = (at = Date.now()) => jpDate.format(at)
export const dayStart = (date: string) => Date.parse(date + 'T00:00:00+09:00')
export const shiftDate = (date: string, days: number) => dateKey(dayStart(date) + day * days)
export function goalFor(prefs: Data<'prefs'>, date = dateKey()) {
  return prefs.weekdays[new Date(dayStart(date) + 9*3600_000).getUTCDay()] || prefs.daily
}
export function ratioFor(prefs: Data<'prefs'>, date = dateKey()) {
  const month = Number(date.slice(5,7))
  return prefs.ratios[month === 12 ? 0 : Math.min(3, Math.max(1, month))]
}
export const isListening = (type: Data<'session'>['type']) => ['多聴','精聴','反復リスニング','復習'].includes(type)
export const isSpeaking = (type: Data<'session'>['type']) => ['発音','シャドーイング','スピーキング'].includes(type)
export function splitSession(start: number, end: number, type: Data<'session'>['type'], creator = '', memo = '', materialId?: string) {
  const chunks: Entry<'session'>[] = []
  let at = Math.floor(start / 1000) * 1000
  end = Math.floor(end / 1000) * 1000
  while (at < end) {
    const next = Math.min(end, dayStart(shiftDate(dateKey(at), 1)))
    const duration = Math.floor((next - at) / 1000)
    if (duration > 0) chunks.push(entry('session', { start: at, end: next, duration, type, creator, memo, materialId }))
    at = next
  }
  return chunks
}
