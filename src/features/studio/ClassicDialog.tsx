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
}: {
  title: string
  children: ReactNode
  onClose: () => void
  wide?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return (
    <dialog
      className={cx('classic classic-dialog', wide && 'wide')}
      ref={ref}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
    >
      <div className="classic-title">
        <span>{title}</span>
        <button aria-label={`Close ${title}`} onClick={onClose}>
          ×
        </button>
      </div>
      <div className="dialog-body">{children}</div>
    </dialog>
  )
}
