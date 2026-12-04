import { PGlite } from '@electric-sql/pglite'
import { readFile } from 'node:fs/promises'
export const a = '10000000-0000-4000-8000-000000000001'
export const b = '10000000-0000-4000-8000-000000000002'
export async function postgres() {
  const pg = new PGlite()
  await pg.exec(`
    create role anon;
    create role authenticated;
    create schema auth;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable
      as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema auth to authenticated, anon;
    insert into auth.users values ('${a}'), ('${b}');
  `)
  await pg.exec(await readFile(new URL('../supabase/migrations/20261204000000_english_loop.sql',import.meta.url),'utf8'))
  return pg
}
