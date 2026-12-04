import { useState } from 'react'
import { BookOpen, Edit3, Headphones, Play, Plus, Trash2, Users } from 'lucide-react'
import { useApp } from './context'
import { creatorIdeas, entry, ofKind, parseYoutube, safeLink, youtubeUrl, type Data, type Row } from './model'
import { minutes } from './analysis'
import { Voice } from './media'
import { Area, Button, Empty, errorText, Field, Flash, Heading, IconButton, Panel, Select } from './ui'

export function Materials() {
  const app = useApp()
  const materials=ofKind(app.rows,'material')
  const creators=ofKind(app.rows,'creator')
  const phrases=ofKind(app.rows,'phrase')
  const sessions=ofKind(app.rows,'session')
  const names = [...new Set([...creators.map(row=>row.body.name),...creatorIdeas])]
  const addMaterial = (row?:Row<'material'>) => app.modal(row?'教材を編集':'教材を追加',<MaterialForm row={row} names={names}/>)
  const addCreator = (row?:Row<'creator'>, suggested?:string) => app.modal(row?'配信者を編集':'配信者を追加',<CreatorForm row={row} suggested={suggested}/>)
  return <>
    <Panel><Heading title="動画・教材" icon={Headphones}><Button variant="primary" onClick={()=>addMaterial()}><Plus size={17}/> 教材を追加</Button></Heading>
      {materials.length?<div className="item-list">{materials.map(row=><article className="list-item" key={row.id}>
        <div className="item-text"><strong>{row.body.title}</strong><small>{[row.body.creator,row.body.genre,'字幕 '+row.body.captions,row.body.difficulty&&`聞き取りやすさ ${row.body.difficulty}/5`,`フレーズ ${phrases.filter(p=>p.body.refs.some(ref=>ref.video===row.body.ref.video)).length}件`,`学習 ${minutes(sessions.filter(s=>s.body.materialId===row.id).reduce((sum,s)=>sum+s.body.duration,0))}`].filter(Boolean).join(' · ')}</small></div>
        <Button onClick={()=>app.go('listen',youtubeUrl({...row.body.ref,start:row.body.position}))}><Play size={16}/> 再生</Button>
        <IconButton icon={Edit3} label="教材を編集" onClick={()=>addMaterial(row)}/><IconButton icon={Trash2} label="教材を削除" onClick={()=>void app.remove(row)}/>
      </article>)}</div>:<Empty title="保存した教材はありません" icon={Headphones}><p>よく見る動画を登録すると、再生位置から学習を再開できます。</p></Empty>}
    </Panel>
    <Panel><Heading title="配信者・話者" icon={Users}><Button onClick={()=>addCreator()}><Plus size={17}/> 配信者を追加</Button></Heading>
      {creators.length>0&&<div className="item-list">{creators.map(row=><article className="list-item" key={row.id}>
        <div className="item-text"><strong>{row.body.name}</strong><small>{phrases.filter(p=>p.body.creator===row.body.name).length}件 · {minutes(sessions.filter(s=>s.body.creator===row.body.name).reduce((sum,s)=>sum+s.body.duration,0))}</small></div>
        {safeLink(row.body.url)&&<a href={safeLink(row.body.url)!} target="_blank" rel="noreferrer" className="button button-quiet">チャンネル</a>}
        <IconButton icon={Edit3} label="配信者を編集" onClick={()=>addCreator(row)}/><IconButton icon={Trash2} label="配信者を削除" onClick={()=>void app.remove(row)}/>
      </article>)}</div>}
      <div className="form spaced"><small>教材候補から追加</small><div className="actions">{creatorIdeas.filter(name=>!creators.some(row=>row.body.name===name)).map(name=><Button key={name} onClick={()=>addCreator(undefined,name)}>{name}</Button>)}</div></div>
    </Panel>
  </>
}
function MaterialForm({row,names}:{row?:Row<'material'>;names:string[]}) {
  const app=useApp()
  const [title,setTitle]=useState(row?.body.title??'')
  const [url,setUrl]=useState(row?youtubeUrl(row.body.ref):'')
  const [creator,setCreator]=useState(row?.body.creator??'')
  const [genre,setGenre]=useState(row?.body.genre??'')
  const [captions,setCaptions]=useState<Data<'material'>['captions']>(row?.body.captions??'未確認')
  const [difficulty,setDifficulty]=useState(String(row?.body.difficulty??0))
  const [err,fail]=useState('')
  return <form className="form" onSubmit={async e=>{
    e.preventDefault()
    const ref=parseYoutube(url)
    if(!ref){fail('YouTube URLを確認してください。');return}
    try {if(await app.save([entry('material',{title,ref,creator,genre,captions,difficulty:Number(difficulty),position:row?.body.ref.video===ref.video?row.body.position:ref.start},row)],'教材を保存しました'))app.close()}
    catch (error) {fail(errorText(error))}
  }}>
    <Field label="教材名" required maxLength={500} value={title} onChange={e=>setTitle(e.target.value)}/>
    <Field label="YouTube URL" required value={url} onChange={e=>setUrl(e.target.value)}/>
    <Field label="配信者・話者" list="creator-suggestions" maxLength={120} value={creator} onChange={e=>setCreator(e.target.value)}/><datalist id="creator-suggestions">{names.map(name=><option value={name} key={name}/>)}</datalist>
    <Field label="ジャンル" maxLength={120} value={genre} onChange={e=>setGenre(e.target.value)}/>
    <div className="grid-two"><Select label="字幕" value={captions} onChange={v=>setCaptions(v as typeof captions)} options={['未確認','あり','なし']}/>
    <Select label="聞き取りやすさ" value={difficulty} onChange={setDifficulty} options={[[ '0','未評価'],'1','2','3','4','5']}/></div>
    {err&&<Flash error>{err}</Flash>}<Button type="submit" variant="primary">教材を保存</Button>
  </form>
}
function CreatorForm({row,suggested}:{row?:Row<'creator'>;suggested?:string}) {
  const app=useApp()
  const [name,setName]=useState(row?.body.name??suggested??'')
  const [url,setUrl]=useState(row?.body.url??'')
  const [err,fail]=useState('')
  return <form className="form" onSubmit={async e=>{
    e.preventDefault()
    const safe=url.trim()?safeLink(url):''
    if(safe===null){fail('httpsで始まるURLを入力してください。');return}
    try{
      if(await app.save([entry('creator',{name,url:safe},row)],'配信者を保存しました'))app.close()
    }catch(error){fail(errorText(error))}
  }}>
    <Field label="配信者・話者名" required value={name} maxLength={120} onChange={e=>setName(e.target.value)}/>
    <Field label="チャンネルのURL（任意）" value={url} onChange={e=>setUrl(e.target.value)}/>
    {err&&<Flash error>{err}</Flash>}<Button variant="primary" type="submit">配信者を保存</Button>
  </form>
}

