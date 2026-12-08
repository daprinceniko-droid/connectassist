import { useEffect, useLayoutEffect, useRef, useState } from 'react'

export default function NotesBox({ value, onSave, white = false, rows }: { value: string; onSave: (v: string) => Promise<boolean>; white?: boolean; rows?: number }) {
  const [v, setV] = useState(value)
  const [isDirty, setIsDirty] = useState(false)
  const dirty = useRef(false)
  const textarea = useRef<HTMLTextAreaElement>(null)
  const latest = useRef({ v, onSave }); latest.current = { v, onSave }
  useEffect(() => () => {
    if (dirty.current) void latest.current.onSave(latest.current.v)
  }, [])
  useLayoutEffect(() => {
    if (!white || !textarea.current) return
    textarea.current.style.height = 'auto'
    textarea.current.style.height = `${textarea.current.scrollHeight}px`
  }, [v, white])
  const change = (nv: string) => {
    setV(nv); setIsDirty(true); dirty.current = true
  }
  return (
    <>
      <textarea ref={textarea} className={white ? 'white-box' : 'notes-area'} maxLength={white ? 2000 : undefined}
        style={white ? { width: '100%', border: 0, minHeight: 90, resize: 'none', overflow: 'hidden', font: 'inherit' } : undefined}
        rows={rows} aria-label="Notes" placeholder="Anything else..." value={v} onChange={(e) => change(e.target.value)} />
      {isDirty && <div className="notes-box-footer"><p className="saved" aria-live="polite">Unsaved changes</p></div>}
    </>
  )
}
