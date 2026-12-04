import { dateKey, goalFor, isListening, isSpeaking, ofKind, shiftDate, type Data, type Row } from './model'
export function summarize(rows: Row[], date = dateKey()) {
  const sessions = ofKind(rows, 'session')
  const reviews = ofKind(rows, 'review')
  const phrases = ofKind(rows, 'phrase')
  const today = sessions.filter(row => dateKey(row.body.start) === date)
  const sum = (selector: (value: Data<'session'>['type']) => boolean = () => true) =>
    today.reduce((total, row) => total + (selector(row.body.type) ? row.body.duration : 0), 0)
  const daily = bucket(sessions.map(row => [dateKey(row.body.start), row.body.duration]))
  const reviewDays = new Set(reviews.map(row => dateKey(row.body.at)))
  const days = new Set([...daily.keys(), ...reviewDays])
  let streak = 0
  let cursor = days.has(date) ? date : shiftDate(date, -1)
  while (days.has(cursor)) { streak++; cursor = shiftDate(cursor, -1) }
  return {
    sessions, reviews, phrases, daily, streak, total: sum(), listening: sum(isListening), speaking: sum(isSpeaking),
    inbox: ofKind(rows,'inbox').length,
    due: phrases.filter(row => row.body.due <= Date.now()).length,
    todayReviews: reviews.filter(row => dateKey(row.body.at) === date).length,
    newToday: phrases.filter(row => dateKey(row.created) === date).length,
    mastered: phrases.filter(row => row.body.level === 4).length,
    recent: ofKind(rows, 'material').sort((a,b) => b.updated - a.updated).slice(0,3),
    levels: [0,1,2,3,4].map(level => phrases.filter(row => row.body.level === level).length),
  }
}
export function bucket(items: [string, number][]) {
  const totals = new Map<string, number>()
  for (const [key, value] of items) totals.set(key, (totals.get(key) ?? 0) + value)
  return totals
}
export function periodStats(rows: Row[], days: number, date = dateKey()) {
  const since = days ? shiftDate(date, 1-days) : ''
  const inPeriod = (at: number) => dateKey(at) >= since && dateKey(at) <= date
  const summary = summarize(rows, date)
  const sessions = summary.sessions.filter(row => inPeriod(row.body.start))
  const reviews = summary.reviews.filter(row => inPeriod(row.body.at))
  const total = sessions.reduce((sum,r) => sum+r.body.duration, 0)
  const listening = sessions.reduce((sum,r) => sum+(isListening(r.body.type) ? r.body.duration : 0), 0)
  const speaking = sessions.reduce((sum,r) => sum+(isSpeaking(r.body.type) ? r.body.duration : 0), 0)
  const newPhrases = summary.phrases.filter(row => inPeriod(row.created))
  const phraseById = new Map(summary.phrases.map(row => [row.id,row]))
  return {
    ...summary, total, listening, speaking, newPhrases, periodReviews: reviews,
    success: reviews.length ? Math.round(100 * reviews.filter(r => ['Good','Easy'].includes(r.body.rating)).length / reviews.length) : null,
    byCreator: bucket(sessions.filter(r => r.body.creator).map(r => [r.body.creator, r.body.duration])),
    phrasesByCreator: bucket(newPhrases.filter(r => r.body.creator).map(r => [r.body.creator, 1])),
    causes: bucket(newPhrases.flatMap(r => r.body.causes.map(label => [label, 1]))),
    sounds: bucket(newPhrases.flatMap(r => r.body.changes.map(label => [label, 1]))),
    weak: bucket(reviews.filter(r => r.body.rating === 'Again').flatMap(r => {
      const phrase = phraseById.get(r.body.phraseId)
      return phrase ? [[phrase.body.expression, 1]] : []
    })),
  }
}
export function goalProgress(seconds: number, prefs: Data<'prefs'>, date = dateKey()) {
  return Math.round(seconds * 100 / (goalFor(prefs,date)*60))
}
export function minutes(seconds: number) {
  return seconds < 60 && seconds > 0 ? `${seconds}秒` : `${Math.floor(seconds / 60).toLocaleString('ja-JP')}分`
}
