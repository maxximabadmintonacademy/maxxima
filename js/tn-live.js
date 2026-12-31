// Papan langsung kejohanan: live.html?t=SLUG  (tambah &tv=1 untuk skrin TV dewan)
// Tab: Court (skor langsung) · Giliran (perlawanan seterusnya + anggaran masa) · Keputusan · Saya (perlawanan saya + notifikasi panggilan)
import { CONFIG } from './config.js';
import { stOf, stTag, stCss, legend } from './tn-status.js';
import { loadSponsors, sponsorStrip, trialCard } from './tn-promo.js';
let SPONS = [];

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const Q = new URLSearchParams(location.search), TV = Q.get('tv') === '1';
let slug = Q.get('t') || ''; try { if (slug) localStorage.setItem('tn_live_slug', slug); else slug = localStorage.getItem('tn_live_slug') || ''; } catch { /* abaikan */ }
const toast = (m, bad) => { const e = $('#toast'); e.textContent = m; e.className = 'toast show' + (bad ? ' bad' : ''); clearTimeout(e._t); e._t = setTimeout(() => (e.className = 'toast'), 4500); };
const hm = v => (v ? String(v).slice(0, 5) : '');
const ago = iso => { if (!iso) return ''; const s = Math.max(0, Math.round((Date.now() - new Date(iso)) / 1000)); return s < 60 ? s + 's' : Math.floor(s / 60) + ' min'; };
const STG = { 1: ['1st Call', '#2563eb'], 2: ['2nd Call', '#d97706'], 3: ['LAST CALL', '#dc2626'] };
let client, D = null, ME = null, TAB = location.hash === '#saya' ? 'saya' : 'court', LASTSTAGE = {}, PUSH = 'unknown';
const rpc = async (fn, args) => { const { data, error } = await client.rpc(fn, args); if (error) throw error; return data; };
const cred = () => { try { return JSON.parse(localStorage.getItem('tn_me_' + slug) || sessionStorage.getItem('tn_pl') || 'null'); } catch { return null; } };

const pName = (m, s) => esc(s === 'a' ? m.a : m.b);
function courtCard(c, m, tv) {
  if (!m) return `<div class="ct free"><div class="h"><b>Court ${c}</b><span class="muted" style="font-size:12px">${tv ? '' : 'Kosong'}</span></div><div class="c">—</div></div>`;
  const live = !!m.started_at, st = stOf(m);
  return `<div class="ct" style="border-left:6px solid ${st.color}"><div class="h"><b>Court ${c}</b>${stTag(st)}</div><div class="c">${esc(m.cat)} · ${esc(m.round || '')}</div>
    <div class="pl ${m.pts_a > m.pts_b ? 'w' : ''}"><span>${pName(m, 'a')}</span><b>${live ? m.pts_a : ''}</b></div><div class="pl ${m.pts_b > m.pts_a ? 'w' : ''}"><span>${pName(m, 'b')}</span><b>${live ? m.pts_b : ''}</b></div></div>`;
}
const qRow = (m, i) => `<div class="row" style="border-left:5px solid ${stOf(m, i + 1, D?.t?.courts).color}"><div class="n">${i + 1}</div><div class="m"><b>${esc(m.a)}</b> vs <b>${esc(m.b)}</b><small>${esc(m.cat)} · ${esc(m.round || '')}</small><div style="margin-top:4px">${stTag(stOf(m, i + 1, D?.t?.courts))}${m.wait ? ` <small style="display:inline;color:#b45309">${esc(m.wait)}</small>` : ''}</div></div><div class="t">~${hm(m.play_time) || '—'}</div></div>`;
const dRow = m => { const wA = m.winner === m.entry_a; return `<div class="row" style="border-left:5px solid ${stOf(m).color}"><div class="m">${stTag(stOf(m))} <b>${esc(wA ? m.a : m.b)}</b> <span class="muted">menang</span> ${esc(m.score || '')}<small>vs ${esc(wA ? m.b : m.a)} · ${esc(m.cat)} · ${esc(m.round || '')} · C${esc(m.court || '')}</small></div></div>`; };

