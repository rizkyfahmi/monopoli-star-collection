import { Search, X } from 'lucide-react'

interface Props {
  value: string
  onChange: (value: string) => void
}

export default function SearchBar({ value, onChange }: Props) {
  return (
    <div className="relative">
      <Search className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-slate-400" aria-hidden />
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Cari mini game…"
        aria-label="Cari mini game"
        autoComplete="off"
        enterKeyHint="search"
        className="h-14 w-full rounded-2xl border border-ink-700 bg-ink-900 pl-12 pr-12 text-base text-slate-100 placeholder:text-slate-500 focus:border-star-400 focus:outline-none focus:ring-2 focus:ring-star-400/30 [&::-webkit-search-cancel-button]:hidden"
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange('')}
          aria-label="Hapus pencarian"
          className="absolute right-1.5 top-1/2 flex size-11 -translate-y-1/2 items-center justify-center rounded-full text-slate-400 active:bg-ink-800"
        >
          <X className="size-5" aria-hidden />
        </button>
      )}
    </div>
  )
}

