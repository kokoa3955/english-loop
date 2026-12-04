import { useEffect, useRef, useState } from 'react'
import { BookmarkPlus, Captions, ExternalLink, Headphones, Mic, Pause, Play, Repeat2, Square, Volume2, Film } from 'lucide-react'
import { useApp } from './context'
import { clock, entry, ofKind, parseYoutube, splitSession, youtubeUrl, type Data } from './model'
import { Button, Empty, Field, Flash, Heading, Panel, Select } from './ui'

type Player = {
  playVideo(): void; pauseVideo(): void; seekTo(time: number, seekAhead: boolean): void; destroy(): void
  getCurrentTime(): number; getDuration(): number; getPlayerState(): number
  getAvailablePlaybackRates(): number[]; setPlaybackRate(rate: number): void
  getPlaybackRate(): number
}
type API = { Player: new (element: HTMLElement, settings: object) => Player }
const ytWindow = window as Window & { YT?: API; onYouTubeIframeAPIReady?: () => void }
let loading: Promise<API> | null = null
function youtubeAPI(): Promise<API> {
  if (ytWindow.YT?.Player) return Promise.resolve(ytWindow.YT)
  if (!loading) loading = new Promise<API>((resolve, reject) => {
    const script = document.createElement('script')
    const timeout = window.setTimeout(() => fail(), 10000)
    const fail = () => {
      window.clearTimeout(timeout)
      script.remove()
      reject(Error('YouTubeに接続できません'))
    }
    ytWindow.onYouTubeIframeAPIReady = () => {
      window.clearTimeout(timeout)
      if (ytWindow.YT?.Player) resolve(ytWindow.YT)
      else reject(Error('YouTubeプレイヤーを初期化できません'))
    }
    script.src = 'https://www.youtube.com/iframe_api'
    script.onerror = fail
    document.head.append(script)
  }).catch(error => { loading = null; throw error })
  return loading
}