function mine() {
  const id = ME?.entry?.id; if (!id || !D) return null;
  const has = m => m.entry_a === id || m.entry_b === id;
  const a = (D.active || []).find(has); if (a) return { kind: 'active', m: a };
  const qi = (D.queue || []).findIndex(has); if (qi >= 0) return { kind: 'queue', m: D.queue[qi], pos: qi + 1 };
  return null;
}
function sayaView() {
  if (!ME) return `<div class="box"><h3 style="margin:0 0 4px">Perlawanan saya</h3><p class="muted" style="font-size:13px;margin:0 0 12px">Masukkan no. rujukan pendaftaran dan no. WhatsApp penjaga untuk lihat bila anda bermain dan terima panggilan court di telefon.</p>
    <form id="me"><label class="f">No. rujukan<input name="ref" style="text-transform:uppercase" placeholder="FLYT-7K2Q9M" required></label><label class="f">No. WhatsApp penjaga<input name="phone" inputmode="tel" placeholder="012-3456789" required></label><button class="b w">Lihat perlawanan saya</button></form></div>`;
  const e = ME.entry, x = mine(), done = [...(D?.done || [])].filter(m => m.entry_a === e.id || m.entry_b === e.id);
  let card = '';
  if (x?.kind === 'active') { const m = x.m, opp = m.entry_a === e.id ? m.b : m.a;
    card = m.started_at ? `<div class="call live"><div style="font-size:13px;font-weight:800;opacity:.85">SEDANG BERMAIN · COURT ${esc(m.court)}</div><div class="big">${m.entry_a === e.id ? m.pts_a : m.pts_b} – ${m.entry_a === e.id ? m.pts_b : m.pts_a}</div><div>vs ${esc(opp)}</div></div>`
      : `<div class="call c${m.call_stage}"><div style="font-size:14px;font-weight:800">${(STG[m.call_stage] || STG[1])[0]}</div><div class="big">COURT ${esc(m.court)}</div><div style="font-weight:700">SILA KE COURT SEKARANG</div><div style="font-size:13px;margin-top:6px;opacity:.9">vs ${esc(opp)} · ${esc(m.cat)} · dipanggil ${ago(m.called_at)} lalu</div></div>`; }
  else if (x?.kind === 'queue') { const m = x.m, opp = m.entry_a === e.id ? m.b : m.a;
    card = `<div class="call soon"><div style="font-size:13px;font-weight:800;opacity:.85">PERLAWANAN SETERUSNYA</div><div class="big">#${x.pos} dalam giliran</div><div>vs ${esc(opp)} · ${esc(m.round || '')}</div><div style="font-size:13px;margin-top:6px;opacity:.9">Anggaran ${hm(m.play_time) || '—'} · ${x.pos <= (D.t.courts || 10) ? 'Bersedia — anda akan dipanggil tidak lama lagi' : 'Berada dalam dewan sekurang-kurangnya 45 minit lebih awal'}</div></div>`; }
  else card = `<div class="box"><b>Tiada perlawanan menunggu.</b><div class="muted" style="font-size:13px">${done.length ? (done[0].winner === e.id ? 'Tahniah! Tunggu lawan pusingan seterusnya ditentukan.' : 'Terima kasih kerana menyertai.') : 'Cabutan/jadual belum diterbitkan atau lawan anda belum ditentukan.'}</div></div>`;
  const pushBox = PUSH === 'on' ? `<div class="box" style="background:#f0fdf4;border-color:#bbf7d0"><b>🔔 Notifikasi panggilan aktif</b><div class="muted" style="font-size:13px">Telefon ini akan berbunyi bila anda dipanggil (1st, 2nd & Last Call), walaupun halaman ditutup.</div></div>`
    : PUSH === 'ios' ? `<div class="box" style="background:#fff7e0;border-color:#f5d48a"><b>🔔 iPhone: tambah ke Skrin Utama dahulu</b><div class="muted" style="font-size:13px">Tekan butang Kongsi (⬆) → "Add to Home Screen", buka "Kejohanan" dari skrin utama, kemudian tekan "Hidupkan notifikasi".</div></div>`
    : PUSH === 'denied' ? `<div class="box" style="background:#fef2f2;border-color:#fecaca"><b>Notifikasi disekat</b><div class="muted" style="font-size:13px">Benarkan notifikasi untuk laman ini dalam tetapan pelayar, kemudian muat semula.</div></div>`
    : PUSH === 'none' ? `<div class="box"><b>Pelayar ini tidak menyokong notifikasi.</b><div class="muted" style="font-size:13px">Biarkan halaman ini terbuka — ia akan berbunyi bila anda dipanggil.</div></div>`
    : `<div class="box"><b>🔔 Terima panggilan court di telefon</b><div class="muted" style="font-size:13px;margin:4px 0 10px">Percuma. Telefon berbunyi bila anda dipanggil, walaupun halaman ditutup.</div><button class="b lime w" data-push>Hidupkan notifikasi</button></div>`;
  return `<div class="box" style="display:flex;gap:10px;align-items:center"><div style="flex:1"><b style="font-size:16px">${esc(e.name)}</b><div class="muted" style="font-size:12.5px">${esc(ME.cat?.name || '')} · ${esc(e.ref)}</div></div><button class="b out" data-out style="padding:8px 12px">Tukar</button></div>
    ${card}${pushBox}${done.length ? `<h3 style="font-size:15px">Keputusan saya</h3>${done.map(dRow).join('')}` : ''}`;
}

