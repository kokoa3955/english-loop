import { PGlite } from '@electric-sql/pglite'
import { randomUUID } from 'node:crypto'
import { performance } from 'node:perf_hooks'
import { readFile } from 'node:fs/promises'

const pg = new PGlite()
const owner = '10000000-0000-4000-8000-000000000001'
await pg.exec(`
  create role anon; create role authenticated; create schema auth;
  create table auth.users (id uuid primary key);
  create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
  insert into auth.users values ('${owner}');
`)
await pg.exec(await readFile(new URL('../supabase/migrations/20261204000000_english_loop.sql',import.meta.url),'utf8'))
const expression = 'I was just about to head out when you called.'
const phrases = Array.from({length:20},()=>randomUUID())
const now = Date.UTC(2026,11,4)
let revision = 0
const bytes = new TextEncoder()
let exportBytes = 0, loaded = 0
for (const years of [1,3,5]) {
  for (let d=loaded; d<365*years; d++){
    const items = [], receipts = []
    const ts=now+d*86400000
    const ref={video:'aBcdE_12-34',start:123,end:129}
    for (const [kind,count] of [['phrase',4],['review',20],['session',2],['inbox',2]]) {
      for(let n=0;n<count;n++){
        const id=randomUUID()
        const body = kind==='phrase' ? {
          expression: expression+' '+d+' '+n, meaning:'電話が来たとき、ちょうど出かけるところだった。', simple:'I was going to leave very soon.',
          image:'玄関で靴を履いたところで電話が鳴る場面。', original:expression, example:'We were just about to leave.',
          dialogue:'Are you home?\nI was just about to head out.', heard:'was justa bout to', kana:'アイ ワズ ジャスタバウ トゥ', ipa:'/aɪ wəz dʒʌst əˈbaʊt tə/',
          refs:[ref], creator:'Everyday Vlog', tags:['日常','準備'], categories:['Phrase','Sound'], causes:['リンキング'], changes:['リンキング'],
          nuance:'直前だったことを自然に伝える。', register:'カジュアル', grammar:'be about to + 動詞の原形', similar:'I was going to leave.', soundHypothesis:'音のつながりの可能性。', memo:'',
          favorite:false, importance:2, level:3, skills:[3,2,1,1], due:ts+7*86400000, step:3, successes:5, failures:1, lastSuccessDay:'2026-12-04', spacedSuccesses:3, firstSuccess:ts,lastReview:ts
        } : kind==='review' ? {phraseId:phrases[n],at:ts+3600000,rating:n%5===0?'Again':'Good',mode:n%7,level:n%5} :
          kind==='session' ? {start:ts,end:ts+1800000,duration:1800,type:n?'発音':'精聴',creator:'Everyday Vlog',memo:''} :
          {ref,memo:'聞き取れなかった音をもう一度聞く。',categories:['Sound']}
        const item={id,kind,body,created:ts,updated:ts,deleted:kind==='inbox'&&n===0,revision:++revision}
        exportBytes+=bytes.encode(JSON.stringify(item)).length+1
        items.push(item)
        receipts.push({operation:randomUUID(),id,revision})
      }
    }
    await pg.query(`insert into public.el_entries (owner,id,kind,body,created,updated,deleted,revision)
      select $1,id,kind,body,created,updated,deleted,revision from jsonb_to_recordset($2::jsonb)
      as entries(id uuid,kind text,body jsonb,created bigint,updated bigint,deleted boolean,revision bigint)`,[owner, JSON.stringify(items)])
    await pg.query(`insert into public.el_receipts select $1,operation,id,revision
      from jsonb_to_recordset($2::jsonb) as receipt(operation uuid,id uuid,revision bigint)`,[owner,JSON.stringify(receipts)])
  }
  loaded = 365*years
  const measurements = []
  for(let n=0;n<15;n++) {
    const start=performance.now()
    await pg.query('select * from public.el_entries where owner=$1 and revision>$2 order by revision limit 200',[owner,Math.max(0,revision-220+n)])
    measurements.push(performance.now()-start)
  }
  measurements.sort((a,b)=>a-b)
  const result=await pg.query(`select pg_total_relation_size('public.el_entries')+pg_total_relation_size('public.el_receipts') as bytes`)
  console.log(JSON.stringify({years,records:revision,dbMB:Number(result.rows[0].bytes)/1e6,exportMB:exportBytes/1e6,deltaMedianMs:Math.round(100*measurements[7])/100}))
}
await pg.close()
