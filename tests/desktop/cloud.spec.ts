import { expect, test, type BrowserContext } from '@playwright/test'
import { a, postgres } from '../db-fixture'
const endpoint = 'https://loop-fixture.supabase.co'
const owner = a
const email = 'test@example.invalid'
const payload = (object:object) => Buffer.from(JSON.stringify(object)).toString('base64url')
const token = [payload({alg:'HS256',typ:'JWT'}),payload({sub:owner,role:'authenticated',exp:Math.floor(Date.now()/1000)+3600}),'fixture'].join('.')
const user = { id: owner, aud:'authenticated', role:'authenticated', email, app_metadata:{}, user_metadata:{}, created_at:new Date().toISOString() }
const session = { user, access_token:token, refresh_token:'fixture_refresh', expires_in:3600, token_type:'bearer' }

test('登録とログイン、同期済みの復元、オフライン再送、ログアウト',async({browser, browserName, baseURL})=>{
  test.skip(browserName==='webkit','オフラインのネットワーク切替はChromiumで検証する')
  test.setTimeout(45000)
  const pg = await postgres()
  const contexts:BrowserContext[]=[]
  const fixture = async () => {
    const context=await browser.newContext({baseURL})
    contexts.push(context)
    let serial=Promise.resolve()
    await context.route(endpoint+'/**',route=>{
      const request=route.request()
      const url=new URL(request.url())
      const headers={'access-control-allow-origin':'*','access-control-allow-headers':'authorization,apikey,content-type,x-client-info,x-supabase-api-version','access-control-allow-methods':'GET,POST,OPTIONS'}
      const reply=(json:unknown,status=200)=>route.fulfill({status,json,headers})
      if(request.method()==='OPTIONS')return route.fulfill({status:204,headers})
      if(url.pathname==='/auth/v1/signup')return reply({user})
      if(url.pathname==='/auth/v1/token')return reply(session)
      if(url.pathname==='/auth/v1/user')return reply(user)
      if(url.pathname==='/auth/v1/logout')return route.fulfill({status:204,headers})
      if(url.pathname==='/auth/v1/recover')return reply({})
      if(request.headers()['authorization']!=='Bearer '+token)return reply({message:'Unauthenticated'},401)
      const previous=serial
      const next=previous.then(async()=>{
        await pg.exec(`reset role; select set_config('request.jwt.claim.sub','${owner}',false); set role authenticated;`)
        if(url.pathname==='/rest/v1/rpc/el_push'){
          const result=await pg.query<{result:unknown}>('select public.el_push($1::jsonb) as result',[JSON.stringify(request.postDataJSON().operations)])
          await reply(result.rows[0].result)
        }else if(url.pathname==='/rest/v1/el_entries'){
          const after=Number(url.searchParams.get('revision')?.split('.')[1] ?? 0)
          const data=await pg.query('select * from public.el_entries where revision > $1 order by revision limit 200',[after])
          await reply(data.rows)
        }else await reply({message:'Unexpected endpoint'},404)
      })
      serial=next.catch(()=>undefined)
      return next
    })
    const page=await context.newPage()
    await page.goto('./#account')
    await page.getByLabel('Project URL',{exact:true}).fill(endpoint)
    await page.getByLabel('Publishable key',{exact:true}).fill('sb_publishable_test_fixture')
    await page.getByRole('button',{name:'接続情報を保存'}).click()
    return {context,page}
  }
  try {
    const {context,page}=await fixture()
    await page.getByRole('button',{name:'新規登録',exact:true}).click()
    await page.getByLabel('メールアドレス').fill(email)
    await page.getByLabel('パスワード',{exact:true}).fill('fixture-password')
    await page.getByRole('button',{name:'登録する'}).click()
    await expect(page.getByText(/確認メールを受け取ったら/)).toBeVisible()
    await page.getByRole('button',{name:'再設定',exact:true}).click()
    await page.getByRole('button',{name:'再設定メールを送る'}).click()
    await expect(page.getByText(/再設定メールをリクエスト/)).toBeVisible()
    const login=async(right:typeof page)=>{
      await right.getByRole('button',{name:'ログイン',exact:true}).click()
      await right.getByLabel('メールアドレス').fill(email)
      await right.getByLabel('パスワード',{exact:true}).fill('fixture-password')
      await right.getByRole('button',{name:'ログインする'}).click()
      await expect(right.getByText('クラウドに保存済み',{exact:true}).first()).toBeVisible()
    }
    await login(page)
    await page.goto('./#library')
    await context.setOffline(true)
    await page.getByRole('button',{name:'フレーズを登録',exact:true}).click()
    await page.getByLabel('英語表現',{exact:true}).fill('Saved from offline.')
    await page.getByRole('button',{name:'フレーズを保存',exact:true}).click()
    await expect(page.getByText('Saved from offline.',{exact:true})).toBeVisible()
    await context.setOffline(false)
    await expect(page.getByText('クラウドに保存済み',{exact:true}).first()).toBeVisible()
    const fresh=await fixture()
    await login(fresh.page)
    await fresh.page.goto('./#library')
    await expect(fresh.page.getByText('Saved from offline.',{exact:true})).toBeVisible()
    await fresh.page.goto('./#account')
    await fresh.page.getByRole('button',{name:'ログアウト',exact:true}).click()
    await expect(fresh.page.getByRole('button',{name:'ログインする',exact:true})).toBeVisible()
    await fresh.page.goto('./#library')
    await expect(fresh.page.getByText('Saved from offline.',{exact:true})).toHaveCount(0)
  }finally{
    await Promise.all(contexts.map(ctx=>ctx.close()))
    await pg.close()
  }
})
