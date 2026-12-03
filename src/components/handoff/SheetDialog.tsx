import { useEffect, useRef, type ReactNode } from 'react'

/** 与 RecordEditor 一致的右侧抽屉式弹窗 */
export default function SheetDialog({ title, onClose, children, testId }: {
  title: string
  onClose: () => void
  children: ReactNode
  testId?: string
}) {
  const dialog = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    dialog.current?.querySelector<HTMLElement>('input,select,textarea,button')?.focus()
    return () => previous?.focus()
  }, [])
  return <div className="edit-layer" data-testid={testId} onKeyDown={event => { if (event.key === 'Escape') onClose() }}>
    <section className="edit-sheet ho-sheet" role="dialog" aria-modal="true" aria-labelledby="ho-dialog-heading" ref={dialog}>
      <div className="editor-title">
        <h2 id="ho-dialog-heading">{title}</h2>
        <button type="button" className="app-button secondary small-button" onClick={onClose}>关闭</button>
      </div>
      {children}
    </section>
  </div>
}
