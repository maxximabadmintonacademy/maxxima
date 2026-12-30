// Warna & label status perlawanan — sama di meja kawalan, papan live, umpire & "Perlawanan Saya".
export const ST = {
  waiting: { label: 'Menunggu', color: '#94a3b8' },
  hold:    { label: 'Ditahan', color: '#b45309' },
  soon:    { label: 'Bersedia', color: '#0ea5e9' },
  call1:   { label: '1st Call', color: '#2563eb' },
  call2:   { label: '2nd Call', color: '#f59e0b' },
  call3:   { label: 'LAST CALL', color: '#dc2626', blink: true },
  present: { label: 'Pemain di court', color: '#0d9488' },
  live:    { label: 'Sedang berjalan', color: '#16a34a', dot: true },
  decided: { label: 'Menunggu pengesahan', color: '#7c3aed' },
  done:    { label: 'Selesai', color: '#1e3a8a' },
  wo:      { label: 'Walkover', color: '#78716c' },
};
// m = tn_match_json; pos = kedudukan dalam giliran (1 = seterusnya); courts = bilangan court
export function stOf(m, pos, courts) {
  if (!m) return ST.waiting;
  if (m.status === 'walkover') return ST.wo;
  if (m.status === 'done') return ST.done;
  if (m.call_stage > 0) { if (m.decided) return ST.decided; if (m.started_at) return ST.live; if (m.present_at) return ST.present; return ST['call' + Math.min(m.call_stage, 3)] || ST.call1; }
  if (m.wait) return { ...ST.hold, label: 'Ditahan' };
  if (pos && courts && pos <= courts) return ST.soon;
  return ST.waiting;
}
export const stTag = (s, extra = '') => `<span class="mx-st${s.blink ? ' mx-blink' : ''}" style="background:${s.color}">${s.dot ? '<i class="mx-dot"></i>' : ''}${s.label}${extra}</span>`;
export const stCss = `.mx-st{display:inline-flex;align-items:center;gap:5px;color:#fff;font-size:11px;font-weight:800;border-radius:6px;padding:2px 8px;white-space:nowrap;letter-spacing:.02em}
.mx-dot{width:7px;height:7px;border-radius:50%;background:#fff;display:inline-block;animation:mxp 1.1s infinite}@keyframes mxp{50%{opacity:.25}}
.mx-blink{animation:mxb 1s infinite}@keyframes mxb{50%{filter:brightness(1.35)}}
.mx-legend{display:flex;flex-wrap:wrap;gap:6px;align-items:center;font-size:11.5px}`;
export const legend = (keys = ['waiting', 'soon', 'hold', 'call1', 'call2', 'call3', 'present', 'live', 'decided', 'done', 'wo']) => `<div class="mx-legend">${keys.map(k => stTag(ST[k])).join('')}</div>`;
