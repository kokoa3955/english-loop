import { useMemo, useState } from 'react'
import { Archive, Cloud, Download, HardDrive, RefreshCw, Smartphone, Upload } from 'lucide-react'
import { useApp } from './context'
import { backupOf, download, planImport, readBackup, readCSV, toCSV } from './backup'
import { dateKey, day, entry, ofKind, type Entry } from './model'
import { redirectUrl, validateCloud } from './auth'
import { db, guestScope, unwrap } from './store'
import { Button, errorText, Field, Flash, Heading, Panel, Progress, Select } from './ui'

const stamp = (time:number) => time ? new Intl.DateTimeFormat('ja-JP',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Tokyo'}).format(time) : '記録なし'
export function SyncStatus() {
  const app=useApp()
  const state=!app.ready?'アカウント確認中':!app.online?'オフライン':app.busy?'同期中':app.syncError?'同期エラー':app.conflicts.length?'競合あり':app.pending?'未同期データあり':app.session&&app.lastSync?'クラウドに保存済み':app.session?'同期の準備中':'端末プレビュー'
  return <><span className={`sync-dot ${app.syncError||app.pending||!app.online?'pending-dot':''} ${app.session&&app.lastSync?'active-dot':''}`}/>{state}</>
}
export function SyncPanel() {
  const app=useApp()
  return <Panel className="form"><Heading title="保存と同期" icon={Cloud}/>
    <div className="status-line"><SyncStatus/></div>
    <p>最終同期 {stamp(app.lastSync)} · 未同期 {app.pending}件</p>
    {app.syncError&&<Flash error>{app.syncError}</Flash>}
    {(!app.session||app.pending>0||!app.online)&&<Flash>{app.scope===guestScope?'プレビューの記録はこの端末に保存されます。学習を続ける場合はクラウドを設定してログインしてください。':'未同期データは、この端末の保存領域が消去されると復元できない場合があります。'}</Flash>}
    {app.conflicts.map(conflict=>{
      const local=app.rows.find(row=>row.id===conflict.id)
      const label=(row:typeof local)=>!row||row.deleted?'削除済み':row.kind==='phrase'?row.body.expression:row.kind==='inbox'?row.body.memo||'メモ':row.kind
      return <div className="subpanel form" key={conflict.id}><strong>別の端末でも変更されました</strong>
        <small>この端末 {label(local)} · {stamp(local?.updated??0)}</small><small>クラウド {label(conflict.remote??undefined)} · {stamp(conflict.remote?.updated??0)}</small>
        <div className="actions"><Button onClick={()=>void app.resolve(conflict.id,false)}>クラウドの内容を使う</Button><Button onClick={()=>{if(window.confirm('クラウドの内容をこの端末の変更で置き換えますか？'))void app.resolve(conflict.id,true)}}>この端末の内容を使う</Button></div>
      </div>
    })}
    <div className="actions"><Button disabled={app.busy||!app.session||!app.online} onClick={()=>void app.sync()}><RefreshCw size={16}/> 今すぐ同期</Button>
    <Button variant="quiet" onClick={()=>app.go('account')}>アカウントを開く</Button></div>
  </Panel>
}
export function Account() {
  const app=useApp()
  const [url,setUrl]=useState(app.config?.url??'')
  const [key,setKey]=useState(app.config?.key??'')
  const [email,setEmail]=useState('')
  const [pass,setPass]=useState('')
  const [mode,setMode]=useState<'login'|'signup'|'reset'>('login')
  const [busy,setBusy]=useState(false)
  const [message,setMessage]=useState('')
  const [err,fail]=useState('')
  if(!app.ready)return <Panel><p>アカウントを確認しています。</p></Panel>
  const submit=async(event:React.FormEvent)=>{
    event.preventDefault();fail('');setMessage('');setBusy(true)
    try {
      const auth=app.client?.auth
      if(!auth)throw Error('Supabaseを接続してください。')
      if(app.recovery){
        const response=await auth.updateUser({password:pass})
        if(response.error)throw response.error
        app.recoveryDone();setPass('');setMessage('パスワードを更新しました。')
      }else if(mode==='reset'){
        const result=await auth.resetPasswordForEmail(email,{redirectTo:redirectUrl()})
        if(result.error)throw result.error
        setMessage('再設定メールをリクエストしました。メールが届いたらリンクを開いてください。')
      }else if(mode==='signup'){
        const result=await auth.signUp({email,password:pass,options:{emailRedirectTo:redirectUrl()}})
        if(result.error)throw result.error
        setPass('');setMessage(result.data.session?'アカウントを作成しました。':'確認メールを受け取ったら、リンクを開いてください。')
      }else{
        const result=await auth.signInWithPassword({email,password:pass})
        if(result.error)throw result.error
        setPass('');app.toast('ログインしました')
      }
    }catch(error){fail(errorText(error))}finally{setBusy(false)}
  }
  return <>
    {!app.session&&!app.recovery&&<Panel><Heading title="Supabaseに接続" icon={Cloud}/>
      <form className="form" onSubmit={e=>{
        e.preventDefault()
        const next=validateCloud({url,key})
        if(!next){fail('SupabaseのProject URLとPublishable key（または anon key）を確認してください。');return}
        app.connect(next);fail('');setMessage('接続情報を保存しました。下でログインできます。')
      }}>
        <p>プロジェクトの初期設定後、この端末に公開用の接続情報を入力します。</p>
        <Field label="Project URL" placeholder="https://プロジェクトID.supabase.co" value={url} onChange={e=>setUrl(e.target.value)} required/>
        <Field label="Publishable key" placeholder="sb_publishable_…" value={key} onChange={e=>setKey(e.target.value)} required/>
        <Button type="submit">接続情報を保存</Button>
      </form>
    </Panel>}
    {(!app.session||app.recovery) && app.client&&<Panel><Heading title={app.recovery?'新しいパスワードを設定':mode==='signup'?'アカウント登録':mode==='reset'?'パスワードを再設定':'ログイン'}/>
      {!app.recovery&&<div className="actions">{(['login','signup','reset'] as const).map((value,i)=><Button key={value} aria-pressed={mode===value} onClick={()=>{setMode(value);setPass('');fail('');setMessage('')}}>{['ログイン','新規登録','再設定'][i]}</Button>)}</div>}
      <form className="form spaced" onSubmit={submit}>
        {!app.recovery&&<Field label="メールアドレス" type="email" autoComplete="email" required value={email} onChange={e=>setEmail(e.target.value)}/>}
        {(app.recovery||mode!=='reset')&&<Field label={app.recovery?'新しいパスワード':'パスワード'} type="password" minLength={app.recovery||mode==='signup'?8:1} autoComplete={app.recovery||mode==='signup'?'new-password':'current-password'} required value={pass} onChange={e=>setPass(e.target.value)}/>}
        <Button type="submit" disabled={busy||!app.online} variant="primary">{busy?'処理中…':app.recovery?'更新':mode==='reset'?'再設定メールを送る':mode==='signup'?'登録する':'ログインする'}</Button>
      </form>
    </Panel>}
    {app.session&&!app.recovery&&<Panel className="form"><Heading title="ログイン中"/><p>{app.session.user.email}</p><div className="actions">
      <Button onClick={()=>void app.logout()}>ログアウト</Button>
      <Button onClick={async()=>{
        if(app.busy||!app.lastSync){app.toast('初回の同期が完了してから取り込んでください');return}
        const preview=await db.rows.where('scope').equals(guestScope).toArray()
        const result=planImport(preview.map(item=>unwrap(item.row)).filter(item=>!item.deleted),app.rows,false)
        if(!result.changed.length){app.toast('取り込める新規データはありません');return}
        if(window.confirm('プレビューのデータ '+result.changed.length+'件をアカウントに取り込みますか？'))await app.save(result.changed,`${result.changed.length}件を取り込みました`)
      }}>プレビューの記録を取り込む</Button>
      <Button variant="danger" onClick={()=>app.modal('アカウントを削除',<DeleteAccount/>)}>アカウントを削除</Button>
    </div></Panel>}
    {err&&<Flash error>{err}</Flash>}{message&&<Flash>{message}</Flash>}
    <SyncPanel/>
  </>
}
function DeleteAccount() {
  const app=useApp()
  const [password,setPassword]=useState('')
  const [text,setText]=useState('')
  const [error,fail]=useState('')
  const [busy,setBusy]=useState(false)
  return <form className="form" onSubmit={async e=>{
    e.preventDefault()
    if(!app.client||text!=='削除'||!password||busy)return
    setBusy(true);fail('')
    const result=await app.client.functions.invoke('delete-account',{body:{password}})
    setBusy(false)
    if(result.error){fail('削除を完了できませんでした。パスワードと、アカウント削除機能の有効化を確認してください。');return}
    setPassword('');app.close();await app.logout()
  }}><p>クラウドの学習記録も削除されます。事前にJSONを保存してください。</p><Button onClick={()=>{app.close();app.go('backup')}}>バックアップ画面へ</Button>
  <Field label="現在のパスワード" autoComplete="current-password" type="password" value={password} onChange={e=>setPassword(e.target.value)} required/>
  <Field label="確認のため「削除」と入力" value={text} onChange={e=>setText(e.target.value)} required/>
  {error&&<Flash error>{error}</Flash>}<Button type="submit" variant="danger" disabled={busy||!app.online||text!=='削除'||app.pending>0}>アカウントとデータを削除</Button></form>
}
export function Backup() {
  const app=useApp()
  const [records,setRecords]=useState<Entry[]|null>(null)
  const [csv,setCSV]=useState(false)
  const [restore,setRestore]=useState('マージ')
  const [file,setFile]=useState('')
  const [error,fail]=useState('')
  const [busy,setBusy]=useState(false)
  const [confirm,setConfirm]=useState(false)
  const preview=useMemo(()=>{
    try { return { plan: records ? planImport(records,app.rows,restore==='全置換') : null, error:'' } }
    catch (err) { return { plan:null, error:errorText(err) } }
  },[records,app.rows,restore])
  const {plan}=preview
  const writeBackup=()=>download(JSON.stringify(backupOf(app.rows)),`english-loop-${dateKey()}.json`,'application/json')
  return <>
    <Panel className="form"><Heading title="バックアップを書き出す" icon={Archive}/>
      <p>JSONにはフレーズ・設定・学習履歴・復習履歴が含まれます。「ファイル」やiCloud Driveに保存できます。</p>
      <small>前回のバックアップ出力 {stamp(app.prefs.lastBackup)}</small>
      {(!app.prefs.lastBackup||Date.now()-app.prefs.lastBackup>=7*day)&&<Flash>週に一度、独立した場所にバックアップを保存しましょう。</Flash>}
      <div className="actions"><Button variant="primary" onClick={()=>{writeBackup();void app.settings({lastBackup:Date.now()})}}><Download size={17}/> JSONを保存</Button>
      <Button onClick={()=>download(toCSV(ofKind(app.rows,'phrase')),'english-loop-phrases.csv','text/csv;charset=utf-8')}>フレーズをCSV出力</Button></div>
    </Panel>
    <Panel className="form"><Heading title="バックアップを復元・インポート" icon={Upload}/>
      <p>English LoopのJSONか、<code>expression</code> または <code>word</code> 列のあるUTF-8 CSVを選んでください。</p>
      <Field label="バックアップファイル" type="file" accept=".json,.csv,application/json,text/csv" onChange={async e=>{
        const selected=e.target.files?.[0]
        setRecords(null);setConfirm(false);fail('')
        if(!selected)return
        setFile(selected.name)
        try{
          if(selected.size>220_000_000)throw Error('220 MBを超えるファイルは分割してください。')
          const source=await selected.text()
          const isCSV=selected.name.toLowerCase().endsWith('.csv')
          setCSV(isCSV);setRestore('マージ');setRecords(isCSV?readCSV(source):readBackup(source))
        }catch(err){fail(errorText(err))}
      }}/>
      {plan&&<div className="subpanel form">
        <strong>{file} · {records?.length}件を確認</strong>
        {!csv&&<Select label="復元方法" value={restore} onChange={value=>{setRestore(value);setConfirm(false)}} options={['マージ','全置換']}/>}
        <p>適用 {plan.changed.length}件 · 同じIDまたは表現のためスキップ {plan.skipped}件</p>
        {restore==='全置換'&&<><Flash>ファイルにない現在のデータはゴミ箱の状態になります。バックアップを保存してから実行してください。</Flash><label className="check">
          <input type="checkbox" checked={confirm} onChange={e=>setConfirm(e.target.checked)}/> 現在のデータを全置換する</label></>}
        <Button variant="primary" disabled={busy||!plan.changed.length||(restore==='全置換'&&(!confirm||(app.session!==null&&(!app.online||app.pending>0||!app.lastSync||app.busy))))} onClick={async()=>{
          setBusy(true)
          try {
            if(restore==='全置換')writeBackup()
            if(await app.save(plan.changed,`${plan.changed.length}件を取り込みました`)){setRecords(null);setConfirm(false)}
          }finally{setBusy(false)}
        }}>プレビューの内容を適用</Button>
      </div>}
      {(error||preview.error)&&<Flash error>{error||preview.error}</Flash>}
    </Panel>
  </>
}
export function Settings() {
  const app=useApp()
  const [form,setForm]=useState(app.prefs)
  const [estimate,setEstimate]=useState<number|null>(null)
  const [voices]=useState(()=>window.speechSynthesis?.getVoices().filter(voice=>voice.lang.toLowerCase().replace('_','-')==='en-us')??[])
  const limits=[{title:'DB容量',value:form.dashboardDbMb,limit:form.dbBudgetMb},{title:'ファイル容量',value:form.dashboardFilesMb,limit:1000},{title:'今月の転送量',value:form.dashboardEgressMb,limit:5000}]
  return <>
    <Panel><Heading title="表示と音声"/><form className="form" onSubmit={async e=>{e.preventDefault();await app.settings({displayName:form.displayName,theme:form.theme,voice:form.voice,ttsRate:form.ttsRate})}}>
      <div className="grid-two">
        <Field label="表示名" value={form.displayName} maxLength={80} onChange={e=>setForm({...form,displayName:e.target.value})}/>
        <Select label="テーマ" value={form.theme} onChange={v=>setForm({...form,theme:v as typeof form.theme})} options={[[ 'system','システム設定'],['light','ライト'],['dark','ダーク']]}/>
        <Select label="米語の読み上げ音声" value={form.voice} onChange={voice=>setForm({...form,voice})} options={[[ '', '端末の標準'],...voices.map(v=>[v.voiceURI,v.name] as [string,string])]}/>
        <Select label="読み上げ速度" value={String(form.ttsRate)} onChange={value=>setForm({...form,ttsRate:Number(value)})} options={['0.5','0.65','0.8','1','1.25','1.5','2']}/>
      </div><Button variant="primary" type="submit">設定を保存</Button>
    </form></Panel>
    <SyncPanel/>
    <Panel className="form"><Heading title="無料枠の使用状況" icon={HardDrive}/>
      <p>SupabaseのUsage画面で見た値を入力すると、70%、85%、95%を超えた項目を表示します。</p>
      {limits.map(item=>{
        const percent=Math.round(100*item.value/item.limit)
        return <div className="form" key={item.title}>
          <div className="goal-line"><span>{item.title}</span><strong>{item.value} / {item.limit} MB</strong></div><Progress label={item.title} value={percent}/>
          {percent>=70&&<Flash error={percent>=95}>{item.title}が{percent}%です。{percent>=95?'上限が近づいています。':percent>=85?'使用量を確認してください。':'バックアップを確認してください。'}</Flash>}
        </div>
      })}
      <form className="form" onSubmit={e=>{e.preventDefault();void app.settings({dbBudgetMb:form.dbBudgetMb,dashboardDbMb:form.dashboardDbMb,dashboardFilesMb:form.dashboardFilesMb,dashboardEgressMb:form.dashboardEgressMb})}}>
        <div className="grid-two">{([['dbBudgetMb','DB上限（MB）'],['dashboardDbMb','DB使用量（MB）'],['dashboardFilesMb','ファイル使用量（MB）'],['dashboardEgressMb','転送量（MB）']] as const).map(([key,label])=><Field type="number" min={key==='dbBudgetMb'?1:0} max={100000} step="0.01" key={key} label={label} value={form[key]} onChange={e=>setForm({...form,[key]:Number(e.target.value)})}/>)}</div>
        <div className="actions"><Button type="submit">使用量を保存</Button><Button disabled={!app.session||!app.online} onClick={async()=>{const response=await app.client?.rpc('el_usage');if(response?.error)app.toast('推定を取得できませんでした');else setEstimate(Number(response?.data))}}>自分のレコード容量を調べる</Button></div>
      </form>
      {estimate!==null&&<small>レコードの推定 {(estimate/1000_000).toFixed(3)} MB。インデックスや他のユーザー、システム領域を含む値はSupabaseで確認してください。</small>}
    </Panel>
    <Panel className="form"><Heading title="iPhone・iPadに追加" icon={Smartphone}/><p>Safariでこのページを開き、共有メニューから「ホーム画面に追加」を選びます。追加後、同じ学習アカウントにログインしてください。</p><Button onClick={()=>app.go('backup')}>バックアップ・復元</Button></Panel>
  </>
}