function view() {
  if (!D) return '<div class="empty">Memuatkan…</div>';
  if (D.hidden) return `<div class="hd"><h1>${esc(D.t.name)}</h1></div><div class="empty">Jadual & skor langsung akan dipaparkan pada hari kejohanan.</div>`;
  const T = D.t, act = new Map((D.active || []).map(m => [String(m.court), m])), courts = Array.from({ length: T.courts || 10 }, (_, i) => String(i + 1));
  const calls = (D.calls || []).filter(c => c.stage >= 1 && c.stage <= 3).slice(0, 8);
  const head = `<div class="hd"><h1>${T.live_ops ? '<span class="live-dot"></span>' : ''}${esc(T.name)}</h1><div class="sub">${act.size} court sedang digunakan · ${(D.queue || []).length} dalam giliran · ${(D.done || []).length ? 'keputusan terkini dikemas kini' : 'skor dikemas kini setiap 5 saat'}</div>
    <div class="tabs">${[['court', 'Court'], ['giliran', 'Giliran'], ['keputusan', 'Keputusan'], ['saya', 'Saya 🔔']].map(([k, l]) => `<button class="${TAB === k ? 'on' : ''}" data-tab="${k}">${l}</button>`).join('')}</div></div>`;
  if (TV) return `${head}<div class="tvg"><div class="tvc" style="--cols:${courts.length > 8 ? 5 : 4}">${courts.map(c => courtCard(c, act.get(c), true)).join('')}</div>
    <div class="tvs"><h3>📣 PANGGILAN</h3>${calls.length ? calls.slice(0, 5).map(c => `<div class="row"><span class="tag" style="background:${(STG[c.stage] || STG[1])[1]}">${(STG[c.stage] || STG[1])[0]}</span><div class="m"><b>Court ${esc(c.court)}</b><small>${esc(String(c.msg).split(' · ')[0])}</small></div></div>`).join('') : '<div class="row"><div class="m"><small>—</small></div></div>'}
    <h3 style="margin-top:14px">⏭ SETERUSNYA</h3>${(D.queue || []).slice(0, 7).map(qRow).join('') || '<div class="row"><div class="m"><small>—</small></div></div>'}${sponsorStrip(SPONS, x => x, true)}</div></div>`;
  const body = TAB === 'court' ? `<style>${stCss}</style><div class="box" style="padding:10px 12px">${legend(['call1', 'call2', 'call3', 'present', 'live', 'decided'])}</div>${calls.length ? `<div class="box" style="padding:12px 14px"><b style="font-size:13px">📣 Panggilan terkini</b>${calls.slice(0, 4).map(c => `<div style="font-size:13px;margin-top:6px"><span class="tag" style="background:${(STG[c.stage] || STG[1])[1]}">${(STG[c.stage] || STG[1])[0]}</span> <b>Court ${esc(c.court)}</b> — ${esc(String(c.msg).split(' · ')[0])} <span class="muted">· ${ago(c.at)} lalu</span></div>`).join('')}</div>` : ''}<div class="grid">${courts.map(c => courtCard(c, act.get(c))).join('')}</div>`
    : TAB === 'giliran' ? ((D.queue || []).length ? `<style>${stCss}</style><div class="box" style="padding:10px 12px">${legend(['soon', 'waiting', 'hold'])}</div><p class="muted" style="font-size:12.5px;margin-top:0">Anggaran masa sahaja — perlawanan boleh dipanggil lebih awal. Berada dalam dewan 45 minit sebelum masa anggaran.</p>${D.queue.map(qRow).join('')}` : '<div class="empty">Tiada perlawanan dalam giliran.</div>')
    : TAB === 'keputusan' ? ((D.done || []).length ? `<style>${stCss}</style>` + D.done.map(dRow).join('') : '<div class="empty">Belum ada keputusan.</div>')
    : sayaView();
  return `${head}<div class="wrap">${body}${TAB === 'saya' && ME ? trialCard(x => x, 'live-' + slug) : ''}${sponsorStrip(SPONS)}<p style="text-align:center;font-size:12.5px;margin-top:10px"><a href="ranking.html">🏅 Ranking siri</a> · <a href="galeri.html?t=${encodeURIComponent(slug)}">📸 Galeri</a> · <a href="pemain.html">🔐 Akaun Pemain</a></p><p class="muted" style="font-size:11.5px;text-align:center;margin-top:16px"><a href="tournament.html?t=${encodeURIComponent(slug)}">← Halaman kejohanan</a></p></div>`;
}

