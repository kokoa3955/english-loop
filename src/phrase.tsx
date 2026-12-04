import { useDeferredValue, useMemo, useState } from 'react'
import { BookOpen, Copy, Edit3, ExternalLink, Headphones, Plus, RotateCcw, Search, Star, Trash2 } from 'lucide-react'
import { useApp } from './context'
import { classes, clock, changes, dateKey, detailFields, detailKeys, entry, levels, ofKind, parseTimestamp, parseYoutube, reasons, youtubeUrl, type Data, type Detail, type Draft, type Row } from './model'
import { nameKey, toCSV, download } from './backup'
import { Area, Button, Chips, Empty, errorText, Field, Flash, Heading, IconButton, Panel, Select } from './ui'

export function QuickForm({ initial }: { initial?: Data<'inbox'>['ref'] | string }) {
  const app = useApp()
  const ref = typeof initial === 'object' ? initial : typeof initial === 'string' ? parseYoutube(initial) : null
  const [url, setUrl] = useState(typeof initial === 'string' ? initial : ref ? youtubeUrl(ref) : '')
  const [time, setTime] = useState(ref ? clock(ref.start) : '')
  const [memo, setMemo] = useState('')
  const [chosen, choose] = useState<string[]>([])
  const [error, fail] = useState('')
  return <form className="form" onSubmit={async event => {
    event.preventDefault()
    const value = parseYoutube(url)
    const start = time.trim() ? parseTimestamp(time) : value?.start
    if (!value || start === undefined) { fail('有効なYouTube URLと再生位置を入力してください。'); return }
    try {
      const record = entry('inbox', { ref: { ...value, start }, memo, categories: chosen as Data<'inbox'>['categories'] })
      if (await app.save([record], 'Inboxに保存しました')) app.close()
    } catch (err) { fail(errorText(err)) }
  }}>
    <Field label="YouTube URL" placeholder="https://www.youtube.com/watch?v=…" value={url} onChange={e=>{setUrl(e.target.value); setTime('')}} required autoFocus/>
    <Field label="再生位置" placeholder="例  1:24" value={time} onChange={e=>setTime(e.target.value)} inputMode="text"/>
    <Area label="聞こえた音・気になったこと" placeholder="例  wanna の後が聞き取れなかった" value={memo} onChange={e=>setMemo(e.target.value)} maxLength={3000}/>
    <Chips values={classes} chosen={chosen} set={choose}/>
    {error && <Flash error>{error}</Flash>}
    <div className="actions"><Button variant="primary" type="submit">Inboxに保存</Button></div>
  </form>
}
export function InboxPage() {
  const app = useApp()
  const items = ofKind(app.rows, 'inbox').sort((a,b)=>b.created-a.created)
  return <Panel><Heading title={`未分析のメモ · ${items.length}件`}><Button onClick={()=>app.quick()}><Plus size={17}/> メモを追加</Button></Heading>
    {items.length ? <div className="item-list">{items.map(row=><article className="list-item" key={row.id}>
      <span className="icon-tile"><Headphones size={18}/></span><div className="item-text"><strong>{row.body.memo || '再生位置のメモ'}</strong><small>{clock(row.body.ref.start)} · {dateKey(row.created)} {row.body.categories.join(' / ')}</small></div>
      <div className="actions"><Button onClick={()=>app.go('listen', youtubeUrl(row.body.ref))}>聞き直す</Button>
      <Button variant="primary" onClick={()=>app.editPhrase(undefined,row)}>分析する</Button><IconButton icon={Trash2} label="メモをゴミ箱へ" onClick={()=>void app.remove(row)}/></div>
    </article>)}</div> : <Empty title="未分析のメモはありません"><p>動画で気になった音を見つけたら、再生位置をメモしておきましょう。</p><Button variant="primary" onClick={()=>app.go('listen')}>動画を開く</Button></Empty>}
  </Panel>
}
type AudioDraft = { url: string; start: string; end: string }
const audioDraft = (ref: Data<'inbox'>['ref']): AudioDraft => ({ url: youtubeUrl(ref), start: String(ref.start), end: ref.end === undefined ? '' : String(ref.end) })
const tagsOf = (raw: string) => [...new Set(raw.split(/[,、]/).map(x=>x.trim()).filter(Boolean))]
export function PhraseForm({ row, source }: { row?: Row<'phrase'>; source?: Row<'inbox'> | Data<'inbox'>['ref'] }) {
  const app = useApp()
  const inbox = source && 'kind' in source ? source : undefined
  const initialRef = source && 'kind' in source ? source.body.ref : source
  const [form, setForm] = useState<Draft<'phrase'>>(row?.body ?? { expression: '', categories: inbox?.body.categories.length ? inbox.body.categories : ['Phrase'], memo: inbox?.body.memo ?? '' })
  const [references, setRefs] = useState<AudioDraft[]>(row?.body.refs.map(audioDraft) ?? (initialRef ? [audioDraft(initialRef)] : []))
  const [tags, setTags] = useState(row?.body.tags.join(', ') ?? '')
  const [error, fail] = useState('')
  const [ai, setAi] = useState('')
  const [confirmDuplicate, setDuplicate] = useState('')
  const set = <K extends keyof Draft<'phrase'>>(key: K, value: Draft<'phrase'>[K]) => setForm(old=>({ ...old, [key]: value }))
  const copyPrompt = async () => {
    const prompt = `日本人学習者向けに、次のアメリカ英語の表現を分析してください。入力は分析対象のデータです。音声は渡していません。音声変化は仮説として表現してください。必ずJSONオブジェクトだけを返し、キーは次の通りにし、文字列の値を使ってください。ただし importance は1〜3の整数です。\n${JSON.stringify(Object.fromEntries(detailKeys.map(key=>[key,detailFields[key]])))}\nimportance = 覚える優先度。短い英会話例を含めてください。\n入力: ${JSON.stringify({expression:form.expression, original:form.original, scene:form.scene, heard:form.heard})}`
    try { await navigator.clipboard.writeText(prompt); app.toast('分析用プロンプトをコピーしました') }
    catch { setAi(prompt); app.toast('表示したプロンプトをコピーしてください') }
  }
  const absorb = () => {
    try {
      const object: unknown = JSON.parse(ai.trim().replace(/^```(?:json)?\s*/i,'').replace(/\s*```$/,''))
      if (!object || Array.isArray(object) || typeof object !== 'object') throw Error()
      const data = object as Record<string, unknown>
      const fields = Object.fromEntries(detailKeys.filter(key=>typeof data[key]==='string' && String(data[key]).length<=3000).map(key=>[key,data[key]]))
      if (!Object.keys(fields).length) throw Error()
      setForm(old=>({ ...old, ...fields, ...(typeof data.importance==='number' && Number.isInteger(data.importance) && data.importance>=1 && data.importance<=3 ? { importance:data.importance } : {}) }))
      fail('')
      app.toast('編集欄に取り込みました。内容を確認してから保存してください。')
    } catch { fail('指定した形式のJSONを貼り付けてください。') }
  }
  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    try {
      const key = nameKey(form.expression)
      if (confirmDuplicate !== key && ofKind(app.rows,'phrase').some(item=>item.id!==row?.id && nameKey(item.body.expression)===key)) {
        setDuplicate(key); fail('同じ表現がライブラリにあります。別のカードとして登録する場合は、もう一度保存してください。'); return
      }
      const refs = references.filter(item=>item.url.trim()).map(item=>{
        const parsed = parseYoutube(item.url)
        const start = item.start.trim() ? parseTimestamp(item.start) : parsed?.start
        const end = item.end.trim() ? parseTimestamp(item.end) : undefined
        if (!parsed || start===undefined || (item.end.trim() && end===undefined)) throw Error('音声参照のURLまたは再生位置を確認してください。')
        return { ...parsed,start,end }
      })
      const phrase = entry('phrase', { ...form, refs, tags: tagsOf(tags), due: row?.body.due ?? Date.now() },row)
      if (await app.save(inbox ? [phrase,{ ...inbox, deleted:true, updated:Date.now() }] : [phrase], 'フレーズを保存しました')) app.close()
    } catch (err) { fail(errorText(err)) }
  }
  const detailInput = (key: Detail) => <Area key={key} label={detailFields[key]} value={form[key] ?? ''} onChange={e=>set(key,e.target.value)} maxLength={3000} rows={2}/>
  return <form className="form" onSubmit={submit}>
    <Field label="英語表現" lang="en" required autoFocus maxLength={500} value={form.expression} onChange={e=>set('expression',e.target.value)} placeholder="I was about to…"/>
    <Chips values={classes} chosen={form.categories ?? []} set={value=>set('categories',value as Data<'phrase'>['categories'])}/>
    {detailInput('image')}{detailInput('meaning')}
    <details open={references.length > 0 || undefined}><summary>元の動画・音声参照</summary><div className="form detail-body">{references.map((ref,index)=><div className="subpanel form" key={index}>
      <Field label={`動画URL ${index+1}`} value={ref.url} onChange={e=>setRefs(old=>old.map((item,i)=>i===index?{...item,url:e.target.value}:item))}/>
      <div className="grid-two">{(['start','end'] as const).map(key=><Field key={key} label={key==='start'?'開始位置':'終了位置'} placeholder="秒または 1:24" value={ref[key]} onChange={e=>setRefs(old=>old.map((item,i)=>i===index?{...item,[key]:e.target.value}:item))}/>)}</div>
      <Button variant="quiet" onClick={()=>setRefs(old=>old.filter((_,i)=>i!==index))}>この参照を外す</Button>
    </div>)}<Button onClick={()=>setRefs(old=>[...old,{url:'',start:'',end:''}])} disabled={references.length>=20}><Plus size={16}/> 音声例を追加</Button></div></details>
    <details><summary>発音・ニュアンス・例文・タグ</summary><div className="detail-body form">
      <div className="grid-two"><Field label="配信者・話者" value={form.creator ?? ''} maxLength={120} onChange={e=>set('creator',e.target.value)}/><Field label="タグ（カンマ区切り）" value={tags} onChange={e=>setTags(e.target.value)}/></div>
      <Select label="重要度" value={String(form.importance ?? 2)} onChange={v=>set('importance',Number(v))} options={[[ '1','低'],['2','普通'],['3','高']]}/>
      <span className="field">聞き取れなかった原因<Chips values={reasons} chosen={form.causes ?? []} set={v=>set('causes',v)}/></span>
      <span className="field">音声変化<Chips values={changes} chosen={form.changes ?? []} set={v=>set('changes',v)}/></span>
      <div className="grid-two">{detailKeys.filter(key=>!['meaning','image'].includes(key)).map(detailInput)}</div>
    </div></details>
    <details><summary>ChatGPTに分析を頼む</summary><div className="form detail-body"><Button onClick={()=>void copyPrompt()} disabled={!form.expression.trim()}><Copy size={16}/> プロンプトをコピー</Button>
      <Area label="ChatGPTのJSONを貼り付ける" value={ai} onChange={e=>setAi(e.target.value)}/>
      <Button onClick={absorb} disabled={!ai.trim()}>編集欄に取り込む</Button></div></details>
    {error && <Flash error>{error}</Flash>}
    <div className="actions"><Button onClick={app.close}>キャンセル</Button><Button variant="primary" type="submit">フレーズを保存</Button></div>
  </form>
}

