import type { ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'

interface Props {
  icon: LucideIcon
  title: string
  children?: ReactNode
}

export default function EmptyState({ icon: Icon, title, children }: Props) {
  return (
    <div className="animate-rise flex flex-col items-center rounded-2xl border border-dashed border-ink-700 px-6 py-12 text-center">
      <Icon className="size-10 text-slate-500" aria-hidden />
      <h2 className="mt-3 text-lg font-semibold">{title}</h2>
      {children && <p className="mt-1 text-sm text-slate-400">{children}</p>}
    </div>
  )
}

