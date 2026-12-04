import 'fake-indexeddb/auto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { backupOf, planImport, readBackup, readCSV, toCSV } from '../src/backup'
import { dateKey, day, entry, parseYoutube, splitSession, type Entry, type Row } from '../src/model'
import { applyRating, reviewQueue } from '../src/review'
import { db, saveEntries, synchronize, useConflict, type Transport } from '../src/store'
import { a,b,postgres } from './db-fixture'
let pg: Awaited<ReturnType<typeof postgres>>
const sample = (value = 'I was about to…') => entry('phrase',{expression:value,meaning:'〜するところだった'})
const localRow = (value:Entry<'phrase'>):Row<'phrase'> => ({...value,revision:0})
beforeAll(async()=>{pg=await postgres()})
afterAll(async()=>{await pg?.close();db.close()})

const use = async (owner:string) => {
  await pg.exec(`reset role; select set_config('request.jwt.claim.sub', '${owner}', false); set role authenticated;`)
}
function transport(owner:string):Transport {
  return {
    async push(operations) {
      await use(owner)
      const result=await pg.query<{result:Awaited<ReturnType<Transport['push']>>}>('select public.el_push($1::jsonb) as result',[JSON.stringify(operations)])
      return result.rows[0].result
    },
    async pull(revision) {
      await use(owner)
      const result=await pg.query('select id, kind, body, created, updated, deleted, revision from public.el_entries where revision > $1 order by revision limit 200',[revision])
      return result.rows
    },
  }
}