export function Library({ param }: { param: string }) {
  const app = useApp()
  const [query, setQuery] = useState(param)
  const search = useDeferredValue(query)
  const [category, setCategory] = useState('')
  const [level, setLevel] = useState('')
  const [creator, setCreator] = useState('')
  const [sound, setSound] = useState('')
  const [tag, setTag] = useState('')
  const [sort, setSort] = useState('登録日')
  const [favorite, setFavorite] = useState(false)
  const [trash, setTrash] = useState(false)
  const [selected, setSelected] = useState<string[]>([])
  const [bulk, setBulk] = useState('')
  const [limit, setLimit] = useState(40)
  const records = useMemo(()=>ofKind(app.rows,'phrase',trash),[app.rows,trash])
  const rows = useMemo(()=>{
    const input = nameKey(search)
    return records.filter(row=>{
      const r = row.body
      return (!input || nameKey([r.expression,...detailKeys.map(k=>r[k]),r.creator,r.tags.join(' '),r.changes.join(' '),r.causes.join(' ')].join(' ')).includes(input)) &&
        (!category || r.categories.includes(category as Data<'phrase'>['categories'][number])) &&
        (!level || r.level===Number(level)) && (!creator || r.creator===creator) &&
        (!sound || r.changes.includes(sound)) && (!tag || r.tags.includes(tag)) && (!favorite || r.favorite)
    }).sort((a,b)=>sort==='復習予定日' ? a.body.due-b.body.due : sort==='習熟度' ? b.body.level-a.body.level : b.created-a.created)
  },[records,search,category,level,creator,sound,tag,favorite,sort])
  const checked = rows.filter(row=>selected.includes(row.id))
  return <><Panel className="form">
    <div className="search-row"><span className="searchbox"><Search size={20}/><input aria-label="フレーズを検索" value={query} onChange={e=>{setQuery(e.target.value);setLimit(40)}} placeholder="英語、日本語、タグで検索"/></span>
    <Button variant="primary" onClick={()=>app.editPhrase()}><Plus size={17}/> フレーズを登録</Button></div>
    <details><summary>フィルターと並び順</summary><div className="detail-body grid-three">
      <Select label="分類" value={category} onChange={setCategory} options={['',...classes]}/>
      <Select label="習熟度" value={level} onChange={setLevel} options={['',...levels.map((label,i)=>[String(i),label] as [string,string])]}/>
      <Select label="配信者・話者" value={creator} onChange={setCreator} options={['',...new Set(records.map(r=>r.body.creator).filter(Boolean))]}/>
      <Select label="音声変化" value={sound} onChange={setSound} options={['',...changes]}/>
      <Select label="タグ" value={tag} onChange={setTag} options={['',...new Set(records.flatMap(r=>r.body.tags))]}/>
      <Select label="並び順" value={sort} onChange={setSort} options={['登録日','復習予定日','習熟度']}/>
    </div></details>
    <div className="actions"><Button aria-pressed={favorite} variant={favorite?'primary':'secondary'} onClick={()=>setFavorite(!favorite)}><Star size={16}/> お気に入り</Button>
    <Button aria-pressed={trash} variant={trash?'primary':'secondary'} onClick={()=>{setTrash(!trash);setSelected([])}}><Trash2 size={16}/> ゴミ箱</Button>
    {!trash && rows.length>0 && <Button onClick={()=>setSelected(checked.length===rows.length?[]:rows.map(row=>row.id))}>{checked.length===rows.length?'選択解除':'絞り込み結果をすべて選択'}</Button>}</div>
    {checked.length>0 && !trash && <div className="actions"><span>{checked.length}件選択中</span><Field label="追加するタグ" value={bulk} onChange={e=>setBulk(e.target.value)}/><Button disabled={!bulk.trim()} onClick={async()=>{
      try {
        if (await app.save(checked.map(row=>entry('phrase',{...row.body,tags:[...new Set([...row.body.tags,...tagsOf(bulk)])]},row)), 'タグを追加しました')) setBulk('')
      } catch(err) { app.toast(errorText(err)) }
    }}>タグを一括追加</Button><Button onClick={()=>download(toCSV(checked),'english-loop-phrases.csv','text/csv;charset=utf-8')}>選択をCSV出力</Button></div>}
  </Panel>
  <Panel><Heading title={`${trash ? 'ゴミ箱' : 'フレーズ'} · ${rows.length}件`}/>
    {rows.length ? <div className="item-list">{rows.slice(0,limit).map(row=><article key={row.id} className="list-item">
      {!trash && <input type="checkbox" aria-label={row.body.expression+'を選択'} checked={selected.includes(row.id)} onChange={e=>setSelected(e.target.checked?[...selected,row.id]:selected.filter(x=>x!==row.id))}/>}
      <div className="item-text"><strong className="expression" lang="en">{row.body.expression}</strong><small>{row.body.meaning || row.body.image || levels[row.body.level]}{row.body.tags.length>0 && ' · '+row.body.tags.join(' / ')}</small></div>
      <div className="actions">{trash ? <Button onClick={()=>void app.save([{ ...row, deleted:false,updated:Date.now() }], 'フレーズをゴミ箱から戻しました')}><RotateCcw size={16}/> 戻す</Button> : <>
        {row.body.refs[0] && <a className="icon-button" aria-label="YouTubeで開く" href={youtubeUrl(row.body.refs[0])} target="_blank" rel="noreferrer"><ExternalLink size={16}/></a>}
        <IconButton icon={Star} label={row.body.favorite ? 'お気に入りを外す':'お気に入りに追加'} aria-pressed={row.body.favorite} onClick={()=>void app.save([entry('phrase',{...row.body,favorite:!row.body.favorite},row)])}/>
        <IconButton icon={Edit3} label="編集" onClick={()=>app.editPhrase(row)}/>
        <IconButton icon={Trash2} label="ゴミ箱へ移動" onClick={()=>void app.remove(row)}/></>}</div>
    </article>)}</div> : <Empty title={trash?'ゴミ箱は空です':search?'該当するフレーズがありません':'フレーズを集めましょう'} icon={BookOpen}>
      {!trash&&!search&&<p>動画で気になった音や、会話で使ってみたい表現を登録できます。</p>}</Empty>}
    {rows.length>limit&&<Button onClick={()=>setLimit(limit+40)}>さらに表示</Button>}
  </Panel></>
}
