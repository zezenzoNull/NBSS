import { useEffect, useRef, type ReactNode } from 'react'
import { Button, cx } from '../../components/ui'

export function ClassicButton({ className, ...props }: React.ComponentProps<typeof Button>) {
  return <Button {...props} className={cx('classic-button', className)} />
}
export default function ClassicDialog({
  title,
  children,
  onClose,
  wide = false,
  modeless = false,
}: {
  title: string
  children: ReactNode
  onClose: () => void
  wide?: boolean
  modeless?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const drag = useRef<{ x: number; y: number; left: number; top: number } | null>(null)
  useEffect(() => {
    const dialog = ref.current!
    if (modeless) dialog.show()
    else dialog.showModal()
    return () => dialog.close()
  }, [modeless])
  return (
    <dialog
      className={cx('classic classic-dialog', wide && 'wide', modeless && 'classic-modeless')}
      ref={ref}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && modeless) { e.preventDefault(); e.stopPropagation(); onClose() }
        if (e.key === 'Enter' && !(e.target as HTMLElement).closest('form,button,select,textarea')) {
          e.preventDefault()
          ref.current?.querySelector<HTMLButtonElement>('.dialog-buttons button:not(:disabled), .dialog-footer button:not(:disabled)')?.click()
        }
      }}
    >
      <div className="classic-title" onPointerDown={(e) => {
        if (!modeless || (e.target as HTMLElement).closest('button')) return
        const rect = ref.current!.getBoundingClientRect()
        drag.current = { x: e.clientX, y: e.clientY, left: rect.left, top: rect.top }
        e.currentTarget.setPointerCapture(e.pointerId)
      }} onPointerMove={(e) => {
        if (!drag.current || !ref.current) return
        const d = drag.current, dialog = ref.current
        dialog.style.left = `${Math.max(0, Math.min(innerWidth - dialog.offsetWidth, d.left + e.clientX - d.x))}px`
        dialog.style.top = `${Math.max(0, Math.min(innerHeight - dialog.offsetHeight, d.top + e.clientY - d.y))}px`
        dialog.style.right = 'auto'
      }} onPointerUp={() => { drag.current = null }} onPointerCancel={() => { drag.current = null }}>
        <span>{title}</span>
        <button aria-label={`Close ${title}`} onClick={onClose}>
          ×
        </button>
      </div>
      <div className="dialog-body">{children}</div>
    </dialog>
  )
}