describe('教材と復習',()=>{
  it('標準、短縮、Shorts、ライブとタイムスタンプを読む',()=>{
    const id='aBcdE_12-34'
    for(const url of [
      `https://www.youtube.com/watch?v=${id}&t=1m24s`, `https://youtu.be/${id}?t=84s`,
      `https://youtube.com/shorts/${id}?start=84`, `https://www.youtube.com/live/${id}#t=84`,
    ])expect(parseYoutube(url)).toEqual({video:id,start:84})
    expect(parseYoutube(`https://youtube.com.example/watch?v=${id}`)).toBeNull()
    expect(parseYoutube(`http://www.youtube.com/watch?v=${id}`)).toBeNull()
  })
  it('段階・復習間隔・習得条件を独立に計算する',()=>{
    const now=Date.parse('2026-12-04T08:00:00+09:00')
    let p=localRow(sample())
    const rate=(rating:'Good'|'Again',mode:number,at:number)=>{
      const [next,history]=applyRating(p,rating,mode,at)
      expect(history.kind).toBe('review')
      p=localRow(next as Entry<'phrase'>)
    }
    rate('Good',0,now)
    expect(p.body.level).toBe(2)
    expect(p.body.due).toBe(now+day)
    rate('Good',1,now+day)
    expect(p.body.level).toBe(3)
    expect(p.body.due).toBe(now+4*day)
    rate('Good',2,now+3*day);rate('Good',2,now+7*day);rate('Good',3,now+10*day);rate('Good',3,now+14*day)
    expect(p.body.level).toBe(4)
    rate('Again',0,now+15*day)
    expect(p.body.level).toBe(1)
    expect(p.body.due).toBe(now+15*day+600000)
    expect(reviewQueue([localRow(sample('new'))],[],0,0,'')).toHaveLength(0)
  })
  it('日付をまたぐ時間をJSTの2日に記録する',()=>{
    const time=Date.parse('2026-12-04T23:59:10+09:00')
    const records=splitSession(time,time+90_000,'多聴')
    expect(records.map(item=>[dateKey(item.body.start),item.body.duration])).toEqual([['2026-12-04',50],['2026-12-05',40]])
  })
})
describe('バックアップ',()=>{
  it('JSONとCSVを往復できる',()=>{
    const row=localRow(entry('phrase',{expression:'=Test',meaning:'改行\n"引用"',refs:[{video:'aBcdE_12-34',start:3,end:5}],categories:['Sound','Phrase']}))
    expect(readBackup(JSON.stringify(backupOf([row])))).toEqual([expect.objectContaining({body:row.body})])
    const [csv]=readCSV(toCSV([row]))
    expect(csv.body.expression).toBe(row.body.expression)
    expect(csv.body.meaning).toBe(row.body.meaning)
    expect(csv.body.refs).toEqual(row.body.refs)
    expect(csv.body.categories).toEqual(row.body.categories)
  })
  it('不正な版・重複ID・壊れたCSVを拒否する',()=>{
    const valid=backupOf([localRow(sample())])
    expect(()=>readBackup(JSON.stringify({...valid,version:9}))).toThrow()
    expect(()=>readBackup(JSON.stringify({...valid,records:[...valid.records,...valid.records]}))).toThrow()
    expect(()=>readCSV('expression,meaning\n"broken,x')).toThrow()
  })
  it('マージの重複を抑え、全置換では削除として保持する',()=>{
    const old=localRow(sample('same'))
    expect(planImport([sample(' SAME ')],[old],false).skipped).toBe(1)
    expect(planImport([],[old],true).changed[0].deleted).toBe(true)
  })
})
describe('オフライン同期とDBアクセス',()=>{
  it('応答消失後の再送、別端末復元、競合、削除保護、RLSを通す',async()=>{
    const server=transport(a)
    const item=sample('shared phrase')
    const history=entry('review',{phraseId:item.id,at:Date.now(),rating:'Good',mode:0,level:2})
    const prefs=entry('prefs',{daily:47})
    const session=entry('session',{start:1000,end:4000,duration:3,type:'精聴'})
    await saveEntries('device1',[item,history,prefs,session])
    expect(await db.queue.where('scope').equals('device1').count()).toBe(4)
    await expect(synchronize('device1',{...server,push:async batch=>{
      await server.push(batch);throw Error('失われた応答')
    }})).rejects.toThrow('失われた応答')
    await synchronize('device1',server)
    expect(await db.queue.where('scope').equals('device1').count()).toBe(0)
    await synchronize('device2',server)
    const first=(await db.rows.get(['device1',item.id]))!.row as Row<'phrase'>
    const stale=(await db.rows.get(['device2',item.id]))!.row as Row<'phrase'>
    expect(stale.body.expression).toBe('shared phrase')
    expect((await db.rows.where('scope').equals('device2').toArray()).map(v=>v.row.kind).sort()).toEqual(['phrase','prefs','review','session'])
    await saveEntries('device1',[{...first,deleted:true,updated:Date.now()}])
    await synchronize('device1',server)
    await saveEntries('device2',[entry('phrase',{...stale.body,meaning:'古い端末で編集'},stale)])
    await synchronize('device2',server)
    expect((await db.conflicts.get(['device2',item.id]))?.remote?.deleted).toBe(true)
    await useConflict('device2',item.id,false)
    expect((await db.rows.get(['device2',item.id]))?.row.deleted).toBe(true)
    expect((await server.pull(0)).length).toBe(4)
    await synchronize('device3',transport(b))
    expect(await db.rows.where('scope').equals('device3').count()).toBe(0)
    await expect(pg.query('update public.el_entries set deleted=false')).rejects.toThrow(/permission denied/)
    await expect(pg.query('delete from public.el_entries')).rejects.toThrow(/permission denied/)
    await expect(pg.query('insert into public.el_entries(owner,id,kind,body,created,updated,revision) values ($1,$2,\'phrase\',\'{}\',0,0,12)',[a,item.id])).rejects.toThrow(/permission denied/)
  })
  it('複数回変更がある場合も差分のページ送りで取りこぼさない',async()=>{
    const server=transport(b)
    const records=Array.from({length:245},(_,i)=>sample('page '+i))
    await saveEntries('page-a',records)
    await synchronize('page-a',server)
    await synchronize('page-b',server)
    expect(await db.rows.where('scope').equals('page-b').count()).toBe(245)
    expect(await db.queue.where('scope').equals('page-a').count()).toBe(0)
  })
})
