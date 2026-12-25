import{l as e}from"./index-ndytXMZ6.js";var t=.85,n=new Set([`COUNTDOWN`,`PAUSED`,`FINISHED`,`GAME_OVER`,`MENU`,`INTRO`]);function r(e,t,r){return e===`COUNTDOWN`?String(Math.min(3,Math.max(1,Math.ceil(t)))):r>0&&!n.has(e)?`GO`:null}var i=e=>e===`PLAYING`||e===`COUNTDOWN`;function a(e,t,n){if(e!==`COUNTDOWN`||t!==`locked`)return n;let r={};for(let e of Object.keys(n))r[e]={x:0,y:0};return r}var o=e(),s=`
@keyframes start-countdown-pop {
  0% { transform: scale(0.55); opacity: 0; }
  35% { transform: scale(1.08); opacity: 1; }
  100% { transform: scale(1); opacity: 1; }
}
.start-countdown-label {
  font-family: 'Bricolage Grotesque', Impact, system-ui, sans-serif;
  font-size: clamp(4.5rem, 24vmin, 10rem);
  font-weight: 800;
  line-height: 1;
  letter-spacing: -0.04em;
  text-transform: uppercase;
  color: #f4e7d7;
  text-shadow: 0 8px 0 rgba(0, 0, 0, 0.35), 0 0 70px rgba(255, 122, 47, 0.35);
  animation: start-countdown-pop 0.9s cubic-bezier(0.22, 1, 0.36, 1) both;
}
@media (prefers-reduced-motion: reduce) {
  .start-countdown-label { animation: none; }
}
`;function c({phase:e,countdown:t,goFlash:n,hint:i,hidden:a}){let c=a?null:r(e,t,n);return c?(0,o.jsxs)(`div`,{className:`pointer-events-none absolute inset-0 z-30 flex flex-col items-center justify-center gap-3`,style:{background:e===`COUNTDOWN`?`radial-gradient(circle at center, rgba(0,0,0,0.32), transparent 62%)`:void 0},"aria-live":`polite`,children:[(0,o.jsx)(`style`,{children:s}),(0,o.jsx)(`span`,{className:`start-countdown-label`,children:c},c),i&&e===`COUNTDOWN`?(0,o.jsx)(`div`,{children:i}):null]}):null}function l({children:e}){return(0,o.jsx)(`p`,{className:`rounded-full bg-black/45 px-4 py-1 text-[11px] font-bold uppercase tracking-[0.16em] text-[#f4e7d7]`,children:e})}export{a,i,l as n,t as r,c as t};