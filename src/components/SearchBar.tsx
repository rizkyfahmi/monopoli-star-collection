import { useRef } from 'react'
import { X } from 'lucide-react'
import pirateSearchBar from '../assets/pirate-search-bar.png'

interface Props {
  value: string
  onChange: (value: string) => void
}

/** Input pencarian bergaya papan kayu & perkamen bajak laut HD. */
export default function SearchBar({ value, onChange }: Props) {
  const inputRef = useRef<HTMLInputElement>(null)

  return (
    <div className="relative mx-auto w-full max-w-[23rem] sm:max-w-[26rem] lg:-mt-2 lg:max-w-[27.5rem] xl:-mt-6 xl:max-w-[29rem]">
      <div className="pirate-search-float relative aspect-[1928/426] w-full select-none">
        <img
          src={pirateSearchBar}
          alt=""
          aria-hidden
          draggable={false}
          className="pointer-events-none h-full w-full select-none object-contain"
        />

        {/* Area input interaktif tepat di atas perkamen bersih */}
        <div className="absolute left-[22%] right-[19%] top-[36%] bottom-[23%] flex items-center">
          <input
            ref={inputRef}
            type="search"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder="Cari mini game..."
            aria-label="Cari mini game"
            autoComplete="off"
            enterKeyHint="search"
            className="font-pirate-ui h-full min-w-0 flex-1 bg-transparent pl-1 pr-1.5 text-[clamp(0.75rem,2vw,0.98rem)] font-bold text-[#2f1606] placeholder:text-[#4a250b]/85 focus:outline-none [&::-webkit-search-cancel-button]:hidden"
          />

          {value && (
            <button
              type="button"
              onClick={() => {
                onChange('')
                inputRef.current?.focus()
              }}
              aria-label="Hapus pencarian"
              className="flex size-11 shrink-0 items-center justify-center rounded-full text-[#3b1503] transition active:scale-95"
            >
              <span className="flex size-6 items-center justify-center rounded-full bg-amber-950/15 hover:bg-amber-950/25 sm:size-7">
                <X className="size-3.5 stroke-[2.6]" aria-hidden />
              </span>
            </button>
          )}
        </div>

        {/* Tombol lingkaran kaca pembesar jingga di kanan */}
        <button
          type="button"
          onClick={() => inputRef.current?.focus()}
          aria-label="Fokus kolom pencarian"
          className="absolute right-[5%] top-[25%] h-[58%] w-[12%] cursor-pointer rounded-full focus:outline-none focus-visible:ring-4 focus-visible:ring-yellow-300"
        />
      </div>
    </div>
  )
}

