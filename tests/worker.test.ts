import { runInNewContext } from 'node:vm'
import { readFile } from 'node:fs/promises'
import { expect, it, vi } from 'vitest'

async function install(shell: string) {
  const scope = 'https://example.invalid/english-loop/'
  const listeners = new Map<string, (event: { waitUntil: (result: Promise<void>) => void }) => void>()
  const put = vi.fn()
  const requests: { key: string; cache: string }[] = []
  let done: Promise<void> | undefined
  const worker = (await readFile(new URL('../src/worker.js',import.meta.url),'utf8'))
    .replace('__VERSION__','release-2').replace('__ENTRY__','assets/index-2.js')
    .replace('/* PRECACHE */ []','["index.html","assets/index-2.js"]')
  runInNewContext(worker,{
    URL, caches:{open:async()=>({put})},
    self:{registration:{scope},addEventListener:(key:string,fn:never)=>listeners.set(key,fn)},
    fetch:async(url:URL,options:RequestInit)=>{
      requests.push({key:url.href,cache:String(options.cache)})
      return new Response(url.pathname.endsWith('index.html')?shell:'console.log(2)')
    },
  })
  listeners.get('install')!({waitUntil:result=>{done=result}})
  return {done:done!,put,requests}
}

it('HTTPキャッシュに古いHTMLが残っていても、新しいシェルとして保存しない',async()=>{
  const update=await install('<script src="assets/index-1.js"></script>')
  await expect(update.done).rejects.toThrow('App shell has not reached this release yet')
  expect(update.put).not.toHaveBeenCalled()
})

it('検証した新しいHTMLをリリース番号なしのパスでキャッシュする',async()=>{
  const update=await install('<script src="assets/index-2.js"></script>')
  await update.done
  expect(update.requests[0]).toEqual({key:'https://example.invalid/english-loop/index.html?el_release=release-2',cache:'reload'})
  expect(update.put.mock.calls.map(call=>String(call[0])).sort()).toEqual([
    'https://example.invalid/english-loop/assets/index-2.js','https://example.invalid/english-loop/index.html',
  ])
})
