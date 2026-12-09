import { useEffect, useRef, type ReactNode } from 'react'
import { Link } from 'react-router-dom'

export function Back({ to, label, state }: { to: string; label: string; state?: Record<string, unknown> }) {
  if (label === 'Home') {
    return (
      <Link to={to} state={state} className="btn back home-icon" aria-label="Home" title="Home">
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="m3 10 9-7 9 7M5 9v12h14V9M9 21v-7h6v7" />
        </svg>
      </Link>
    )
  }
  return <Link to={to} state={state} className="btn back">← {label}</Link>
}

export function Modal({ title, lead, onClose, className, children }: { title: string; lead?: string; onClose: () => void; className?: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null
    ref.current?.querySelector<HTMLElement>('input, textarea, select, button')?.focus()
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onCloseRef.current()
    window.addEventListener('keydown', key)
    return () => { window.removeEventListener('keydown', key); prev?.focus() }
  }, [])
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal${className ? ` ${className}` : ''}`} role="dialog" aria-modal="true" aria-label={title} ref={ref}>
        <h2>{title}</h2>
        {lead && <p className="lead">{lead}</p>}
        {children}
      </div>
    </div>
  )
}

export const Splash = ({ text = 'Loading…' }: { text?: string }) => (
  <div className="splash" role="status" aria-live="polite">
    <span className="splash-loader" aria-hidden="true"><i /><i /><i /></span>
    <span>{text}</span>
  </div>
)
