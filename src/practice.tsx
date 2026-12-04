import { useState } from 'react'
import { AudioLines, CheckCircle2, Eye, Headphones, Mic } from 'lucide-react'
import { useApp } from './context'
import { clock, detailFields, detailKeys, levels, modes, changes, ofKind, ratings } from './model'
import { applyRating, modeSkill, reviewInstruction, reviewQueue } from './review'
import { Recorder, Video, Voice } from './media'
import { Area, Button, Empty, Heading, Panel, Select } from './ui'

const ratingLabels = ['分からなかった','難しかった','分かった','簡単だった']
export function Review() {
  const app = useApp()
  const [mode,setMode] = useState(0)
  const [sound,setSound] = useState('')
  const [ids,setIds] = useState<string[]|null>(null)
  const [saved,setSaved] = useState(0)
  const [includeFuture,setIncludeFuture] = useState(false)
  const phrases = ofKind(app.rows,'phrase')
  const reviews = ofKind(app.rows,'review')
  const queue = ids ? [] : reviewQueue(phrases,reviews,mode,app.prefs.newLimit,sound)
  const row = ids ? phrases.find(p=>p.id===ids[0]) : undefined
  const selectMode = (value: string) => { setMode(Number(value));setIds(null);setSaved(0) }
  return <>
    <Panel className="form"><Heading title="復習モード" icon={AudioLines}/>
      <div className="grid-two">
        <Select label="練習の種類" value={String(mode)} onChange={selectMode} options={modes.map((label,i)=>[String(i),label])}/>
        {mode===5&&<Select label="音声変化" value={sound} onChange={v=>{setSound(v);setIds(null)}} options={['',...changes]}/>}
      </div>
      <p className="muted">{reviewInstruction(mode)}</p>
      {!ids&&<>
        <label className="check"><input type="checkbox" checked={includeFuture} onChange={e=>setIncludeFuture(e.target.checked)}/> 期日前のフレーズも練習する</label>
        <Button variant="primary" disabled={!queue.length && !(includeFuture&&phrases.length)} onClick={()=>{
          const extras=includeFuture ? phrases.filter(p=>p.body.lastReview>0 && !queue.some(q=>q.id===p.id) && (mode!==5 || (sound?p.body.changes.includes(sound):p.body.changes.length)) && (mode!==6||p.body.image||p.body.example||p.body.dialogue)).slice(0,20) : []
          setIds([...queue,...extras].map(item=>item.id));setSaved(0)
        }}><Headphones size={17}/> 復習を始める · {queue.length}件が対象</Button>
      </>}
    </Panel>
    {ids && row ? <ReviewCard key={row.id+':'+mode} row={row} mode={mode} remaining={ids.length} onDone={()=>{setIds(ids.slice(1));setSaved(saved+1)}} onSkip={()=>setIds(ids.slice(1))}/> :
    ids ? <Panel><Empty title={saved?`${saved}件の復習を記録しました`:'このセットの復習は終了しました'} icon={CheckCircle2}><Button onClick={()=>setIds(null)}>モードを選び直す</Button></Empty></Panel> :
    !queue.length && <Panel><Empty title="このモードの復習待ちはありません" icon={Headphones}><p>期日前の復習を選ぶか、動画から新しい表現を登録できます。</p><Button onClick={()=>app.go('library')}>ライブラリへ</Button></Empty></Panel>}
  </>
}
function ReviewCard({row,mode,remaining,onDone,onSkip}: {
  row: ReturnType<typeof ofKind<'phrase'>>[number]; mode:number; remaining:number; onDone:()=>void; onSkip:()=>void
}) {
  const app=useApp()
  const p=row.body
  const [show,setShow]=useState(false)
  const [source,setSource]=useState(0)
  const [skill,setSkill]=useState<number>(modeSkill[mode])
  const [method,setMethod]=useState('リピーティング')
  const [saving,setSaving]=useState(false)
  const speech=[2,3,6].includes(mode)
  return <Panel className="form review-card">
    <Heading title={`このセットの残り ${remaining}件`}><Button variant="quiet" onClick={onSkip}>あとで</Button></Heading>
    {[3,6].includes(mode) ? <div className="review-prompt">{p.image||p.scene||p.meaning||'この表現を使える場面を自分で設定してみましょう。'}
      {mode===6&&<Area label="自分が設定した別の場面（練習用）" placeholder="誰が、どんな場面で何を伝えたい？"/>}</div> :
      <div className="review-prompt"><Headphones size={26}/><span>{mode===1?'音から状況を思い浮かべる':'音に集中して聞く'}</span></div>}
    {((![3,6].includes(mode)) || show) && (p.refs.length>0 ? <>
      {p.refs.length>1&&<Select label="音声例" value={String(source)} onChange={v=>setSource(Number(v))} options={p.refs.map((ref,i)=>[String(i),`音声例 ${i+1} · ${clock(ref.start)}`])}/>}
      <Video source={p.refs[source]} online={app.online}/><details><summary>読み上げを使う</summary><div className="detail-body"><Voice text={p.expression}/></div></details>
    </> : <Voice text={p.expression}/>)}
    {mode===2&&<Select label="真似する方法" value={method} onChange={setMethod} options={['リピーティング','オーバーラッピング','シャドーイング']}/>}
    {speech&&<Recorder/>}
    {!show ? <Button variant="primary" onClick={()=>setShow(true)}><Eye size={17}/> 英文と意味を表示</Button> : <>
      <div className="answer"><span className="expression" lang="en">{p.expression}</span>{p.meaning&&<p>{p.meaning}</p>}
        <small>Lv. {p.level} · {levels[p.level]}</small>
        {(p.heard||p.causes.length>0)&&<p>聞こえた音 {p.heard} {p.causes.join(' / ')}</p>}
        {p.soundHypothesis&&<p>音声変化の仮説　{p.soundHypothesis}</p>}
        <details><summary>登録した詳しい情報</summary><dl className="detail-body">{detailKeys.filter(key=>!['meaning','heard','soundHypothesis'].includes(key)&&p[key]).map(key=><div key={key}><dt>{detailFields[key]}</dt><dd>{p[key]}</dd></div>)}</dl></details>
      </div>
      <Select label="評価する力" value={String(skill)} onChange={v=>setSkill(Number(v))} options={[[ '0','聞き取り'],['1','意味理解'],['2','発音'],['3','実際の使用']]}/>
      <div className="rating-grid">{ratings.map((rating,index)=><Button key={rating} disabled={saving} variant={rating==='Good'?'primary':'secondary'} onClick={async()=>{
        setSaving(true)
        if(await app.save(applyRating(row,rating,mode,Date.now(),skill as 0|1|2|3),'復習を記録しました'))onDone()
        else setSaving(false)
      }}><span>{rating}</span><small>{ratingLabels[index]}</small></Button>)}</div>
    </>}
  </Panel>
}
export function Speak() {
  const app=useApp()
  const rows=ofKind(app.rows,'phrase')
  const [id,setId]=useState('')
  const [text,setText]=useState('')
  const [reveal,setReveal]=useState(false)
  const phrase=rows.find(row=>row.id===id)?.body
  return <Panel className="form">
    <Heading title="録音して聞き比べる" icon={Mic}/>
    <Select label="登録したフレーズ" value={id} onChange={next=>{setId(next);setReveal(false)}} options={[[ '', '自由練習'],...rows.map(row=>[row.id,row.body.image||row.body.meaning||row.body.expression] as [string,string])]}/>
    {phrase ? <><p>{phrase.image||phrase.scene||phrase.meaning||'会話の場面を想像して、声に出してみましょう。'}</p>
      <Button onClick={()=>setReveal(!reveal)}>{reveal?'表現を隠す':'表現を表示'}</Button>
      {reveal&&<p className="expression" lang="en">{phrase.expression}</p>}
      {phrase.refs[0]&&<Video source={phrase.refs[0]} online={app.online}/>}</> : <Area label="練習する英語" lang="en" value={text} onChange={e=>setText(e.target.value)} placeholder="I was about to call you."/>}
    <Voice text={phrase?.expression||text}/>
    <Recorder key={id}/>
  </Panel>
}