const lessons = [
  ['リンキング','子音で終わる語の後に母音で始まる語が続くと、二語が一つにつながって聞こえることがあります。','Pick it up.','単語を分けたあと、k と次の i を切らずに言います。最後は一息で。','一語ずつはっきり言う場面では、境界が聞こえることもあります。'],
  ['リダクション','会話では、強調されていない部分が短く、弱くなることがあります。','What are you going to do?','going to が自然な速さでどう聞こえるかを聞き、強く聞こえる部分にだけ拍を置きます。','going to が移動先を導く I’m going to school. では gonna への置換を練習しません。'],
  ['エリジョン','子音が続くとき、一つの子音の区別がつきにくくなったり省かれたりします。','I called her last night.','last night の境目を聞いて、t の破裂が聞こえるかを確かめ、同じ速さでまねします。','破裂が弱くても、舌の閉鎖が残っている場合があります。'],
  ['フラッピング','米語の母音に挟まれた t や d は、後続音節が弱いと舌を一瞬だけ弾く音になることがあります。','A little water, please.','water の t で舌先を上の歯の少し奥に一度だけ軽く触れさせます。','強勢や話者によって明瞭な t が現れる場合もあります。'],
  ['音の同化','隣の音の影響で、舌や唇の動きが似たり、新しい音に近づいたりします。','Did you see it?','did you の境目が「ディジュ」に近く聞こえる例を探し、ゆっくりと自然な速さで比べます。','逐語的に話すと d と y が別々に聞こえることがあります。'],
  ['弱形','冠詞や前置詞などは、対比や強調をしないときに母音が弱くなることがあります。','I need a cup of tea.','need と tea を目印にし、a と of を短く言います。','聞き返すときなどは機能語も強く発音できます。'],
  ['母音と子音','母音は比較的息の通りが開き、子音では舌や唇が息の通り道を狭めたり止めたりします。','Ship. Sheep. A ship and a sheep.','二語の母音を聞き比べ、長さだけでなく、舌の位置と響きの違いも意識します。','母音の区別は英語の地域差で変わります。'],
  ['RとLの違い','L では舌先が上の歯の奥に触れます。米語の R では、舌先や舌の中央を調整しつつ、先端は同じ場所に触れません。','Right. Light. Turn right at the light.','二語を交互に言い、録音して子音の立ち上がりを比べます。','R の舌の形には、反らせる形や中央を盛り上げる形があります。'],
  ['THの発音','TH の代表的な二音は、舌先を歯に軽く近づけて息を通します。think は声なし、this は声ありです。','Think about this.','手を喉に当てて、think と this の最初の振動の違いを確かめます。','舌を強くかまず、息の通り道を残します。'],
  ['シュワー','強く読まれない音節に出やすい /ə/ は、口をゆるめた中央寄りの短い母音です。','It’s about a minute.','about の最初を短く言い、後ろの bout に強さを置きます。','弱い母音がいつも /ə/ になるわけではありません。'],
  ['強勢','強く聞かせる音節は、長さ、ピッチ、母音の明瞭さなどが変化します。','I’ll record a record.','動詞 record と名詞 record のどこが強く聞こえるか比べます。','同じつづりでも語や品詞によって強勢が変わる場合があります。'],
  ['英語のリズム','文では重要な語が際立ち、その間の語が短く収まることがあります。','I’ll meet you at the station.','meet と station を手拍子で取り、間の語を自然な短さにします。','拍を機械的に等間隔にする必要はありません。'],
  ['イントネーション','ピッチの動きは、質問、確認、対比、気持ちの伝え方を助けます。','You’re coming? You’re coming.','同じ言葉を確認するつもりと断定するつもりで言い、音の動きを録音して比べます。','質問でも文脈によってピッチが下がることがあります。'],
] as const
export function Notes() {
  const app=useApp()
  const notes=ofKind(app.rows,'note')
  return <>
    <Panel><Heading title="発音の学習資料" icon={BookOpen}/><div className="form">{lessons.map(([label,body,example,practice,tip])=><details key={label}><summary>{label}</summary><div className="detail-body form">
      <p>{body}</p><strong lang="en">{example}</strong><Voice text={example} controls={false}/><p>{practice}</p><small>{tip} 読み上げは端末の合成音声です。</small><Button variant="quiet" onClick={()=>app.go('library',label)}>関連フレーズを検索</Button>
    </div></details>)}</div></Panel>
    <Panel><Heading title="自分の学習ノート"><Button onClick={()=>app.modal('ノートを追加',<NoteForm/>)}><Plus size={17}/> ノートを追加</Button></Heading>
    {notes.length?<div className="item-list">{notes.map(row=><article className="list-item" key={row.id}>
      <div className="item-text"><strong>{row.body.title}</strong><small>{row.body.content}</small></div>
      {row.body.tags[0]&&<Button onClick={()=>app.go('library',row.body.tags[0])}>関連フレーズ</Button>}
      <IconButton icon={Edit3} label="ノートを編集" onClick={()=>app.modal('ノートを編集',<NoteForm row={row}/>)} /><IconButton icon={Trash2} label="ノートを削除" onClick={()=>void app.remove(row)}/>
    </article>)}</div>:<Empty title="自分のノートはまだありません" icon={BookOpen}/>}
    </Panel>
  </>
}
function NoteForm({row}:{row?:Row<'note'>}) {
  const app=useApp()
  const [title,setTitle]=useState(row?.body.title??'')
  const [content,setContent]=useState(row?.body.content??'')
  const [tags,setTags]=useState(row?.body.tags.join(', ')??'')
  const [error,fail]=useState('')
  return <form className="form" onSubmit={async e=>{e.preventDefault();try{if(await app.save([entry('note',{title,content,tags:tags.split(/[,、]/).map(item=>item.trim()).filter(Boolean)},row)],'ノートを保存しました'))app.close()}catch(err){fail(errorText(err))}}}>
    <Field label="タイトル" required maxLength={500} value={title} onChange={e=>setTitle(e.target.value)}/><Area label="内容" value={content} rows={7} maxLength={3000} onChange={e=>setContent(e.target.value)}/>
    <Field label="関連フレーズのタグ" value={tags} onChange={e=>setTags(e.target.value)}/>
    {error&&<Flash error>{error}</Flash>}<Button type="submit" variant="primary">ノートを保存</Button>
  </form>
}
