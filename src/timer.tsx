import { useEffect, useRef, useState } from 'react'
import { Clock3, Pause, Play, Square, Trash2 } from 'lucide-react'
import { useApp } from './context'
import { clock, dateKey, entry, ofKind, sessionTypes, splitSession, type Data, type Row } from './model'
import { minutes } from './analysis'
import { Button, Empty, Field, Flash, Heading, IconButton, Panel, Select } from './ui'
type Type = Data<'session'>['type']
type State = { current: number; clips: [number,number][]; type: Type; creator:string; nonce: string }
const keyFor=(scope:string)=>'english-loop-timer:'+scope
const read=(scope:string):State|null=>{try{return JSON.parse(localStorage.getItem(keyFor(scope))||'null')}catch{return null}}
export function Timer({onActive}:{onActive:(active:boolean)=>void}) {
  const app=useApp()
  const [value,setValue]=useState<State|null>(()=>read(app.scope))
  const [type,setType]=useState<Type>('多聴')
  const [creator,setCreator]=useState('')
  const [now,setNow]=useState(Date.now())
  const [busy,setBusy]=useState(false)
  const key=keyFor(app.scope)
  const cap=(from:number,to:number)=>Math.min(to,from+86400_000)
  const elapsed=(state:State,t:number)=>state.clips.reduce((sum,[a,b])=>sum+b-a,0)+(state.current?cap(state.current,t)-state.current:0)
  const manualRef=useRef<HTMLDetailsElement>(null)
  useEffect(()=>{
    onActive(Boolean(value?.current))
    return ()=>onActive(false)
  },[value,onActive])
  useEffect(()=>{
    const timer=window.setInterval(()=>setNow(Date.now()),250)
    const changed=(e:StorageEvent)=>{if(e.key===key)setValue(read(app.scope))}
    window.addEventListener('storage',changed)
    return ()=>{clearInterval(timer);window.removeEventListener('storage',changed)}
  },[key,app.scope])
  const mutate=async(action:'toggle'|'end')=>{
    setBusy(true)
    const execute=async()=>{
      const old=read(app.scope)
      const at=Date.now()
      if(old?.nonce!==value?.nonce||old?.current!==value?.current){setValue(old);return}
      const clips=old?.current?[...old.clips,[old.current,cap(old.current,at)] as [number,number]]:old?.clips??[]
      if(action==='end'&&old){
        const group=new Map<string,Row<'session'>>()
        for(const [start,end] of clips)for(const item of splitSession(start,end,old.type,old.creator)){
          const date=dateKey(item.body.start), prev=group.get(date)
          group.set(date,{...item,id:prev?.id??item.id,revision:0,body:{...item.body,start:prev?.body.start??item.body.start,duration:(prev?.body.duration??0)+item.body.duration}})
        }
        const records=[...group.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([,item],i)=>({...item,id:old.nonce.slice(0,-4)+i.toString(16).padStart(4,'0')}))
        if(records.length && !await app.save(records,'学習時間を記録しました'))return
        localStorage.removeItem(key);setValue(null);return
      }
      const next:State=old?{...old,current:old.current?0:at,clips}:{current:at,clips:[],type,creator,nonce:crypto.randomUUID()}
      localStorage.setItem(key,JSON.stringify(next));setValue(next);setNow(at)
    }
    try { if(navigator.locks)await navigator.locks.request(key,execute);else await execute() }
    finally{setBusy(false)}
  }
  return <>
    <Panel className="form"><Heading title="学習タイマー" icon={Clock3}/>
      <div className="timer-display tabular">{clock(Math.floor(value?elapsed(value,now)/1000:0))}</div>
      {!value&&<div className="grid-two"><Select label="学習の種類" value={type} onChange={v=>setType(v as Type)} options={sessionTypes}/><Field label="配信者・話者（任意）" value={creator} maxLength={120} onChange={e=>setCreator(e.target.value)}/></div>}
      {value&&<small>{value.type} · {value.current?'計測中':'一時停止中'}</small>}
      <div className="actions">
        <Button variant="primary" disabled={busy} onClick={()=>void mutate('toggle')}>{value?.current?<Pause size={17}/>:<Play size={17}/>} {value?.current?'一時停止':value?'再開':'計測を開始'}</Button>
        {value&&<Button disabled={busy} onClick={()=>void mutate('end')}><Square size={16}/> 終了して保存</Button>}
      </div>
      <small>タイマーは画面を閉じても時刻差で計算します。中断時は一時停止してください。</small>
      <details ref={manualRef}><summary>手動で記録する</summary><div className="detail-body"><SessionForm done={()=>{if(manualRef.current)manualRef.current.open=false}}/></div></details>
    </Panel>
  </>
}
export function SessionHistory() {
  const app=useApp()
  const rows=ofKind(app.rows,'session').sort((a,b)=>b.body.start-a.body.start)
  const [limit,setLimit]=useState(25)
  return <Panel><Heading title="学習履歴"/>
    {rows.length?<div className="item-list">{rows.slice(0,limit).map(row=><article className="list-item" key={row.id}>
      <div className="item-text"><strong>{row.body.type} · {minutes(row.body.duration)}</strong><small>{dateKey(row.body.start)} {row.body.creator}</small></div>
      <Button onClick={()=>app.modal('学習履歴を編集',<SessionForm row={row} done={app.close}/>)}>編集</Button>
      <IconButton icon={Trash2} label="履歴を削除" onClick={()=>void app.remove(row)}/>
    </article>)}</div>:<Empty title="学習履歴はまだありません" icon={Clock3}/>}
    {rows.length>limit&&<Button onClick={()=>setLimit(limit+25)}>もっと見る</Button>}
  </Panel>
}
function SessionForm({row,done}:{row?:Row<'session'>;done:()=>void}) {
  const app=useApp()
  const [type,setType]=useState<Type>(row?.body.type??'多聴')
  const originalDuration=String(row?Math.max(1,Math.round(row.body.duration/60)):15)
  const originalDate=row?dateKey(row.body.start):dateKey()
  const originalTime=row?new Intl.DateTimeFormat('en-GB',{hour:'2-digit',minute:'2-digit',hourCycle:'h23',timeZone:'Asia/Tokyo'}).format(row.body.start):'12:00'
  const [duration,setDuration]=useState(originalDuration)
  const [date,setDate]=useState(originalDate)
  const [time,setTime]=useState(originalTime)
  const [creator,setCreator]=useState(row?.body.creator??'')
  const [error,fail]=useState('')
  return <form className="form" onSubmit={async e=>{
    e.preventDefault()
    const sameStart=row&&originalDate===date&&originalTime===time
    const sameDuration=row&&originalDuration===duration
    const start=sameStart?row.body.start:Date.parse(date+'T'+time+':00+09:00')
    const end=start+(sameDuration?row.body.end-row.body.start:Number(duration)*60000)
    if(!Number.isFinite(start)||end<=start||!Number.isInteger(Number(duration))||Number(duration)>1440){fail('日時と学習時間を確認してください');return}
    const items=sameStart&&sameDuration ? [entry('session',{...row.body,creator,type},row)] :
      splitSession(start, sameDuration ? start + row.body.duration*1000 : end,type,creator,row?.body.memo,row?.body.materialId)
    if(await app.save(items.map((item,i)=>i===0&&row?entry('session',item.body,row):item),'学習時間を保存しました'))done()
  }}>
    <div className="grid-two"><Field label="日付（日本時間）" type="date" value={date} onChange={e=>setDate(e.target.value)} required/><Field label="開始時刻" type="time" value={time} onChange={e=>setTime(e.target.value)} required/>
    <Field label="学習時間（分）" type="number" min={1} max={1440} required value={duration} onChange={e=>setDuration(e.target.value)}/>
    <Select label="学習の種類" value={type} onChange={v=>setType(v as Type)} options={sessionTypes}/></div>
    <Field label="配信者・話者（任意）" value={creator} maxLength={120} onChange={e=>setCreator(e.target.value)}/>
    {error&&<Flash error>{error}</Flash>}<Button type="submit" variant="primary">学習時間を保存</Button>
  </form>
}