type Ref = Data<'inbox'>['ref']
export function Video({ source, study = false, onCapture, onPhrase, onPosition, onPlaytime, online, caption = false }: {
  source: Ref; study?: boolean; online: boolean; caption?: boolean; onCapture?: (ref: Ref) => void; onPhrase?: (ref: Ref) => void
  onPosition?: (time: number) => void; onPlaytime?: (start: number, end: number) => void
}) {
  const host = useRef<HTMLDivElement>(null)
  const player = useRef<Player | null>(null)
  const readyRef = useRef(false)
  const playingSince = useRef(0)
  const [position, setPosition] = useState(source.start)
  const [duration, setDuration] = useState(0)
  const [speed, setSpeed] = useState('1')
  const [rates, setRates] = useState([1])
  const [playing, setPlaying] = useState(false)
  const [buffering, setBuffering] = useState(false)
  const loadTimer = useRef(0)
  const clearBuffering = () => {
    window.clearTimeout(loadTimer.current)
    loadTimer.current = 0
    setBuffering(false)
  }
  const pendingPlayback = () => {
    if (loadTimer.current) return
    setError('')
    setBuffering(true)
    loadTimer.current = window.setTimeout(() => {
      clearBuffering()
      setError('動画の再生を開始できませんでした。プレイヤー内から再試行するか、YouTubeで開いてください。')
    }, 15000)
  }
  const [ready, setReady] = useState(false)
  const [error, setError] = useState('')
  const [a, setA] = useState<number | null>(source.start)
  const [b, setB] = useState<number | null>(source.end ?? null)
  const [loop, setLoop] = useState(false)
  const [repeatCount, setRepeatCount] = useState('無制限')
  const completed = useRef(0)
  const playback = useRef({a,b,loop,repeatCount,onPosition,onPlaytime})
  playback.current = {a,b,loop,repeatCount,onPosition,onPlaytime}
  const seek = (to: number) => player.current?.seekTo(Math.max(0, duration ? Math.min(duration,to) : to),true)
  useEffect(()=>{
    if (!online || !host.current) return
    const container = host.current
    let gone = false
    setReady(false)
    setBuffering(false)
    setError('')
    const finish = () => {
      if (playingSince.current && document.visibilityState === 'visible') playback.current.onPlaytime?.(playingSince.current,Date.now())
      playingSince.current = 0
    }
    const visible = () => {
      if (document.visibilityState === 'hidden') {
        const start = playingSince.current
        playingSince.current = 0
        if (start) playback.current.onPlaytime?.(start,Date.now())
        if (readyRef.current) player.current?.pauseVideo()
      }
    }
    document.addEventListener('visibilitychange', visible)
    const timer = window.setInterval(()=>{
      const current = player.current
      if (!readyRef.current || !current) return
      const now = current.getCurrentTime()
      if (!Number.isFinite(now)) return
      setPosition(now)
      const length = current.getDuration()
      if (Number.isFinite(length)) setDuration(length)
      const state = playback.current
      if (current.getPlayerState() === 1 && state.a !== null && state.b !== null && state.b > state.a && now >= state.b) {
        if (state.loop) {
          completed.current++
          if (state.repeatCount === '無制限' || completed.current < Number(state.repeatCount)) current.seekTo(state.a,true)
          else { current.pauseVideo(); setLoop(false) }
        } else if (!study && source.end !== undefined) current.pauseVideo()
      }
    }, 200)
    void youtubeAPI().then(api=>{
      if (gone) return
      const root = document.createElement('div')
      container.replaceChildren(root)
      player.current = new api.Player(root, {
        videoId: source.video,
        playerVars: { origin: location.origin, start: Math.floor(source.start), playsinline: 1, rel: 0, ...(caption ? { cc_load_policy: 1, cc_lang_pref: 'en' } : {}) },
        events: {
          onReady: (event: { target: Player }) => {
            if (gone) return
            readyRef.current = true; setReady(true)
            setRates(event.target.getAvailablePlaybackRates().length ? event.target.getAvailablePlaybackRates() : [1])
          },
          onPlaybackRateChange: (event: { data: number }) => setSpeed(String(event.data)),
          onStateChange: (event: { data: number; target: Player }) => {
            if (gone) return
            if (event.data === 3) pendingPlayback()
            else if ([0,1,2,5].includes(event.data)) {
              clearBuffering()
              if (event.data===1) setError('')
            }
            setPlaying(event.data === 1)
            if (event.data === 1 && !playingSince.current && document.visibilityState === 'visible') playingSince.current = Date.now()
            if (event.data !== 1) {
              finish()
              const current = event.target.getCurrentTime()
              if (Number.isFinite(current)) playback.current.onPosition?.(current)
            }
          },
          onError: (event: { data: number }) => {
            clearBuffering()
            setError('アプリ内で再生できません（YouTube ' + event.data + '）。YouTubeで開いてください。')
          },
          onAutoplayBlocked: () => {
            clearBuffering()
            setError('プレイヤー内の再生ボタンを押してください。')
          },
        }
      })
    }).catch(()=>{ if (!gone) setError('YouTubeを読み込めません。YouTubeで開いてください。') })
    return () => {
      gone = true
      window.clearInterval(timer)
      window.clearTimeout(loadTimer.current)
      loadTimer.current = 0
      document.removeEventListener('visibilitychange', visible)
      finish()
      if (readyRef.current) { const time = player.current?.getCurrentTime(); if (typeof time==='number' && Number.isFinite(time)) playback.current.onPosition?.(time) }
      readyRef.current = false
      player.current?.destroy()
      player.current = null
    }
  },[source.video,source.start,source.end,online,caption,study])
  return <div className="form">
    <div className={`video-frame ${!online ? 'video-offline' : ''}`}>{online ? <div ref={host}/> : <span>オフラインではYouTubeを再生できません。</span>}</div>
    {error && <Flash error>{error}</Flash>}
    {buffering && <small role="status">YouTubeの再生を読み込んでいます…</small>}
    <div className="actions player-controls">
      <Button disabled={!ready} onClick={()=>{
        if (playing) player.current?.pauseVideo()
        else { pendingPlayback(); player.current?.playVideo() }
      }} aria-label={playing?'一時停止':'再生'}>{playing?<Pause size={17}/>:<Play size={17}/>}</Button>
      {[-10,-5,5,10].map(offset=><Button disabled={!ready} key={offset} onClick={()=>seek(position+offset)}>{offset>0?'+':''}{offset}秒</Button>)}
      <span className="tabular">{clock(position)} / {clock(duration)}</span>
      <a className="button button-quiet" href={youtubeUrl({ ...source,start:position })} target="_blank" rel="noreferrer"><ExternalLink size={16}/> YouTubeで開く</a>
    </div>
    {study && <>
      <input aria-label="再生位置を移動" type="range" min={0} max={duration || 1} step={1} value={Math.min(duration||1,position)} disabled={!ready} onChange={e=>{const to=Number(e.target.value);setPosition(to);seek(to)}}/>
      <div className="actions">
        <Select label="再生速度" value={speed} onChange={value=>player.current?.setPlaybackRate(Number(value))} options={rates.map(rate=>[String(rate),rate+'×'])}/>
        <Button disabled={!ready} onClick={()=>{setA(position);setLoop(false)}}>A {a===null?'設定':clock(a)}</Button>
        <Button disabled={!ready} onClick={()=>{setB(position);setLoop(false)}}>B {b===null?'設定':clock(b)}</Button>
        <Select label="リピート回数" value={repeatCount} onChange={setRepeatCount} options={['無制限','2','3','5','10']}/>
        <Button disabled={!ready || a===null || b===null || b<=a} aria-pressed={loop} variant={loop?'primary':'secondary'} onClick={()=>{
          if (!loop && a!==null) { completed.current=0;seek(a);pendingPlayback();player.current?.playVideo() }
          setLoop(!loop)
        }}><Repeat2 size={16}/> 区間リピート</Button>
      </div>
      <div className="actions">
        <Button onClick={()=>onCapture?.({ ...source,start:position })}><BookmarkPlus size={17}/> この位置をメモ</Button>
        <Button onClick={()=>onPhrase?.({...source,start:position,end:b!==null&&b>position?b:undefined})}>フレーズ登録</Button>
      </div>
    </>}
  </div>
}

