import { useEffect, useRef, type ReactNode, type InputHTMLAttributes, type ButtonHTMLAttributes, type TextareaHTMLAttributes } from 'react'
import { ChevronDown, X, Inbox, type LucideIcon } from 'lucide-react'
export function Button({ children, variant = 'secondary', className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'quiet' | 'danger' }) {
  return <button type="button" {...props} className={`button button-${variant} ${className}`}>{children}</button>
}
export function IconButton({ icon: Icon, label, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { icon: LucideIcon; label: string }) {
  return <button type="button" className="icon-button" title={label} aria-label={label} {...props}><Icon size={18}/></button>
}
export function Panel({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <section className={'panel ' + className}>{children}</section>
}
export function Heading({ title, children, icon: Icon }: { title: string; children?: ReactNode; icon?: LucideIcon }) {
  return <div className="panel-heading"><h2>{Icon && <Icon size={19}/>} {title}</h2>{children}</div>
}
export function Field({ label, ...props }: InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  return <label className="field">{label}<input {...props}/></label>
}
export function Area({ label, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement> & { label: string }) {
  return <label className="field">{label}<textarea rows={3} {...props}/></label>
}
export function Select({ label, value, onChange, options }: { label: string; value: string; onChange: (value: string) => void; options: readonly (string | [string,string])[] }) {
  return <label className="field">{label}<span className="select-wrap"><select value={value} onChange={e => onChange(e.target.value)}>
    {options.map(option => typeof option === 'string' ? <option key={option} value={option}>{option || 'すべて'}</option> : <option key={option[0]} value={option[0]}>{option[1]}</option>)}
  </select><ChevronDown size={15}/></span></label>
}
export function Empty({ title, children, icon: Icon = Inbox }: { title: string; children?: ReactNode; icon?: LucideIcon }) {
  return <div className="empty"><span className="icon-tile"><Icon size={23}/></span><strong>{title}</strong>{children}</div>
}
export function Flash({ children, error = false }: { children: ReactNode; error?: boolean }) {
  return <div className={'flash' + (error ? ' error' : '')} role={error ? 'alert' : 'status'}>{children}</div>
}
export function Dialog({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current
    dialog?.showModal()
    return () => dialog?.close()
  }, [])
  return <dialog ref={ref} className="dialog" onCancel={e => { e.preventDefault(); close() }} aria-labelledby="dialog-title">
    <header className="dialog-head"><h2 id="dialog-title">{title}</h2><IconButton icon={X} label="閉じる" onClick={close}/></header>
    <div className="dialog-content">{children}</div>
  </dialog>
}
export function Chips({ values, chosen, set }: { values: readonly string[]; chosen: string[]; set: (choices: string[]) => void }) {
  return <div className="chips">{values.map(value =>
    <button key={value} type="button" className={'chip' + (chosen.includes(value) ? ' selected' : '')} aria-pressed={chosen.includes(value)} onClick={() => set(chosen.includes(value) ? chosen.filter(x=>x!==value) : [...chosen,value])}>{value}</button>)}</div>
}
export function Progress({ value, label }: { value: number; label: string }) {
  return <div className="progress" role="progressbar" aria-valuenow={Math.min(100,Math.max(0,value))} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
    <span style={{ width: Math.min(100,Math.max(0,value))+'%' }}/>
  </div>
}
export function errorText(error: unknown) {
  return error instanceof Error ? error.message : '処理中にエラーが発生しました。もう一度お試しください。'
}
