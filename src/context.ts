import { createContext, useContext } from 'react'
import type { ReactNode } from 'react'
import type { Session, SupabaseClient } from '@supabase/supabase-js'
import type { CloudConfig } from './auth'
import type { Data, Entry, Row } from './model'
export const pages = ['home','listen','inbox','library','review','speak','planner','stats','materials','notes','settings','backup','account'] as const
export type Page = typeof pages[number]
export type View = { page: Page; param: string }
export interface LibraryState {
  rows: Row[]
  prefs: Data<'prefs'>
  scope: string
  save: (records: Entry[], notice?: string) => Promise<boolean>
  remove: (row: Row) => Promise<boolean>
  settings: (values: Partial<Data<'prefs'>>) => Promise<boolean>
  go: (page: Page, param?: string) => void
  toast: (message: string) => void
  modal: (title: string, content: ReactNode) => void
  close: () => void
  quick: (ref?: Data<'inbox'>['ref'] | string) => void
  editPhrase: (row?: Row<'phrase'>, source?: Row<'inbox'> | Data<'inbox'>['ref']) => void
  online: boolean
  busy: boolean
  pending: number
  lastSync: number
  syncError: string
  sync: () => Promise<void>
  conflicts: { id: string; remote: Row | null }[]
  resolve: (id: string, keep: boolean) => Promise<void>
  client: SupabaseClient | null
  config: CloudConfig | null
  session: Session | null
  ready: boolean
  recovery: boolean
  connect: (config: CloudConfig) => void
  logout: () => Promise<void>
  recoveryDone: () => void
  timerActive: boolean
}
export const Context = createContext<LibraryState | null>(null)
export function useApp() {
  const ctx = useContext(Context)
  if (!ctx) throw Error('App context missing')
  return ctx
}