export function Listen({ param }: { param: string }) {
  const app = useApp()
  const first = parseYoutube(param)
  const [url, setUrl] = useState(param)
  const [source, setSource] = useState<Ref|null>(first)
  const [creator, setCreator] = useState('')
  const [measure, setMeasure] = useState(false)
  const [caption, setCaption] = useState(false)
  const [error, setError] = useState('')
  const position = useRef(first?.start ?? 0)
  const [generation, bump] = useState(0)
  const materials = ofKind(app.rows,'material')
  const open = (value: Ref, name = '') => { position.current=value.start;setSource(value);setCreator(name);setError('');bump(x=>x+1) }
  return <><Panel className="form">
    <Heading title="動画プレイヤー" icon={Film}/>
    <form className="search-row" onSubmit={event=>{event.preventDefault();const value=parseYoutube(url);if(value)open(value,materials.find(item=>item.body.ref.video===value.video)?.body.creator);else setError('YouTubeの動画URLを入力してください。')}}>
      <Field label="YouTube URL" value={url} onChange={e=>setUrl(e.target.value)} placeholder="YouTubeのURLを貼り付け"/>
      <Button variant="primary" type="submit"><Play size={16}/> 動画を開く</Button>
    </form>
    {error&&<Flash error>{error}</Flash>}
    {source ? <>
      <div className="actions">
        <Button aria-pressed={caption} onClick={()=>{setSource({...source,start:position.current});setCaption(!caption)}}><Captions size={16}/> {caption?'字幕を初期表示':'字幕の初期表示なし'}</Button>
        <label className="check"><input type="checkbox" checked={measure} onChange={e=>setMeasure(e.target.checked)}/> 再生を精聴時間として記録</label>
      </div>
      <Video key={generation} study source={source} online={app.online} caption={caption} onCapture={app.quick} onPhrase={ref=>app.editPhrase(undefined,ref)}
        onPosition={p=>{position.current=p}}
        onPlaytime={(start,end)=>{if(measure&&!app.timerActive) void app.save(splitSession(start,end,'精聴',creator,'',materials.find(item=>item.body.ref.video===source.video)?.id))}}/>
      <small>字幕は動画のプレイヤー内で切り替えられます。埋め込みで出ない場合は、YouTube本体の字幕や文字起こしを確認してください。</small>
      <div className="actions"><Button onClick={async()=>{
        const item=materials.find(row=>row.body.ref.video===source.video)
        const title=item?.body.title ?? window.prompt('教材名を入力してください')
        if(!title?.trim())return
        await app.save([entry('material',{...item?.body,title,ref:source,position:position.current,creator},item)], '再生位置を教材に保存しました')
      }}>教材として位置を保存</Button><Button variant="quiet" onClick={()=>app.go('materials')}>教材を管理</Button></div>
    </> : <Empty title="好きな動画から始める" icon={Headphones}><p>通常動画、Shorts、ライブアーカイブのURLを使えます。</p></Empty>}
  </Panel>
  {materials.length>0&&<Panel><Heading title="続きから再生"/><div className="item-list">{materials.slice(0,10).map(row=><div key={row.id} className="list-item">
    <div className="item-text"><strong>{row.body.title}</strong><small>{row.body.creator} · {clock(row.body.position)}</small></div><Button onClick={()=>{setUrl(youtubeUrl(row.body.ref));open({...row.body.ref,start:row.body.position},row.body.creator)}}>開く</Button>
  </div>)}</div></Panel>}</>
}

