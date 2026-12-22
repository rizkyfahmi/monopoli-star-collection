// Menggabungkan seluruh web menjadi 1 file: star-collection.html
// Jalankan: npm run satu-file
import { readFile, rm, writeFile } from 'node:fs/promises'
import { build } from 'vite'

const result = await build({
  logLevel: 'warn',
  build: {
    write: false,
    modulePreload: false,
    assetsInlineLimit: 100_000_000,
    rolldownOptions: { output: { codeSplitting: false } },
  },
})

const files = [result].flat().flatMap((item) => item.output)
const code = files.filter((f) => f.type === 'chunk').map((f) => f.code).join('\n')
const css = files.filter((f) => f.fileName.endsWith('.css')).map((f) => f.source).join('\n')
let html = String(files.find((f) => f.fileName === 'index.html').source)

// Fungsi dipakai sebagai pengganti agar tanda "$" di dalam kode tidak diubah.
html = html
  .replace(/<script type="module"[^>]*><\/script>/g, '')
  .replace(/<link rel="stylesheet"[^>]*href="\/assets\/[^>]*>/g, () => `<style>${css}</style>`)
  .replace('</body>', () => `<script type="module">${code.replaceAll('</script', '<\\/script')}</script></body>`)

await writeFile('star-collection.html', html)
await rm('dist', { recursive: true, force: true })
console.log('Selesai: star-collection.html (' + Math.round(html.length / 1024) + ' KB)')

