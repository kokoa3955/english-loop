import { useMemo, useState } from 'react'
import { AudioLines, BookOpen, CalendarDays, Check, Clock3, Flame, Headphones, Mic, Play, Plus, RotateCcw } from 'lucide-react'
import { useApp } from './context'
import { dateKey, day, dayStart, entry, goalFor, levels, ofKind, ratioFor, shiftDate, youtubeUrl, type Data } from './model'
import { goalProgress, minutes, periodStats, summarize } from './analysis'
import { Button, Empty, Field, Heading, Panel, Progress, Select } from './ui'
import { SessionHistory } from './timer'

const weekdayFormat = new Intl.DateTimeFormat('ja-JP',{weekday:'short',timeZone:'Asia/Tokyo'})
const weekday = (date: string) => weekdayFormat.format(dayStart(date))
const wave = [8,12,19,28,47,36,59,44,68,98,66,49,84,111,143,176,150,122,94,126,151,115,94,121,92,62,83,56,34,47,32,21,14,9]
function Wave() {
  return <div className="hero-art" aria-hidden="true"><div className="wave-ring"/><div className="wave-ring second"/><div className="wave-ring third"/>
    <div className="wave">{wave.map((h,i)=><i key={i} style={{height:h+'px',opacity:.37+h/280}}/>)}</div></div>
}
function Chart({ dates, totals, goal }: { dates: string[]; totals: Map<string,number>; goal?: (date:string)=>number }) {
  const peak=Math.max(1,...dates.map(date=>Math.max(totals.get(date)??0,goal?.(date)??0)))
  return <div className="chart" style={{gridTemplateColumns:`repeat(${dates.length},minmax(0,1fr))`}}>
    {dates.map(date=>{
      const n=totals.get(date)??0
      const h=Math.max(2,100*n/peak)
      return <div key={date} className={'chart-day'+(date===dateKey()?' today':'')} title={date+' · '+minutes(n)}>
        <div className="chart-bar-space"><div className="chart-bar" style={{height:h+'%'}}/></div>
        {dates.length<=7 && <small>{weekday(date)}</small>}
      </div>
    })}
  </div>
}
const taskLabels={review:'音声で復習',inbox:'気になる音を分析',listen:'好きな動画でリスニング',speak:'声に出して練習'} as const
function Tasks({date, preview=false}:{date:string;preview?:boolean}) {
  const app=useApp()
  const plan=ofKind(app.rows,'plan').find(row=>row.body.date===date)
  const s=summarize(app.rows,date)
  const tasks = (['review','inbox','listen','speak'] as const).slice(0,preview?3:4)
  const ratio=ratioFor(app.prefs,date)
  const goal=goalFor(app.prefs,date)
  const numbers={review:`復習待ち ${s.due}件`,inbox:`未分析 ${s.inbox}件`,listen:`${Math.round(goal*ratio/100)}分の目安`,speak:`${goal-Math.round(goal*ratio/100)}分の目安`}
  const icons = {review:RotateCcw,inbox:BookOpen,listen:Headphones,speak:Mic}
  return <div className="task-list">{tasks.map(task=>{
    const Icon=icons[task]
    const checked=plan?.body.checked.includes(task)??false
    return <div key={task} className="task">
      <button className={'task-check '+(checked?'checked':'')} type="button" aria-pressed={checked} aria-label={taskLabels[task]+'を完了'} onClick={()=>void app.save([entry('plan',{date,checked:checked?(plan?.body.checked??[]).filter(key=>key!==task):[...(plan?.body.checked??[]),task]},plan)])}>{checked?<Check size={17}/>:<Icon size={17}/>}</button>
      <button className="task-label" type="button" onClick={()=>app.go(task)}><strong>{taskLabels[task]}</strong><small>{numbers[task]}</small></button>
    </div>
  })}</div>
}
export function Home() {
  const app=useApp()
  const s=useMemo(()=>summarize(app.rows),[app.rows])
  const date=dateKey()
  const ratio=ratioFor(app.prefs,date)
  const goal=goalFor(app.prefs,date)
  const left=Math.max(0,Math.round((dayStart(app.prefs.goal)-dayStart(date))/day))
  const dates=Array.from({length:7},(_,i)=>shiftDate(date,i-6))
  return <>
    <div className="home-lead">
      <section className="hero"><Wave/><div className="hero-content">
        <span className="hero-kicker"><Headphones size={17}/> リスニング {ratio}% · スピーキング {100-ratio}%</span>
        <h2>好きな動画から、<br/>英語をひとつ。</h2>
        <p>耳に残った表現を集めて、音で復習しよう。</p>
        <Button variant="primary" onClick={()=>app.go('listen')}><Play size={16} fill="currentColor"/> 動画で学習する</Button>
      </div></section>
      <Panel className="today-tasks"><Heading title="今日のタスク"><Button variant="quiet" onClick={()=>app.go('planner')}>計画を見る</Button></Heading>
        <Tasks date={date} preview/>
        <div className="goal-line"><span>今日の目標</span><strong>{minutes(s.total)} / {goal}分</strong></div>
        <Progress value={goalProgress(s.total,app.prefs,date)} label="今日の学習目標の達成率"/>
      </Panel>
    </div>
    <div className="metric-grid">
      <Metric icon={Clock3} label="今日の学習時間" value={minutes(s.total)} detail={`リスニング ${minutes(s.listening)} / 発話 ${minutes(s.speaking)}`}/>
      <Metric icon={RotateCcw} label="今日の復習" value={s.todayReviews+'件'} detail={`復習待ち ${s.due}件`}/>
      <Metric icon={BookOpen} label="登録フレーズ" value={s.phrases.length+'件'} detail={`今日 +${s.newToday} · 習得済み ${s.mastered}件`}/>
      <Metric icon={Flame} label="連続学習" value={s.streak+'日'} detail={`目標日まで ${left}日`}/>
    </div>
    <div className="home-secondary">
      <Panel><Heading title="直近7日間の学習"><Button variant="quiet" onClick={()=>app.go('stats')}>分析を見る</Button></Heading>
        <Chart dates={dates} totals={s.daily} goal={d=>goalFor(app.prefs,d)*60}/>
      </Panel>
      <Panel><Heading title="最近の教材"><Button variant="quiet" onClick={()=>app.go('materials')}>教材一覧</Button></Heading>
        {s.recent.length?<div className="item-list">{s.recent.map(row=><button key={row.id} type="button" className="material-line" onClick={()=>app.go('listen',youtubeUrl({...row.body.ref,start:row.body.position}))}><Play size={16}/><span>{row.body.title}</span></button>)}</div> :
          <Empty title="教材はまだありません" icon={Headphones}><Button onClick={()=>app.go('materials')}><Plus size={16}/> 教材を追加</Button></Empty>}
      </Panel>
    </div>
    <Panel><Heading title="習熟度の分布"/><LevelBars counts={s.levels}/></Panel>
  </>
}
function Metric({icon:Icon,label,value,detail}:{icon:typeof Clock3;label:string;value:string;detail:string}) {
  return <Panel className="metric"><span className="icon-tile"><Icon size={18}/></span><div className="metric-body">
    <small>{label}</small><strong className="tabular">{value}</strong><small>{detail}</small></div></Panel>
}
function LevelBars({counts}:{counts:number[]}) {
  const total=Math.max(1,counts.reduce((a,b)=>a+b,0))
  return <div className="stat-list">{levels.map((level,i)=><div className="stat-row" key={level}><span>Lv.{i}　{level}</span><Progress value={100*counts[i]/total} label={level}/><strong>{counts[i]}件</strong></div>)}</div>
}
export function Planner() {
  const app=useApp()
  const today=dateKey()
  const [date,setDate]=useState(today)
  const [prefs,setPrefs]=useState(app.prefs)
  const s=summarize(app.rows,date)
  const goal=goalFor(app.prefs,date), ratio=ratioFor(app.prefs,date), listen=Math.round(goal*ratio/100)
  const first=date.slice(0,7)+'-01'
  const days=Array.from({length:42},(_,i)=>shiftDate(first,i-new Date(dayStart(first)+9*3600_000).getUTCDay()))
  return <>
    <div className="home-secondary">
      <Panel className="form"><Heading title="学習カレンダー" icon={CalendarDays}/><Field label="表示日" value={date} type="date" onChange={e=>e.target.value&&setDate(e.target.value)}/>
      <div className="heatmap">{days.map(d=><button key={d} type="button" aria-pressed={d===date} aria-label={d+' '+minutes(s.daily.get(d)??0)} className={(d.startsWith(date.slice(0,7))?'':'dim ')+(s.daily.get(d)?'studied':'')} onClick={()=>setDate(d)}>{Number(d.slice(-2))}</button>)}</div>
      <details><summary>この日からの7日間の目標</summary><ul className="detail-body">{Array.from({length:7},(_,i)=>shiftDate(date,i)).map(d=><li key={d}>{d} · {goalFor(app.prefs,d)}分（リスニング{ratioFor(app.prefs,d)}%）</li>)}</ul></details></Panel>
      <Panel className="form"><Heading title={date===today?'今日の計画':date+'の計画'}/><p>{listen}分リスニング · {goal-listen}分スピーキング</p>
        <Tasks date={date}/><p>新規 {s.newToday}/{app.prefs.newGoal}件 · 復習 {s.todayReviews}/{app.prefs.reviewGoal}件</p>
        {(s.listening+s.speaking>0)&&<small>{s.speaking/(s.listening+s.speaking)<(100-ratio)/100 ? '最近の配分に合わせて、この日は短い発話練習を一つ足せます。':'この日の記録ではスピーキングの比率が目安に届いています。'}</small>}
      </Panel>
    </div>
    <Panel><Heading title="学習目標を設定"/><form className="form" onSubmit={async e=>{e.preventDefault();await app.settings({daily:prefs.daily,goal:prefs.goal,newGoal:prefs.newGoal,reviewGoal:prefs.reviewGoal,newLimit:prefs.newLimit,weekdays:prefs.weekdays,ratios:prefs.ratios,reminder:prefs.reminder})}}>
      <div className="grid-three"><NumberField label="1日の目標（分）" min={1} max={720} value={prefs.daily} set={daily=>setPrefs({...prefs,daily})}/>
      <Field label="目標日" type="date" value={prefs.goal} required onChange={e=>setPrefs({...prefs,goal:e.target.value})}/>
      <Field label="学習リマインダー（画面内）" type="time" value={prefs.reminder} onChange={e=>setPrefs({...prefs,reminder:e.target.value})}/>
      <NumberField label="新規フレーズ目標" min={0} max={100} value={prefs.newGoal} set={newGoal=>setPrefs({...prefs,newGoal})}/>
      <NumberField label="復習目標" min={0} max={200} value={prefs.reviewGoal} set={reviewGoal=>setPrefs({...prefs,reviewGoal})}/>
      <NumberField label="1日の新規復習上限" min={0} max={200} value={prefs.newLimit} set={newLimit=>setPrefs({...prefs,newLimit})}/></div>
      <details><summary>曜日・月ごとの配分</summary><div className="detail-body form"><small>曜日を0分にすると、1日の共通目標を使います。4〜11月も3月の比率を使います。</small>
        <div className="grid-three">{['日','月','火','水','木','金','土'].map((label,i)=><NumberField key={label} label={label+'曜日の目標（分）'} min={0} max={720} value={prefs.weekdays[i]} set={value=>setPrefs({...prefs,weekdays:prefs.weekdays.map((n,k)=>k===i?value:n)})}/>)}</div>
        <div className="grid-two">{['12月','1月','2月','3月'].map((label,i)=><NumberField key={label} label={label+'のリスニング (%)'} min={0} max={100} value={prefs.ratios[i]} set={value=>setPrefs({...prefs,ratios:prefs.ratios.map((n,k)=>k===i?value:n)})}/>)}</div>
      </div></details><Button variant="primary" type="submit">学習目標を保存</Button>
    </form></Panel>
    <SessionHistory/>
  </>
}
function NumberField({label,min,max,value,set}:{label:string;min:number;max:number;value:number;set:(v:number)=>void}) {
  return <Field label={label} type="number" min={min} max={max} value={value} required onChange={e=>set(Number.parseInt(e.target.value || '0',10))}/>
}
export function Stats() {
  const app=useApp()
  const [days,setDays]=useState(7)
  const s=useMemo(()=>periodStats(app.rows,days),[app.rows,days])
  const today=dateKey()
  const dates = Array.from({length:days===1?1:days===7?7:30},(_,i)=>shiftDate(today,i-(days===1?0:days===7?6:29)))
  const max=Math.max(1,s.listening+s.speaking)
  const ratio=Math.round(100*s.listening/max)
  const reviewDates=[...new Set(s.periodReviews.map(r=>dateKey(r.body.at)))].slice(-30)
  const avgLevels=new Map(reviewDates.map(date=>{
    const levels=s.periodReviews.filter(r=>dateKey(r.body.at)===date)
    return [date,levels.reduce((a,b)=>a+b.body.level,0)/levels.length]
  }))
  return <>
    <Panel><Heading title="集計期間"><Select label="期間" value={String(days)} onChange={v=>setDays(parseInt(v,10))} options={[[ '1','今日'],['7','直近7日'],['30','直近30日'],['0','全期間']]}/></Heading></Panel>
    <div className="metric-grid">
      <Metric icon={Clock3} label="総学習時間" value={minutes(s.total)} detail={`今日の目標達成率 ${goalProgress(s.daily.get(today)??0,app.prefs)}%`}/>
      <Metric icon={Headphones} label="リスニング" value={minutes(s.listening)} detail={s.listening+s.speaking?`発話との比率 ${ratio} : ${100-ratio}`:'学習履歴から集計'}/>
      <Metric icon={Mic} label="スピーキング" value={minutes(s.speaking)} detail={`連続学習 ${s.streak}日`}/>
      <Metric icon={RotateCcw} label="復習回数" value={s.periodReviews.length+'回'} detail={s.success===null?`予定 ${s.due}件`:`成功率 ${s.success}% · 予定 ${s.due}件`}/>
    </div>
    <div className="home-secondary">
      <Panel><Heading title={days===0?'直近30日間の学習時間':'日別の学習時間'}/><Chart dates={dates} totals={s.daily}/></Panel>
      <Panel><Heading title={`習熟度 · 習得済み ${s.mastered}件`}/><LevelBars counts={s.levels}/></Panel>
    </div>
    <div className="grid-two">
      <StatsList title="配信者別の学習時間" items={s.byCreator} unit={minutes}/>
      <StatsList title={`配信者別の登録 · 新規 ${s.newPhrases.length}件`} items={s.phrasesByCreator}/>
      <StatsList title="聞き取れなかった原因" items={s.causes} percent/>
      <StatsList title="苦手な音声変化" items={s.sounds}/>
      <StatsList title="もう一度聞きたい表現" items={s.weak}/>
      <Panel><Heading title="復習時の平均レベル"/>{reviewDates.length?<Chart dates={reviewDates} totals={avgLevels} goal={()=>4}/>:<p className="muted">この期間の復習履歴はありません。</p>}</Panel>
    </div>
  </>
}
function StatsList({title,items,unit=(n:number)=>n+'件',percent=false}:{title:string;items:Map<string,number>;unit?:(n:number)=>string;percent?:boolean}) {
  const peak = Math.max(1,...items.values()), total = [...items.values()].reduce((a,b)=>a+b,0)
  return <Panel><Heading title={title}/>{items.size?<div className="stat-list">{[...items.entries()].sort((a,b)=>b[1]-a[1]).slice(0,20).map(([label,num])=><div className="stat-row" key={label}><span>{label}</span><Progress value={100*num/(percent?total:peak)} label={label}/><strong>{percent?Math.round(100*num/total)+'%':unit(num)}</strong></div>)}</div>:<p className="muted">この期間の記録はありません。</p>}</Panel>
}