export function Voice({ text, controls = true }: { text: string; controls?: boolean }) {
  const { prefs } = useApp()
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([])
  const [voice,setVoice] = useState(prefs.voice)
  const [rate,setRate] = useState(String(prefs.ttsRate))
  const [repeat,setRepeat] = useState('1')
  const [error,setError] = useState('')
  useEffect(()=>{
    if (!('speechSynthesis' in window)) return
    const load=()=>setVoices(speechSynthesis.getVoices().filter(v=>v.lang.toLowerCase().replace('_','-')==='en-us'))
    load()
    speechSynthesis.addEventListener('voiceschanged',load)
    return ()=>{speechSynthesis.removeEventListener('voiceschanged',load); speechSynthesis.cancel()}
  },[])
  return <div className="form">
    <div className="actions"><Button disabled={!text.trim() || !('speechSynthesis' in window)} onClick={()=>{
      setError('')
      speechSynthesis.cancel()
      const selected=voices.find(item=>item.voiceURI===voice) ?? voices.find(item=>item.localService) ?? voices[0]
      for(let i=0;i<Number(repeat);i++){
        const utterance=new SpeechSynthesisUtterance(text)
        utterance.lang='en-US'
        utterance.voice=selected ?? null
        utterance.rate=Number(rate)
        utterance.onerror=event=>{if(!['interrupted','canceled'].includes(event.error))setError('この端末では選んだ音声を再生できません。')}
        speechSynthesis.speak(utterance)
      }
    }}><Volume2 size={17}/> アメリカ英語の読み上げ</Button>
    {controls&&<>
      <Button onClick={()=>window.speechSynthesis?.cancel()} disabled={!('speechSynthesis' in window)}>停止</Button>
      <Select label="速度" value={rate} onChange={setRate} options={['0.5','0.65','0.8','1','1.25','1.5','2']}/>
      <Select label="回数" value={repeat} onChange={setRepeat} options={['1','2','3','5']}/>
      <Select label="音声" value={voice} onChange={setVoice} options={[[ '', '端末の標準'],...voices.map(v=>[v.voiceURI,v.name] as [string,string])]}/>
    </>}</div>
    {error&&<Flash error>{error}</Flash>}
  </div>
}

