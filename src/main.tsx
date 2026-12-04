import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { createClient, type Session } from '@supabase/supabase-js'
import { liveQuery } from 'dexie'
import { AudioLines, BarChart3, BookOpen, CalendarDays, Cloud, Headphones, House, Inbox, Mic, NotebookPen, Plus, RotateCcw, Settings2, Film } from 'lucide-react'
import '@fontsource-variable/manrope/wght.css'
import '@fontsource-variable/inter/wght.css'
import './style.css'
import { Context, pages, type LibraryState, type Page, type View } from './context'
import { Account, Backup, Settings, SyncStatus } from './account'
import { Home, Planner, Stats } from './dashboard'
import { Materials, Notes } from './content'
import { InboxPage, Library, PhraseForm, QuickForm } from './phrase'
import { Listen } from './media'
import { Review, Speak } from './practice'
import { Timer } from './timer'
import { Button, Dialog, errorText, Flash } from './ui'
import { day, defaultPrefs, entry, goalFor, ofKind, type Row } from './model'
import { currentKey, loadCloud, newClient, setupKey, type CloudConfig } from './auth'
import { clearCache, db, guestScope, saveEntries, supabaseTransport, synchronize, useConflict } from './store'
import { goalProgress, summarize } from './analysis'

const primary = [
  ['home','ホーム',House],['listen','学習',Headphones],['library','ライブラリ',BookOpen],['review','復習',RotateCcw],['stats','分析',BarChart3],
] as const
const secondary = [
  ['inbox','Inbox',Inbox],['speak','スピーキング',Mic],['planner','プランナー',CalendarDays],
  ['materials','配信者・教材',Film],['notes','学習ノート',NotebookPen],
] as const
const titles:Record<Page,string> = {
  home:'今日の学習',listen:'リスニング',library:'ライブラリ',review:'音声で復習',stats:'学習分析',
  inbox:'Inbox',speak:'スピーキング',planner:'学習プランナー',materials:'配信者・教材',notes:'学習ノート',
  settings:'設定',backup:'バックアップ・復元',account:'アカウント',
}
function route():View {
  const [value,param='']=location.hash.slice(1).split('/')
  return pages.includes(value as Page) ? {page:value as Page,param:decodeURIComponentSafe(param)}:{page:'home',param:''}
}
function decodeURIComponentSafe(value:string){try{return decodeURIComponent(value)}catch{return ''}}
function newSnapshot(scope:string){return {scope,rows:[] as Row[],pending:0,conflicts:[] as LibraryState['conflicts'],lastSync:0}}
function App() {
  const [view,setView]=useState(route)
  const [config,setConfig]=useState(loadCloud)
  const client=useMemo(()=>config?newClient(config):null,[config])
  const [auth,setAuth]=useState<{ session:Session|null; checked:boolean; recovery:boolean }>({session:null,checked:!client,recovery:false})
  const [online,setOnline]=useState(navigator.onLine)
  const [fallback,setFallback]=useState(()=>localStorage.getItem(currentKey)??'')
  const {session}=auth
  const scope=config&&session ? config.url+':'+session.user.id : !online&&config&&fallback.startsWith(config.url+':') ? fallback : guestScope
  const [snapshot,setSnapshot]=useState(()=>newSnapshot(scope))
  const same=snapshot.scope===scope
  const {rows,pending,conflicts,lastSync}=same?snapshot:newSnapshot(scope)
  const [cacheReady,setCacheReady]=useState(false)
  const [cacheError,setCacheError]=useState('')
  const [syncError,setSyncError]=useState('')
  const [busy,setBusy]=useState(false)
  const [timerActive,setTimerActive]=useState(false)
  const [dialog,setDialog]=useState<{title:string;content:ReactNode}|null>(null)
  const [toast,setToast]=useState('')
  const [update,setUpdate]=useState<ServiceWorker|null>(null)
  const abort=useRef<AbortController|null>(null)
  const syncTask=useRef<Promise<void>|null>(null)
  const toastTimer=useRef(0)
  const ready=auth.checked&&same&&cacheReady
  const prefRow=ofKind(rows,'prefs')[0]
  const prefs=prefRow?.body??defaultPrefs
  const [time,setTime]=useState(Date.now())
  const go=useCallback((page:Page,param='')=>{
    const hash='#'+page+(param?'/'+encodeURIComponent(param):'')
    if(location.hash!==hash) location.hash=hash
  },[])
  const smoothToast=useCallback((message:string)=>{
    setToast(message)
    window.clearTimeout(toastTimer.current)
    toastTimer.current=window.setTimeout(()=>setToast(''),4200)
  },[])
  const modal=useCallback((title:string,content:ReactNode)=>setDialog({title,content}),[])
  const close=useCallback(()=>setDialog(null),[])
  const quick=useCallback((ref?:Parameters<LibraryState['quick']>[0])=>modal('クイックメモ',<QuickForm initial={ref}/>),[modal])
  const editPhrase=useCallback<LibraryState['editPhrase']>((row,source)=>modal(row?'フレーズを編集':'フレーズを登録',<PhraseForm row={row} source={source}/>),[modal])

  useEffect(()=>{
    const nav=()=>{setView(route());window.scrollTo({top:0,behavior:'instant'})}
    const status=()=>setOnline(navigator.onLine)
    const interval=window.setInterval(()=>setTime(Date.now()),30_000)
    window.addEventListener('hashchange',nav);window.addEventListener('online',status);window.addEventListener('offline',status)
    return ()=>{window.removeEventListener('hashchange',nav);window.removeEventListener('online',status);window.removeEventListener('offline',status);clearInterval(interval)}
  },[])
  useEffect(()=>{
    if(!client||!config){setAuth({session:null,checked:true,recovery:false});return}
    const {data:{subscription}}=client.auth.onAuthStateChange((event,next)=>{
      if(next){
        const account=config.url+':'+next.user.id
        localStorage.setItem(currentKey,account);setFallback(account)
      }else if(event==='SIGNED_OUT'){
        localStorage.removeItem(currentKey);setFallback('')
      }
      if(event==='PASSWORD_RECOVERY')go('account')
      setAuth(old=>({session:next,checked:true,recovery:event==='PASSWORD_RECOVERY'||(Boolean(next)&&old.recovery)}))
    })
    return ()=>{subscription.unsubscribe();void client.auth.stopAutoRefresh()}
  },[client,config,go])
  useEffect(()=>{
    setCacheReady(false);setCacheError('');setSyncError('');setBusy(false)
    setSnapshot(newSnapshot(scope))
    const sub=liveQuery(async()=>{
      const [items,count,conflicts,meta]=await Promise.all([
        db.rows.where('scope').equals(scope).toArray(),db.queue.where('scope').equals(scope).count(),
        db.conflicts.where('scope').equals(scope).toArray(),db.meta.get(scope),
      ])
      return {scope,rows:items.map(item=>item.row),pending:count,conflicts,lastSync:meta?.synced??0}
    }).subscribe({next:data=>{setSnapshot(data);setCacheReady(true)},error:err=>{setCacheError(errorText(err));setCacheReady(true)}})
    return ()=>{sub.unsubscribe();abort.current?.abort();abort.current=null;syncTask.current=null}
  },[scope])
  const sync=useCallback(async()=>{
    if(!online||!config||!session||scope===guestScope)return
    if(syncTask.current)return syncTask.current
    const controller=new AbortController()
    abort.current=controller
    setBusy(true);setSyncError('')
    const accessToken=session.access_token
    const dedicated=createClient(config.url,config.key,{accessToken:async()=>accessToken})
    const task=synchronize(scope,supabaseTransport(dedicated),db,controller.signal).catch(error=>{
      if(!controller.signal.aborted)setSyncError(errorText(error))
    }).finally(()=>{
      if(abort.current===controller){syncTask.current=null;abort.current=null;setBusy(false)}
    })
    syncTask.current=task
    return task
  },[online,config,session,scope])
  useEffect(()=>{
    if(!ready||!session||!online)return
    const run=()=>void sync()
    const refresh=()=>{if(document.visibilityState==='visible')run()}
    const initial=window.setTimeout(run,180)
    const interval=window.setInterval(refresh,45000)
    document.addEventListener('visibilitychange',refresh)
    return ()=>{clearTimeout(initial);clearInterval(interval);document.removeEventListener('visibilitychange',refresh)}
  },[sync,ready,session,online,pending])
  const save=useCallback<LibraryState['save']>(async(records,notice)=>{
    try{
      if(!ready||cacheError)throw Error('端末の保存領域を利用できません。ページを再読み込みしてください。')
      await saveEntries(scope,records)
      if(notice)smoothToast(notice)
      return true
    }catch(error){smoothToast(errorText(error));return false}
  },[scope,ready,cacheError,smoothToast])
  const remove=useCallback<LibraryState['remove']>((row)=>save([{...row,deleted:true,updated:Date.now(),base:{revision:row.revision,updated:row.updated}}],'ゴミ箱に移動しました'),[save])
  const settings=async(values:Parameters<LibraryState['settings']>[0])=>{
    try {return await save([entry('prefs',{...prefs,...values},prefRow)],'設定を保存しました')}
    catch(error){smoothToast(errorText(error));return false}
  }
  const logout=async()=>{
    if(!client)return
    const count=await db.queue.where('scope').equals(scope).count()
    if(count && !window.confirm(`未同期の変更が${count}件あります。この端末で同じアカウントに再ログインすると同期を再試行できます。ログアウトしますか？`))return
    abort.current?.abort()
    const {error}=await client.auth.signOut({scope:'local'})
    if(error && ![401,403,404].includes(error.status??0)){smoothToast(errorText(error));return}
    if(!count)await clearCache(scope).catch(()=>undefined)
    localStorage.removeItem(currentKey);setFallback('')
    setAuth({checked:true,session:null,recovery:false})
    smoothToast('ログアウトしました')
  }
  useEffect(()=>{
    const root=document.documentElement
    root.dataset.theme=prefs.theme
    const dark=prefs.theme==='dark'||(prefs.theme==='system'&&matchMedia('(prefers-color-scheme:dark)').matches)
    document.querySelector('meta[name=theme-color]')?.setAttribute('content',dark?'#151c17':'#f6f7f0')
  },[prefs.theme])
  useEffect(()=>{
    const url=new URL(location.href), capture=url.searchParams.get('capture')
    if(capture&&ready){
      quick(capture)
      url.searchParams.delete('capture')
      history.replaceState(history.state,'',url)
    }
  },[ready,quick])
  useEffect(()=>{
    if(!import.meta.env.PROD||!('serviceWorker'in navigator))return
    let stopped=false, refreshing=false
    const changed=()=>{if(refreshing)location.reload()}
    navigator.serviceWorker.addEventListener('controllerchange',changed)
    const handle=(event:Event)=>{refreshing=true;(event as CustomEvent<ServiceWorker>).detail.postMessage('ACTIVATE_UPDATE')}
    window.addEventListener('english-loop-update',handle)
    void navigator.serviceWorker.register(import.meta.env.BASE_URL+'sw.js',{updateViaCache:'none'}).then(reg=>{
      if(stopped)return
      if(reg.waiting)setUpdate(reg.waiting)
      reg.addEventListener('updatefound',()=>{
        const worker=reg.installing
        worker?.addEventListener('statechange',()=>{if(worker.state==='installed'&&navigator.serviceWorker.controller)setUpdate(worker)})
      })
    }).catch(()=>{if(!stopped)smoothToast('オフライン機能の準備ができませんでした')})
    return ()=>{stopped=true;window.removeEventListener('english-loop-update',handle);navigator.serviceWorker.removeEventListener('controllerchange',changed)}
  },[smoothToast])

  const context:LibraryState={
    rows,prefs,scope,save,remove,settings,go,toast:smoothToast,modal,close,quick,editPhrase,online,busy,pending,lastSync,syncError,sync,conflicts,
    resolve:async(id,keep)=>{try{await useConflict(scope,id,keep);await sync()}catch(err){smoothToast(errorText(err))}},
    client,config,session,ready,recovery:auth.recovery,recoveryDone:()=>setAuth(old=>({...old,recovery:false})),logout,
    connect:(next:CloudConfig)=>{
      if(config?.url===next.url&&config.key===next.key)return
      setAuth({session:null,checked:false,recovery:false});localStorage.setItem(setupKey,JSON.stringify(next));setConfig(next)
    },timerActive,
  }
  const inboxCount=useMemo(()=>ofKind(rows,'inbox').length,[rows])
  const reminder=new Intl.DateTimeFormat('en-GB',{hour:'2-digit',minute:'2-digit',timeZone:'Asia/Tokyo'}).format(time)
  const showReminder=Boolean(prefs.reminder&&reminder>=prefs.reminder&&goalProgress(summarize(rows).total,prefs)<100)
  const current=view.page
  const lastBackupThreshold=time-7*day
  const backupDue=prefs.lastBackup ? prefs.lastBackup<lastBackupThreshold : rows.some(row=>!row.deleted&&row.created<lastBackupThreshold)
  const navButton=([page,label,Icon]:typeof primary[number]|typeof secondary[number],mobile=false)=>
    <button key={page} type="button" className={`nav-button ${current===page?'active':''}`} aria-current={current===page?'page':undefined} onClick={()=>go(page)}><Icon size={mobile?21:19}/><span>{label}</span>{page==='inbox'&&inboxCount>0&&<small>{inboxCount}</small>}</button>
  const prefsKey=scope+":"+(prefRow?.updated ?? 0)
  const content:Record<Page,ReactNode> = {
    home:<Home/>,listen:<Listen key={view.param} param={view.param}/>,inbox:<InboxPage/>,library:<Library key={view.param} param={view.param}/>,
    review:<Review/>,speak:<Speak/>,planner:<Planner key={prefsKey}/>,stats:<Stats/>,materials:<Materials/>,notes:<Notes/>,settings:<Settings key={prefsKey}/>,backup:<Backup/>,account:<Account/>,
  }
  return <Context.Provider value={context}>
    <a className="skip" href="#main-content" onClick={e=>{e.preventDefault();document.getElementById('main-content')?.focus()}}>本文へ</a>
    <div className="app-shell">
      <aside className="sidebar">
        <button className="brand" onClick={()=>go('home')}><span className="brand-mark"><AudioLines size={24}/></span><span>English Loop</span></button>
        <nav className="sidebar-nav" aria-label="メインナビゲーション"><div className="nav-group">{primary.map(item=>navButton(item))}</div>
        <div className="nav-group"><span className="nav-label">学習ツール</span>{secondary.map(item=>navButton(item))}</div></nav>
        <div className="sidebar-foot">
          <button className={`nav-button ${current==='settings'?'active':''}`} onClick={()=>go('settings')}><Settings2 size={19}/> 設定</button>
          <button className="profile" onClick={()=>go('account')}><span className="avatar">{session?(prefs.displayName||session.user.email||'EL').slice(0,1).toUpperCase():'EL'}</span><span><strong>{prefs.displayName||'学習アカウント'}</strong><small>{session?'アカウント設定':'クラウド同期を設定'}</small></span></button>
        </div>
      </aside>
      <div className="main-area">
        <header className="topbar">
          <button className="mobile-brand brand" onClick={()=>go('home')}><span className="brand-mark"><AudioLines size={22}/></span>English Loop</button>
          <span className="header-date"><CalendarDays size={16}/>{new Intl.DateTimeFormat('ja-JP',{month:'long',day:'numeric',weekday:'short',timeZone:'Asia/Tokyo'}).format(time)}</span>
          <div className="top-actions">
            <button className="sync-pill" type="button" onClick={()=>go(session?'settings':'account')}><Cloud size={16}/><span><SyncStatus/></span></button>
            <Button variant="primary" className="quick-top" onClick={()=>quick()} disabled={!ready}><Plus size={18}/><span>クイックメモ</span></Button>
          </div>
        </header>
        <main id="main-content" tabIndex={-1} className="workspace">
          <div className="page-heading"><div><h1>{titles[current]}</h1>{current==='home'&&<p>動画で聞いて、使いたい英語を自分のものに。</p>}</div>
          {current==='home'&&<span className="goal-date"><CalendarDays size={16}/> 目標 {prefs.goal.replaceAll('-','/')}</span>}</div>
          {update&&<Flash>新しいバージョンがあります。 <Button onClick={()=>window.dispatchEvent(new CustomEvent('english-loop-update',{detail:update}))}>更新する</Button></Flash>}
          {cacheError&&<Flash error>端末に保存できません。{cacheError}</Flash>}
          {scope===guestScope&&ready&&current==='home'&&<div className="preview-banner"><Cloud size={18}/><span>プレビュー中。端末を替えて使うにはクラウドを設定してください。</span><Button variant="quiet" onClick={()=>go('account')}>クラウドを設定</Button></div>}
          {backupDue&&current==='home'&&<Flash>週に一度、学習データのJSONを保存しましょう。 <Button variant="quiet" onClick={()=>go('backup')}>バックアップを開く</Button></Flash>}
          {showReminder&&current==='home'&&<Flash>学習リマインダー · 今日の残り {Math.max(0,goalFor(prefs)-Math.floor(summarize(rows).total/60))}分</Flash>}
          {ready&&!cacheError?<>{content[current]}<div hidden={current!=='planner'}><Timer key={scope} onActive={setTimerActive}/></div></>:<p className="muted">学習データを開いています…</p>}
          <footer className="footer"><span>English Loop</span><div><Button variant="quiet" onClick={()=>go('backup')}>バックアップ</Button><Button variant="quiet" onClick={()=>go('settings')}>設定</Button></div></footer>
        </main>
      </div>
      <nav className="bottom-nav" aria-label="モバイルのメインナビゲーション">
        {primary.map(item=>navButton(item,true))}
        <button type="button" className={`nav-button ${secondary.some(item=>item[0]===current)||['settings','backup','account'].includes(current)?'active':''}`} onClick={()=>modal('学習ツール',<div className="mobile-menu">{[...secondary,['settings','設定',Settings2] as const].map(([page,label,Icon])=><Button key={page} onClick={()=>{close();go(page)}}><Icon size={19}/> {label}</Button>)}<Button onClick={()=>{close();go('account')}}>アカウント</Button><Button onClick={()=>{close();go('backup')}}>バックアップ</Button></div>)}><Settings2 size={21}/><span>その他</span></button>
      </nav>
    </div>
    {dialog&&<Dialog close={close} title={dialog.title}>{dialog.content}</Dialog>}
    <div className={'toast '+(toast?'visible':'')} role="status" aria-live="polite">{toast}</div>
  </Context.Provider>
}
createRoot(document.getElementById('root')!).render(<App/>)
