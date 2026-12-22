/**
 * Mematikan zoom di seluruh web (cubit dua jari, ketuk dua kali, Ctrl + roda mouse,
 * Ctrl +/-/0). Scroll halaman dikunci khusus saat minigame berjalan
 * (lihat LandscapeStage dan kelas "game-lock" di index.css).
 */
export function installZoomLock(): void {
  const stop = (event: Event) => event.preventDefault()

  // Safari iOS mengabaikan user-scalable=no, jadi gesture cubit diblokir manual.
  document.addEventListener('gesturestart', stop, { passive: false })
  document.addEventListener('gesturechange', stop, { passive: false })
  document.addEventListener('gestureend', stop, { passive: false })

  document.addEventListener(
    'touchmove',
    (event) => {
      if (event.touches.length > 1) event.preventDefault()
    },
    { passive: false },
  )

  // Ketuk dua kali cepat = zoom di beberapa browser.
  let lastTouchEnd = 0
  document.addEventListener(
    'touchend',
    (event) => {
      const now = Date.now()
      if (now - lastTouchEnd < 320) event.preventDefault()
      lastTouchEnd = now
    },
    { passive: false },
  )

  // Desktop: Ctrl + roda mouse dan Ctrl +/-/0.
  window.addEventListener('wheel', (event) => { if (event.ctrlKey) event.preventDefault() }, { passive: false })
  window.addEventListener('keydown', (event) => {
    if ((event.ctrlKey || event.metaKey) && ['+', '=', '-', '_', '0'].includes(event.key)) {
      event.preventDefault()
    }
  })
}