function render() {
  const keep = document.activeElement?.closest?.('#me') ? new FormData($('#me')) : null;
  $('#app').innerHTML = view();
  if (keep) { const f = $('#me'); if (f) for (const [k, v] of keep.entries()) if (f[k]) f[k].value = v; }
  document.querySelectorAll('[data-tab]').forEach(b => b.addEventListener('click', () => { TAB = b.dataset.tab; history.replaceState(null, '', TAB === 'saya' ? '#saya' : location.pathname + location.search); render(); }));
  $('#me')?.addEventListener('submit', async e => { e.preventDefault(); const d = new FormData(e.target); await login(String(d.get('ref')).trim().toUpperCase(), String(d.get('phone')).trim()); });
  $('[data-out]')?.addEventListener('click', () => { ME = null; try { localStorage.removeItem('tn_me_' + slug); } catch { /* abaikan */ } render(); });
  $('[data-push]')?.addEventListener('click', enablePush);
}

async function login(ref, phone, silent) {
  try { const r = await rpc('public_tn_player', { p_ref: ref, p_phone: phone }); if (!r?.ok) { if (!silent) toast(r?.error || 'Tidak dijumpai', true); return; }
    ME = { ...r, ref, phone }; try { localStorage.setItem('tn_me_' + slug, JSON.stringify({ ref, phone })); } catch { /* abaikan */ }
    await checkPush(); render(); }
  catch (e) { if (!silent) toast(e.message || String(e), true); }
}

