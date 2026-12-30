// Halaman umpire: umpire.html?t=SLUG&k=KUNCI&c=COURT
// Umpire tekan sebelah pemain untuk +1 mata. Skor terus ke papan langsung, meja kawalan & telefon pemain.
// Bila perlawanan selesai → "Sahkan keputusan" → pemenang naik pusingan & court diisi perlawanan seterusnya (1st Call automatik).
import { CONFIG } from './config.js';

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const Q = new URLSearchParams(location.search), slug = Q.get('t') || '', key = Q.get('k') || '', court = Q.get('c') || '';
const toast = (m, bad) => { const e = $('#toast'); e.textContent = m; e.className = 'toast show' + (bad ? ' bad' : ''); clearTimeout(e._t); e._t = setTimeout(() => (e.className = 'toast'), 3500); };
let client, S = null, busy = false, SWAP = false, POLL = null, LASTINT = null;
try { SWAP = localStorage.getItem('ump_swap_' + court) === '1'; } catch { /* abaikan */ }
const rpc = async (fn, args) => { const { data, error } = await client.rpc(fn, args); if (error) throw error; return data; };
const ago = iso => { if (!iso) return ''; const s = Math.max(0, Math.round((Date.now() - new Date(iso)) / 1000)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
const STG = { 1: ['1st Call', '#2563eb'], 2: ['2nd Call', '#d97706'], 3: ['LAST CALL', '#dc2626'] };
const vib = ms => { try { navigator.vibrate?.(ms); } catch { /* abaikan */ } };

function graph(r) {
  if (!r) return '';
  let d = 0, mx = 1; const pts = [[0, 0]];
  [...r].forEach((ch, i) => { d += ch === 'a' ? 1 : -1; mx = Math.max(mx, Math.abs(d)); pts.push([i + 1, d]); });
  const W = 300, H = 46, n = Math.max(r.length, 10), p = pts.map(([x, y]) => `${(x / n * W).toFixed(1)},${(H / 2 - y / mx * (H / 2 - 4)).toFixed(1)}`).join(' ');
  return `<svg class="lg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><line x1="0" y1="${H / 2}" x2="${W}" y2="${H / 2}" stroke="#2a3f75" stroke-width="1"/><polyline points="${p}" fill="none" stroke="#c6f432" stroke-width="2"/></svg>`;
}

const GUIDE = `<div class="ov" data-gclose><div class="card" style="text-align:left;max-height:86vh;overflow:auto"><h2>📘 Panduan Umpire</h2>
  <ol style="padding-left:18px;font-size:14px;line-height:1.6;margin:10px 0">
  <li><b>Duduk di court anda sepanjang hari.</b> Buka pautan court anda sekali; skrin akan bertukar sendiri ke perlawanan seterusnya.</li>
  <li><b>Perlawanan muncul</b> bila court kosong. Sistem sudah buat 1st Call ke telefon pemain & meja kawalan. 2nd Call (3 min) & Last Call (6 min) juga automatik.</li>
  <li><b>Pemain sampai:</b> semak nama pemain/pasangan, toss, pemanasan 2 minit, kemudian tekan <b>▶ MULA PERLAWANAN</b>.</li>
  <li><b>Setiap mata:</b> tekan sebelah pemain yang menang rally (+1). Tersilap? Tekan <b>↶ Undo</b>.</li>
  <li><b>Rehat 15 mata:</b> skrin beri isyarat — rehat 60 saat, jurulatih boleh beri tunjuk ajar.</li>
  <li><b>30 mata = menang</b> (tiada deuce). Skrin keluar "Sahkan keputusan" — semak skor dengan kedua-dua pemain, kemudian tekan <b>Sahkan</b>.</li>
  <li><b>Selepas sahkan:</b> pemenang naik pusingan, keputusan keluar di website, perlawanan seterusnya terus dipanggil ke court anda.</li>
  <li><b>Pemain tidak hadir</b> 10 minit selepas 1st Call: tekan <b>Walkover</b> dan pilih pemenang — atau rujuk meja kawalan.</li>
  <li><b>Kecederaan / tarik diri</b> semasa main: tekan Walkover, pilih pemain yang meneruskan. Maklumkan meja kawalan.</li>
  <li><b>Masalah telefon/internet:</b> catat skor di kertas dan maklumkan meja kawalan — admin boleh masukkan skor dari dashboard.</li></ol>
  <button class="btn lime" style="width:100%" data-gclose>Faham</button></div></div>`;
function view() {
  if (!court) return `<div class="wait"><div style="font-size:15px">Pilih court anda</div><div class="courts">${Array.from({ length: S?.t?.courts || 10 }, (_, i) => `<a href="?t=${encodeURIComponent(slug)}&k=${encodeURIComponent(key)}&c=${i + 1}">C${i + 1}</a>`).join('')}</div></div>`;
  const T = S.t, m = S.match;
  if (!m) return `<div class="top"><div class="ct">COURT ${esc(court)}</div><div class="meta"><b>${esc(T.name)}</b><br>${T.live_ops ? 'Menunggu perlawanan seterusnya…' : 'Operasi langsung belum dimulakan oleh meja kawalan'}</div></div>
    <div class="wait"><div class="ct">🏸</div><div>Tiada perlawanan di court ini sekarang.<br>Halaman akan bertukar sendiri bila perlawanan dipanggil.</div></div>`;
  const live = !!m.started_at, games = m.games || [], wa = games.filter(g => g[0] > g[1]).length, wb = games.length - wa;
  const [L, R] = SWAP ? ['b', 'a'] : ['a', 'b'];
  const side = s => { const nm = s === 'a' ? m.a : m.b, cl = s === 'a' ? m.club_a : m.club_b, p = s === 'a' ? m.pts_a : m.pts_b, o = s === 'a' ? m.pts_b : m.pts_a, w = s === 'a' ? wa : wb;
    return `<button class="side ${s} ${p > o ? 'lead' : ''}" data-pt="${s}" ${m.decided ? 'disabled' : ''}><div class="nm">${esc(nm)}</div>${cl ? `<div class="cl">${esc(cl)}</div>` : ''}<div class="pt">${p}</div>${T.best_of > 1 ? `<div class="gw">Set dimenangi: ${w}</div>` : ''}<div class="plus">TEKAN +1</div></button>`; };
  const [cl, cc] = live ? ['LIVE', '#dc2626'] : m.present_at ? ['Hadir ✓', '#16a34a'] : STG[m.call_stage] || STG[1];
  const intv = T.interval, lead = Math.max(m.pts_a, m.pts_b);
  if (!live) return `<div class="top"><div class="ct">C${esc(court)}</div><div class="meta"><span class="tag" style="background:${cc}">${cl}</span>Dipanggil ${ago(m.called_at)} lalu<br><b>${esc(m.cat)}</b> · ${esc(m.round || '')}</div><button class="btn sm out" data-guide>📘</button></div>
    <div class="wait" style="justify-content:flex-start;gap:14px;padding-top:10px">
      <div class="card" style="text-align:left"><div style="font-size:12px;color:#b8c4e6;font-weight:800;letter-spacing:.06em">PERLAWANAN SETERUSNYA DI COURT INI</div>
        <div style="font-size:19px;font-weight:800;margin-top:8px">${esc(m.a)}</div>${m.club_a ? `<div style="font-size:12px;color:#b8c4e6">${esc(m.club_a)}</div>` : ''}
        <div style="margin:6px 0;color:#c6f432;font-weight:800">VS</div>
        <div style="font-size:19px;font-weight:800">${esc(m.b)}</div>${m.club_b ? `<div style="font-size:12px;color:#b8c4e6">${esc(m.club_b)}</div>` : ''}</div>
      <div class="note ${m.call_stage >= 3 ? 'warn' : ''}" style="width:100%;margin:0">1. Tunggu kedua-dua pemain/pasangan di court (panggilan dibuat automatik).<br>2. Semak nama, buat toss & pemanasan 2 minit.<br>3. Tekan <b>▶ MULA PERLAWANAN</b>.${m.call_stage >= 3 ? '<br><b>Last Call sudah dibuat.</b> Jika pemain tidak hadir dalam ' + 10 + ' minit dari 1st Call, beri walkover.' : ''}</div>
      <button class="btn lime" style="width:100%;font-size:18px;padding:18px" data-start>▶ MULA PERLAWANAN</button>
      <button class="btn out" style="width:100%" data-wo>Walkover / tarik diri</button></div>`;
  return `<div class="top"><div class="ct">C${esc(court)}</div><div class="meta"><span class="tag" style="background:${cc}">${cl}</span>${live ? 'Bermula ' + ago(m.started_at) + ' lalu' : 'Dipanggil ' + ago(m.called_at) + ' lalu'}<br><b>${esc(m.cat)}</b> · ${esc(m.round || '')} · ${T.points_to} mata, tiada setting</div>
      <button class="btn sm out" data-swap title="Tukar kedudukan di skrin">⇄</button><button class="btn sm out" data-guide>📘</button></div>
    ${lead === intv && LASTINT !== m.id + ':' + games.length ? `<div class="note ok">⏸ Rehat ${intv} mata — 60 saat. Jurulatih boleh memberi tunjuk ajar.</div>` : ''}
    <div class="board" style="margin-top:8px">${side(L)}${side(R)}</div>
    ${graph(m.rally)}
    ${games.length && T.best_of > 1 ? `<div class="note">Set: ${games.map(g => g.join('-')).join(' · ')}</div>` : ''}
    <div class="bar"><button class="btn out" data-undo ${!m.rally ? 'disabled' : ''}>↶ Undo</button><button class="btn out" data-wo>Walkover / tarik diri</button></div>
    ${m.decided ? `<div class="ov"><div class="card"><div style="font-size:40px">🏆</div><h2>${esc(m.decided === m.entry_a ? m.a : m.b)}</h2><div class="muted" style="color:#b8c4e6">menang</div>
      <div class="big">${games.map(g => g.join('–')).join(', ')}</div><button class="btn lime" style="width:100%" data-finish>Sahkan keputusan</button><button class="btn out" style="width:100%;margin-top:8px" data-undo>↶ Undo mata terakhir</button></div></div>` : ''}`;
}

function render() {
  $('#app').innerHTML = view();
  document.querySelectorAll('[data-pt]').forEach(b => b.addEventListener('click', () => act('point', b.dataset.pt)));
  document.querySelectorAll('[data-undo]').forEach(b => b.addEventListener('click', () => act('point', 'undo')));
  $('[data-present]')?.addEventListener('click', () => act('present'));
  $('[data-start]')?.addEventListener('click', () => act('start'));
  document.querySelectorAll('[data-guide]').forEach(b => b.addEventListener('click', () => { document.body.insertAdjacentHTML('beforeend', GUIDE); document.querySelectorAll('[data-gclose]').forEach(x => x.addEventListener('click', ev => { if (ev.target === x || x.tagName === 'BUTTON') document.querySelector('.ov[data-gclose]')?.remove(); })); }));
  $('[data-finish]')?.addEventListener('click', () => act('finish'));
  $('[data-swap]')?.addEventListener('click', () => { SWAP = !SWAP; try { localStorage.setItem('ump_swap_' + court, SWAP ? '1' : '0'); } catch { /* abaikan */ } render(); });
  $('[data-wo]')?.addEventListener('click', () => { const m = S.match; const w = prompt(`Walkover — siapa MENANG?\n1 = ${m.a}\n2 = ${m.b}\n(Kosongkan untuk batal)`); if (w === '1' || w === '2') act('wo', w === '1' ? 'a' : 'b'); });
}

async function act(kind, arg) {
  if (busy || !S?.match) return; busy = true; const id = S.match.id;
  try {
    if (kind === 'point') { vib(25); if (arg !== 'undo') { const m = S.match; if (arg === 'a') m.pts_a++; else m.pts_b++; render(); }
      S.match = await rpc('tn_ump_point', { p_m: id, p_key: key, p_side: arg });
      const lead = Math.max(S.match.pts_a, S.match.pts_b); if (lead === S.t.interval && arg !== 'undo') { vib([200, 100, 200]); } else LASTINT = null;
      if (S.match.decided) vib([300, 100, 300]); }
    else if (kind === 'present') S.match = await rpc('tn_ump_present', { p_m: id, p_key: key });
    else if (kind === 'start') { vib(60); S.match = await rpc('tn_ump_start', { p_m: id, p_key: key }); }
    else if (kind === 'finish') { await rpc('tn_ump_finish', { p_m: id, p_key: key }); toast('Keputusan disahkan ✓ — perlawanan seterusnya akan dipanggil'); await load(); }
    else if (kind === 'wo') { await rpc('tn_ump_walkover', { p_m: id, p_key: key, p_winner: arg }); toast('Walkover direkod'); await load(); }
  } catch (e) { toast(e.message || String(e), true); await load(); }
  busy = false; render();
}

async function load() {
  try { S = await rpc('tn_ump_state', { p_slug: slug, p_key: key, p_court: court || '0' }); }
  catch (e) { $('#app').innerHTML = `<div class="wait"><div class="ct">⚠️</div><div>${esc(e.message || e)}</div><div style="font-size:12px">Minta pautan umpire yang betul daripada meja kawalan.</div></div>`; return false; }
  return true;
}

(async () => {
  if (!(CONFIG.SUPABASE_URL && CONFIG.SUPABASE_ANON_KEY)) { $('#app').innerHTML = '<div class="wait">Konfigurasi Supabase tiada.</div>'; return; }
  const { createClient } = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm');
  client = createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_ANON_KEY, { auth: { persistSession: false } });
  if (!slug || !key) { $('#app').innerHTML = '<div class="wait"><div class="ct">⚠️</div><div>Pautan umpire tidak lengkap.</div></div>'; return; }
  if (await load()) { render(); try { if (!localStorage.getItem('ump_guide_seen')) { localStorage.setItem('ump_guide_seen', '1'); document.querySelector('[data-guide]')?.click(); } } catch { /* abaikan */ } }
  try { await navigator.wakeLock?.request('screen'); } catch { /* abaikan */ }
  document.addEventListener('visibilitychange', async () => { if (document.visibilityState === 'visible') { try { await navigator.wakeLock?.request('screen'); } catch { /* abaikan */ } } });
  // Kemas kini berkala bila tiada perlawanan atau belum bermula (panggilan, kehadiran, perlawanan seterusnya)
  POLL = setInterval(async () => { if (busy) return; const before = JSON.stringify(S?.match?.id) + (S?.match?.call_stage || '') + (S?.match?.present_at || '');
    if (!S?.match || !S.match.started_at || !court) { if (await load()) { const after = JSON.stringify(S?.match?.id) + (S?.match?.call_stage || '') + (S?.match?.present_at || ''); if (after !== before || !S?.match) render(); else { const el = $('.top .meta'); if (el && S.match) render(); } } } }, 4000);
})();
