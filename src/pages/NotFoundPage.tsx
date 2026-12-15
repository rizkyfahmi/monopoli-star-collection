import { Link } from 'react-router-dom'
import { Compass } from 'lucide-react'
import EmptyState from '../components/EmptyState'

export default function NotFoundPage() {
  return (
    <div className="flex flex-1 flex-col justify-center gap-5">
      <EmptyState icon={Compass} title="Halaman tidak ditemukan">
        Alamat yang dibuka tidak tersedia.
      </EmptyState>
      <Link to="/" className="flex min-h-14 items-center justify-center rounded-2xl bg-star-400 font-bold text-ink-950 active:scale-[0.98]">
        Ke halaman awal
      </Link>
    </div>
  )
}

