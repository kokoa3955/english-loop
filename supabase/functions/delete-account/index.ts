import { createClient } from 'npm:@supabase/supabase-js@2'

const origin = Deno.env.get('EL_APP_ORIGIN')
Deno.serve(async request => {
  const requestOrigin = request.headers.get('Origin')
  if (!origin || requestOrigin !== origin) return new Response(null, { status: 403 })
  const headers = {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Content-Type': 'application/json',
    'Vary': 'Origin',
  }
  if (request.method === 'OPTIONS') return new Response(null, { headers })
  if (request.method !== 'POST') return new Response(null, { status: 405, headers })
  const respond = (status: number, error?: string) =>
    new Response(JSON.stringify(error ? { error } : { ok: true }), { status, headers })
  const token = request.headers.get('Authorization')?.match(/^Bearer (\S+)$/i)?.[1]
  if (!token) return respond(401, 'Missing session')
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
  const { data, error } = await admin.auth.getUser(token)
  if (error || !data.user?.email) return respond(401, 'Invalid session')
  const body = await request.json().catch(() => null)
  if (typeof body?.password !== 'string' || body.password.length > 2048) return respond(400, 'Password required')
  const verifier = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { auth: { persistSession: false } })
  const verified = await verifier.auth.signInWithPassword({ email: data.user.email, password: body.password })
  if (verified.error || verified.data.user?.id !== data.user.id) return respond(401, 'Password verification failed')
  const removed = await admin.auth.admin.deleteUser(data.user.id)
  return removed.error ? respond(500, 'Account could not be deleted') : respond(200)
})
