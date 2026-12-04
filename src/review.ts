import { dateKey, day, dayStart, entry, modes, shiftDate, type Data, type Row } from './model'
const intervals = [0,1,3,7,14,30,60]
export const modeSkill = [0,1,2,3,0,0,3] as const
export type Rating = Data<'review'>['rating']
export function applyRating(phrase: Row<'phrase'>, rating: Rating, mode: number, now = Date.now(), ratingSkill = modeSkill[mode]) {
  const old = phrase.body
  const skill = ratingSkill
  const scores = [...old.skills] as typeof old.skills
  const success = rating === 'Good' || rating === 'Easy'
  scores[skill] = Math.max(0, Math.min(4, scores[skill] + (success ? 1 : rating === 'Again' ? -1 : 0)))
  const today = dateKey(now)
  const firstSuccess = old.firstSuccess || (success ? now : 0)
  const spacedSuccesses = old.spacedSuccesses + (success && old.lastSuccessDay !== today ? 1 : 0)
  let level = 1
  if (scores[0] >= 1) level = 2
  if (level === 2 && scores[1] >= 1 && spacedSuccesses >= 2) level = 3
  if (level === 3 && scores[2] >= 2 && scores[3] >= 2 && spacedSuccesses >= 4 && now - firstSuccess >= 14 * day) level = 4
  if (rating === 'Again' && old.level === 0) level = 0
  const step = rating === 'Again' ? 0 : rating === 'Hard' ? Math.max(0, old.step - 1) : Math.min(6, old.step + (rating === 'Easy' && old.step > 0 ? 2 : 1))
  const delay = rating === 'Again' ? 10 * 60_000 : rating === 'Hard'
    ? Math.max(30 * 60_000, Math.min(3, intervals[step]) * day / 2)
    : Math.max(1, intervals[step]) * day
  return [
    entry('phrase', { ...old, level, skills: scores, step, due: now + delay, lastReview: now,
      successes: old.successes + Number(success), failures: old.failures + Number(rating === 'Again'),
      firstSuccess, spacedSuccesses, lastSuccessDay: success ? today : old.lastSuccessDay }, phrase, now),
    entry('review', { phraseId: phrase.id, at: now, mode, rating, level }, undefined, now),
  ]
}
export function reviewQueue(phrases: Row<'phrase'>[], reviews: Row<'review'>[], mode: number, newLimit: number, sound: string, now = Date.now(), random = Math.random) {
  const today = dateKey(now)
  const used = new Set<string>(), previous = new Set<string>()
  for (const item of reviews) {
    const date = dateKey(item.body.at)
    if (date === today) used.add(item.body.phraseId)
    else if (date < today) previous.add(item.body.phraseId)
  }
  const newDone = phrases.filter(item => used.has(item.id) && !previous.has(item.id)).length
  const eligible = phrases.filter(item => {
    const p = item.body
    if (mode === 5 && (sound ? !p.changes.includes(sound) : !p.changes.length)) return false
    if (mode === 6 && !p.example && !p.dialogue && !p.image) return false
    return true
  })
  const due = eligible.filter(item => item.body.lastReview && item.body.due <= now)
    .sort((a,b) => a.body.due - b.body.due || b.body.importance - a.body.importance)
  const fresh = eligible.filter(item => !item.body.lastReview).sort((a,b) => b.body.importance - a.body.importance)
    .slice(0, Math.max(0, newLimit - newDone))
  if (mode !== 4) return [...due, ...fresh]
  const soon = eligible.filter(item => item.body.lastReview && item.body.due > now && item.body.due < dayStart(shiftDate(dateKey(now), 8)))
    .sort((a,b) => a.body.due - b.body.due)
  return [due, fresh, soon.slice(0,20)].flatMap(group => group.map(row => ({ row, rank: random() })).sort((a,b) => a.rank - b.rank).map(item => item.row))
}
export function reviewInstruction(mode: number) {
  return [
    '音を聞いて、何と言っているかを頭の中で確かめましょう。',
    '音を聞いて、話し手の状況や気持ちを思い浮かべましょう。',
    '音源に重ねる、聞いた後に言う、少し遅れて追う。方法を選んで声に出しましょう。',
    '場面を思い浮かべて、声に出して反応しましょう。',
    '音を聞いてから場面を想像し、言えそうなら声に出しましょう。',
    '苦手な音に耳をすませて、聞こえたまとまりを確認しましょう。',
    '元の動画と違う場面を考え、同じ表現で反応しましょう。',
  ][mode] ?? modes[0]
}