const b64u = s => { const p = '='.repeat((4 - s.length % 4) % 4), b = atob((s + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from([...b].map(c => c.charCodeAt(0))); };
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) && !window.navigator.standalone && !matchMedia('(display-mode: standalone)').matches;
async function checkPush() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) { PUSH = isIOS() ? 'ios' : 'none'; return; }
  if (Notification.permission === 'denied') { PUSH = 'denied'; return; }
  try { const reg = await navigator.serviceWorker.getRegistration('./'); const sub = await reg?.pushManager.getSubscription(); let on = false; try { on = localStorage.getItem('tn_push_' + slug) === ME?.entry?.ref; } catch { /* abaikan */ }
    PUSH = sub && Notification.permission === 'granted' && on ? 'on' : 'off'; } catch { PUSH = 'off'; }
}
async function enablePush() {
  try {
    const perm = await Notification.requestPermission(); if (perm !== 'granted') { PUSH = perm === 'denied' ? 'denied' : 'off'; render(); return toast('Notifikasi tidak dibenarkan', true); }
    const reg = await navigator.serviceWorker.register('sw.js', { scope: './' }); await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (!sub) { const r = await fetch(`${CONFIG.SUPABASE_URL}/functions/v1/push?action=key`); const key = (await r.json()).publicKey; sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64u(key) }); }
    await rpc('public_tn_push_sub', { p_ref: ME.ref, p_phone: ME.phone, p_sub: sub.toJSON() });
    try { localStorage.setItem('tn_push_' + slug, ME.entry.ref); } catch { /* abaikan */ }
    PUSH = 'on'; render(); toast('Notifikasi dihidupkan ✓ — anda akan dimaklumkan bila dipanggil');
    try { reg.showNotification('🔔 Notifikasi kejohanan aktif', { body: 'Anda akan terima 1st, 2nd & Last Call di telefon ini.', icon: 'assets/icon-192.png', tag: 'tn-test' }); } catch { /* abaikan */ }
  } catch (e) { toast(e.message || String(e), true); }
}

function alarm(stage) {
  try { navigator.vibrate?.(stage >= 3 ? [500, 200, 500, 200, 800] : [400, 150, 400]); } catch { /* abaikan */ }
  try { const a = new (window.AudioContext || window.webkitAudioContext)(); [0, 0.35, 0.7].slice(0, stage >= 3 ? 3 : 2).forEach(t0 => { const o = a.createOscillator(), g = a.createGain(); o.connect(g); g.connect(a.destination); o.frequency.value = 880; g.gain.value = 0.2; o.start(a.currentTime + t0); o.stop(a.currentTime + t0 + 0.25); }); setTimeout(() => a.close(), 1500); } catch { /* abaikan */ }
}
async function load() {
  try { D = await rpc('public_tn_live', { p_slug: slug }); } catch (e) { if (!D) { $('#app').innerHTML = `<div class="empty">${esc(e.message || e)}</div>`; } return; }
  if (!D) { $('#app').innerHTML = '<div class="empty">Kejohanan tidak dijumpai.</div>'; return; }
  document.title = (D.t?.name || 'Kejohanan') + ' · Skor Langsung';
  const x = mine(); if (x?.kind === 'active' && !x.m.started_at) { const k = x.m.id, s = x.m.call_stage; if ((LASTSTAGE[k] || 0) < s) { LASTSTAGE[k] = s; alarm(s); if (TAB !== 'saya') { TAB = 'saya'; } } }
  if (!document.activeElement?.closest?.('#me')) render();
}

(async () => {
  if (TV) document.body.classList.add('tv');
  if (!slug) { $('#app').innerHTML = '<div class="empty">Pautan kejohanan tidak lengkap.</div>'; return; }
  const { createClient } = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm');
  client = createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_ANON_KEY, { auth: { persistSession: false } });
  let c = cred();
  if (!c) { try { const tk = localStorage.getItem('mx_pl_tok'); if (tk) { const me = await rpc('public_pl_me', { p_token: tk }); const e = (me?.entries || []).find(x => x.t?.slug === slug && x.status !== 'withdrawn'); if (e) c = { ref: e.ref, phone: me.player.phone }; } } catch { /* abaikan */ } }
  if (c?.ref && c?.phone) await login(c.ref, c.phone, true);
  SPONS = await loadSponsors(client, slug);
  await load();
  setInterval(load, TV ? 5000 : 6000);
  if (TV) { try { await navigator.wakeLock?.request('screen'); } catch { /* abaikan */ } }
})();