type Recognizer = { lang:string; onresult:(e:{results:{[index:number]:{[index:number]:{transcript:string}}}})=>void; onerror:()=>void; onend:()=>void; start():void; abort():void }
export function Recorder() {
  const ref=useRef<MediaRecorder|null>(null)
  const stream=useRef<MediaStream|null>(null)
  const url=useRef('')
  const rec=useRef<Recognizer|null>(null)
  const timer=useRef(0)
  const mounted=useRef(true)
  const [recording,setRecording]=useState(false)
  const [starting,setStarting]=useState(false)
  const [recognizing,setRecognizing]=useState(false)
  const [audio,setAudio]=useState('')
  const [transcript,setTranscript]=useState('')
  const [error,setError]=useState('')
  const mic = Boolean(navigator.mediaDevices && typeof MediaRecorder !== "undefined")
  const w = window as Window & { SpeechRecognition?:new()=>Recognizer; webkitSpeechRecognition?:new()=>Recognizer }
  const Speech = w.SpeechRecognition ?? w.webkitSpeechRecognition
  useEffect(()=>{mounted.current=true;return ()=>{
    mounted.current=false
    window.clearTimeout(timer.current)
    stream.current?.getTracks().forEach(track=>track.stop())
    if (url.current) URL.revokeObjectURL(url.current)
    rec.current?.abort()
  }},[])
  return <div className="form">
    <div className="actions">
      <Button disabled={!mic||starting||recognizing} variant={recording?'danger':'secondary'} onClick={async()=>{
        if(recording){ref.current?.stop();return}
        setError('');setStarting(true)
        try {
          const media=await navigator.mediaDevices.getUserMedia({audio:true})
          if(!mounted.current){media.getTracks().forEach(track=>track.stop());return}
          stream.current=media
          const recorder=new MediaRecorder(media)
          const chunks:Blob[]=[]
          recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)}
          recorder.onstop=()=>{
            window.clearTimeout(timer.current)
            media.getTracks().forEach(t=>t.stop())
            if(!mounted.current)return
            setRecording(false)
            if(!chunks.length)return
            if(url.current)URL.revokeObjectURL(url.current)
            url.current=URL.createObjectURL(new Blob(chunks,{type:recorder.mimeType||chunks[0].type}))
            setAudio(url.current)
          }
          recorder.start();ref.current=recorder;setRecording(true)
          timer.current=window.setTimeout(()=>{if(recorder.state==='recording')recorder.stop()},120000)
        } catch {stream.current?.getTracks().forEach(track=>track.stop());setError('マイクを利用できません。許可と端末の接続を確認してください。')}
        finally {if(mounted.current)setStarting(false)}
      }}>{recording?<Square size={16}/>:<Mic size={16}/>} {recording?'録音を終了':'自分の声を録音'}</Button>
      {Speech&&<Button disabled={recording||starting||recognizing} onClick={()=>{
        if(!window.confirm('文字起こしではブラウザ提供元に音声が送られる場合があります。開始しますか？'))return
        setError('');setTranscript('')
        const engine=new Speech();rec.current=engine;engine.lang='en-US'
        engine.onresult=e=>setTranscript(e.results[0][0].transcript)
        engine.onerror=()=>setError('文字起こしが利用できません。録音と自己評価で続けられます。')
        engine.onend=()=>setRecognizing(false)
        try {engine.start();setRecognizing(true)} catch {setError('文字起こしを開始できません。')}
      }}>{recognizing?'聞き取り中…':'文字起こしを試す'}</Button>}
    </div>
    {audio&&<audio src={audio} aria-label="録音を再生" controls/>}
    {transcript&&<p lang="en">{transcript}</p>}
    <small>{mic?'録音はこの画面で聞き比べられます。画面を閉じると消えます。':'この環境はマイク録音に対応していません。'}</small>
    {error&&<Flash error>{error}</Flash>}
  </div>
}
