// Meja Kawalan hari kejohanan (urus setia): court langsung, notis panggilan untuk diumumkan, giliran perlawanan, pautan umpire.
// Data dikemas kini setiap 4 saat melalui public_tn_live (admin nampak semua notis termasuk walkover & court kosong).
import { ACTIONS } from '../registry.js';
import { insert, update, rpc } from '../data.js';
import { ic, esc, toast, confirmModal, app } from '../ui.js';
import { T, byId } from './helpers.js';
import { buildDraw } from './bracket.js';
import { stOf, stTag, stCss, legend } from '../tn-status.js';

const SITE = () => location.origin + location.pathname.replace(/[^/]*$/, '');
const STG = { 0: ['Bersedia', '#64748b'], 1: ['1st Call', '#2563eb'], 2: ['2nd Call', '#d97706'], 3: ['LAST CALL', '#dc2626'], 4: ['Walkover?', '#7c2d12'], 5: ['Court kosong', '#16a34a'] };
let D = null, TID = null, SLUG = null, POLL = null, SEEN = new Set(), LAST_ERR = 0, VOICE = 'off';
try { VOICE = localStorage.getItem('mx_desk_voice2') || 'off'; } catch { /* abaikan */ }

const ago = iso => { if (!iso) return ''; const s = Math.max(0, Math.round((Date.now() - new Date(iso)) / 1000)); return s < 60 ? s + 's' : Math.floor(s / 60) + 'm ' + String(s % 60).padStart(2, '0') + 's'; };
const hm = v => (v ? String(v).slice(0, 5) : '');
const umpLink = c => `${SITE()}umpire.html?t=${encodeURIComponent(SLUG)}&k=${encodeURIComponent(D?.t?.ump_key || '')}&c=${c}`;

function beep() { try { const a = new (window.AudioContext || window.webkitAudioContext)(), o = a.createOscillator(), g = a.createGain(); o.connect(g); g.connect(a.destination); o.frequency.value = 880; g.gain.value = 0.15; o.start(); setTimeout(() => { o.frequency.value = 660; }, 180); setTimeout(() => { o.stop(); a.close(); }, 420); } catch { /* abaikan */ } }
/* Suara pengumuman (pelayar komputer meja kawalan). VOICE: 'off' | 'ms' | 'en' | 'both' */
const NUM_EN = n => ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty'][+n] || n;
export function callScript(c, lang) {
  const [who, cat, rnd] = String(c.msg || '').split(' · '), [a, b] = String(who || '').split(/\s+vs\s+/);
  if (lang === 'en') { const L = { 0: 'Get ready', 1: 'First call', 2: 'Second call', 3: 'Last call' }[c.stage];
    return c.stage === 0 ? `${L}. ${a}, and, ${b}. Your match is coming up soon.` : `${L}. Court ${NUM_EN(c.court)}. ${a}, versus, ${b}. ${cat || ''}, ${rnd || ''}. Please proceed to court ${NUM_EN(c.court)} now.${c.stage === 3 ? ' This is the last call. Failure to report will result in a walkover.' : ''}`; }
  const L = { 0: 'Bersedia', 1: 'Panggilan pertama', 2: 'Panggilan kedua', 3: 'Panggilan terakhir' }[c.stage];
  return c.stage === 0 ? `${L}. ${a}, dan, ${b}. Perlawanan anda akan bermula tidak lama lagi.` : `${L}. Court ${c.court}. ${a}, menentang, ${b}. ${cat || ''}, ${rnd || ''}. Sila ke court ${c.court} sekarang.${c.stage === 3 ? ' Ini panggilan terakhir. Jika tidak hadir, walkover akan diberikan.' : ''}`;
}
function say(text, lang) { if (!('speechSynthesis' in window)) return; const u = new SpeechSynthesisUtterance(text); u.lang = lang === 'en' ? 'en-GB' : 'ms-MY'; u.rate = 0.92;
  const vs = speechSynthesis.getVoices(), v = vs.find(x => x.lang.replace('_', '-').toLowerCase().startsWith(lang === 'en' ? 'en' : 'ms')) || (lang === 'en' ? null : vs.find(x => /^id/i.test(x.lang))); if (v) u.voice = v; speechSynthesis.speak(u); }
function speak(c, force) { const mode = force || VOICE; if (mode === 'off' || c.stage > 3) return; if (mode === 'ms' || mode === 'both') say(callScript(c, 'ms'), 'ms'); if (mode === 'en' || mode === 'both') say(callScript(c, 'en'), 'en'); }
export function tabDesk(t, cats) {
  TID = t.id; SLUG = t.slug;
  const noDraw = cats.filter(c => !T('tournament_matches').some(m => m.category_id === c.id));
  setTimeout(start, 0);
  return `<div class="card card-pad mb" style="display:flex;gap:10px;flex-wrap:wrap;align-items:center">
      <div style="flex:1;min-width:220px"><b style="font-size:15px">Meja Kawalan</b><div class="muted" style="font-size:12.5px">Court kosong diisi automatik → 1st Call dihantar ke telefon pemain. 2nd Call selepas ${t.call2_min ?? 3} min, Last Call ${t.last_min ?? 6} min, walkover ${t.wo_min ?? 10} min. Rehat minimum ${t.rest_min ?? 10} min.</div></div>
      ${noDraw.length ? `<button class="btn" data-action="desk-drawall" data-id="${t.id}">${ic('shuttle', 'sm')} Jana cabutan ${noDraw.length} kategori</button>` : ''}
      <button class="btn" data-action="desk-sched" data-id="${t.id}">Susun semula jadual</button>
      <select class="btn" data-on-change="desk-voice" title="Suara pengumuman">${[['off', '🔈 Suara: OFF'], ['ms', '🔊 Suara: BM'], ['en', '🔊 Suara: English'], ['both', '🔊 Suara: BM + English']].map(([k, l]) => `<option value="${k}" ${VOICE === k ? 'selected' : ''}>${l}</option>`).join('')}</select>
      <button class="btn" data-action="desk-voicetest">▶ Uji suara</button>
      <button class="btn ${t.live_ops ? 'danger-o' : 'primary'}" data-action="desk-live" data-id="${t.id}" data-key="${t.live_ops ? '0' : '1'}">${t.live_ops ? '⏸ Hentikan panggilan automatik' : '▶ Mula operasi langsung'}</button></div>
    ${shirtCard(t)}<div id="desk"><div class="card empty">Memuatkan…</div></div>`;
}

function start() {
  clearInterval(POLL); load(true);
  POLL = setInterval(() => { if (!document.getElementById('desk')) { clearInterval(POLL); POLL = null; return; } load(false); }, 4000);
}
async function load(first) {
  try {
    D = await rpc('public_tn_live', { p_slug: SLUG });
    const fresh = (D.calls || []).filter(c => !c.announced && !SEEN.has(c.id));
    if (!first && fresh.length) { beep(); fresh.slice().reverse().forEach(c => speak(c)); }
    (D.calls || []).forEach(c => SEEN.add(c.id));
    const el = document.getElementById('desk'); if (el && !el.contains(document.activeElement)) el.innerHTML = view();
  } catch (e) { if (Date.now() - LAST_ERR > 30000) { LAST_ERR = Date.now(); toast(e.message || String(e), true); } }
}

function view() {
  const t = D.t, act = new Map((D.active || []).map(m => [String(m.court), m])), pend = (D.calls || []).filter(c => !c.announced);
  const courts = Array.from({ length: t.courts || 10 }, (_, i) => String(i + 1));
  const card = c => { const m = act.get(c);
    if (!m) return `<div class="dk-court free"><div class="dk-h"><b>Court ${c}</b><span style="color:#16a34a">Kosong</span></div><div class="muted" style="font-size:12.5px">${t.live_ops ? 'Menunggu pemain cukup rehat…' : 'Operasi langsung belum dimulakan'}</div><a class="dk-ump" href="${umpLink(c)}" target="_blank" rel="noopener">Pautan umpire ↗</a></div>`;
    const live = !!m.started_at, st = stOf(m);
    return `<div class="dk-court" style="border-left:6px solid ${st.color}"><div class="dk-h"><b>Court ${c}</b>${stTag(st)}<span class="muted" style="font-size:11.5px">${live ? ago(m.started_at) : ago(m.called_at)}</span></div>
      <div class="dk-cat">${esc(m.cat)} · ${esc(m.round || '')}</div>
      <div class="dk-p"><span>${esc(m.a)}</span><b>${m.pts_a}</b></div><div class="dk-p"><span>${esc(m.b)}</span><b>${m.pts_b}</b></div>
      ${(m.games || []).length ? `<div class="muted" style="font-size:11.5px">Set: ${(m.games || []).map(g => g.join('-')).join(', ')}</div>` : ''}${m.decided ? '<div style="font-size:12px;color:#16a34a;font-weight:700">Selesai — menunggu umpire sahkan</div>' : ''}
      <div class="dk-btns">${live ? '' : `<button class="btn sm" data-action="desk-act" data-id="${m.id}" data-key="recall">📣 Panggil lagi</button><button class="btn sm" data-action="desk-act" data-id="${m.id}" data-key="present">Hadir</button><button class="btn sm" data-action="desk-act" data-id="${m.id}" data-key="unassign">Tangguh</button>`}
        <button class="btn sm" data-action="desk-wo" data-id="${m.id}" data-key="a">WO→A</button><button class="btn sm" data-action="desk-wo" data-id="${m.id}" data-key="b">WO→B</button></div>
      <a class="dk-ump" href="${umpLink(c)}" target="_blank" rel="noopener">Pautan umpire ↗</a></div>`; };
  return `<style>${stCss}
    .dk-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:10px}.dk-court{border:1px solid var(--line);border-radius:14px;padding:10px 12px;background:var(--surface)}.dk-court.free{background:#f0fdf4;border-style:dashed}
    .dk-h{display:flex;gap:8px;align-items:center;margin-bottom:4px}.dk-h b{flex:1}.dk-tag{color:#fff;font-size:11px;font-weight:800;border-radius:6px;padding:2px 7px}.dk-cat{font-size:11.5px;color:var(--muted);margin-bottom:4px}
    .dk-p{display:flex;justify-content:space-between;gap:8px;font-size:13px;padding:2px 0}.dk-p b{font-size:18px;font-variant-numeric:tabular-nums}.dk-btns{display:flex;gap:4px;flex-wrap:wrap;margin-top:6px}.dk-ump{display:block;font-size:11.5px;margin-top:6px}
    .dk-n{display:flex;gap:10px;align-items:flex-start;border:1px solid var(--line);border-radius:12px;padding:9px 11px;margin-bottom:6px;background:#fffbeb}.dk-n .dk-tag{flex:none}.dk-n div{flex:1;font-size:13px}
    .dk-cols{display:grid;grid-template-columns:minmax(0,1.1fr) minmax(0,1fr);gap:12px}@media(max-width:900px){.dk-cols{grid-template-columns:1fr}}</style>
  <div class="dk-cols mb"><div class="card card-pad"><div style="display:flex;align-items:center;gap:8px;margin-bottom:8px"><h3 style="font-size:14.5px;flex:1">📢 Notis untuk diumumkan (${pend.length})</h3>${pend.length ? '<button class="btn sm" data-action="desk-ann" data-id="">Tandakan semua ✓</button>' : ''}</div>
      ${pend.length ? pend.map(c => { const [l, col] = STG[c.stage] || STG[1]; return `<div class="dk-n"><span class="dk-tag" style="background:${col}">${l}</span><div>${c.stage <= 3 && c.court ? `<b>Court ${esc(c.court)}</b> — ` : ''}${esc(c.msg)}<div class="muted" style="font-size:11.5px">${ago(c.at)} lalu${c.stage === 4 ? ' · pemain tidak hadir selepas Last Call' : ''}</div></div>${c.stage <= 3 ? `<button class="btn sm" data-action="desk-say" data-id="${c.id}" title="Baca semula">🔊</button>` : ''}<button class="btn sm" data-action="desk-ann" data-id="${c.id}">Sudah umum ✓</button></div>`; }).join('') : '<p class="muted" style="font-size:13px">Tiada notis baharu. Bunyi "ding" akan kedengaran bila ada panggilan baharu.</p>'}</div>
    <div class="card card-pad"><h3 style="font-size:14.5px;margin-bottom:8px">⏭ Giliran seterusnya</h3>
      ${(D.queue || []).length ? `<div class="table-wrap"><table><thead><tr><th>#</th><th>Perlawanan</th><th>Anggaran</th><th></th></tr></thead><tbody>${D.queue.slice(0, 25).map((m, i) => `<tr style="box-shadow:inset 4px 0 0 ${stOf(m, i + 1, t.courts).color}"><td>${i + 1}<br>${stTag(stOf(m, i + 1, t.courts))}</td><td style="font-size:12.5px"><b>${esc(m.a)}</b> vs <b>${esc(m.b)}</b><div class="muted" style="font-size:11.5px">${esc(m.cat)} · ${esc(m.round || '')}</div>${m.wait ? `<div style="font-size:11.5px;color:#b45309;font-weight:700">⏳ ${esc(m.wait)}</div>` : ''}</td><td style="font-size:12px">${hm(m.play_time)}</td><td><button class="btn sm" data-action="desk-act" data-id="${m.id}" data-key="first" title="Jadikan perlawanan seterusnya">⬆</button></td></tr>`).join('')}</tbody></table></div>` : '<p class="muted" style="font-size:13px">Tiada perlawanan dalam giliran (semua selesai atau menunggu pemenang pusingan sebelum).</p>'}</div></div>
  <div class="card card-pad mb" style="padding:10px 14px"><b style="font-size:12px;margin-right:6px">Petunjuk warna:</b>${legend()}</div>
  <div class="card card-pad mb"><div style="display:flex;gap:8px;align-items:center;margin-bottom:10px"><h3 style="font-size:14.5px;flex:1">🏸 Court (${act.size}/${courts.length} digunakan)</h3><a class="btn sm" href="${SITE()}live.html?t=${encodeURIComponent(SLUG)}" target="_blank" rel="noopener">Papan live awam ↗</a><button class="btn sm" data-action="desk-umplinks">Salin semua pautan umpire</button></div>
    <div class="dk-grid">${courts.map(card).join('')}</div></div>
  ${(D.done || []).length ? `<div class="card card-pad"><h3 style="font-size:14.5px;margin-bottom:8px">✅ Keputusan terkini</h3>${D.done.slice(0, 10).map(m => `<div style="font-size:13px;padding:3px 0"><b>${esc(m.winner === m.entry_a ? m.a : m.b)}</b> menang ${esc(m.score || '')} vs ${esc(m.winner === m.entry_a ? m.b : m.a)} <span class="muted">· ${esc(m.cat)} · C${esc(m.court || '')}</span></div>`).join('')}</div>` : ''}`;
}

let SHQ = '';
function shirtCard(t) {
  const cats = new Set(T('tournament_categories').filter(c => c.tournament_id === t.id).map(c => c.id));
  const el = T('tournament_entries').filter(e => cats.has(e.category_id) && e.jersey_eligible && e.status !== 'withdrawn');
  const given = el.filter(e => e.shirt_given_at).length, q = SHQ.trim().toLowerCase();
  const list = q ? el.filter(e => [e.player_name, e.partner_name, e.ref_code, e.guardian_phone].some(x => String(x || '').toLowerCase().includes(q))).slice(0, 12) : [];
  return `<div class="card card-pad mb"><div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:8px"><h3 style="font-size:14.5px;flex:1">👕 Agihan jersi — ${given}/${el.length} sudah diambil</h3>
    <input class="btn" style="min-width:220px;text-align:left" placeholder="Cari nama / no. rujukan / telefon" value="${esc(SHQ)}" data-on-input="shirt-q" id="shq"></div>
    <div id="shl">${q ? (list.length ? list.map(e => `<div style="display:flex;gap:8px;align-items:center;padding:6px 0;border-bottom:1px solid var(--line);font-size:13px"><div style="flex:1"><b>${esc(e.player_name || '')}${e.partner_name ? ' / ' + esc(e.partner_name) : ''}</b><div class="muted" style="font-size:11.5px">${esc(e.ref_code || '')} · saiz <b>${esc(e.shirt_size || '-')}${e.partner_shirt_size ? ' / ' + esc(e.partner_shirt_size) : ''}</b></div></div>
      <button class="btn sm ${e.shirt_given_at ? '' : 'primary'}" data-action="shirt-give" data-id="${e.id}" data-key="${e.shirt_given_at ? '0' : '1'}">${e.shirt_given_at ? '✓ Diberi — batal' : 'Tanda diberi'}</button></div>`).join('') : '<p class="muted" style="font-size:13px">Tiada pemain layak jersi yang sepadan.</p>') : '<p class="muted" style="font-size:12.5px">Taip nama atau no. rujukan pemain yang datang ambil jersi.</p>'}</div></div>`;
}
import('../registry.js').then(({ INPUTS }) => { INPUTS['desk-voice'] = v => { VOICE = v; try { localStorage.setItem('mx_desk_voice2', v); } catch { /* abaikan */ } if (v !== 'off') say(v === 'en' ? 'Announcement voice is on' : 'Suara pengumuman dihidupkan', v === 'en' ? 'en' : 'ms'); }; INPUTS['shirt-q'] = v => { SHQ = v; const t = byId('tournaments', TID); const box = document.getElementById('shl'); if (box && t) { const tmp = document.createElement('div'); tmp.innerHTML = shirtCard(t); box.innerHTML = tmp.querySelector('#shl').innerHTML; } }; });

Object.assign(ACTIONS, {
  'desk-voicetest': () => { const c = { stage: 1, court: '4', msg: 'Aydan Naufal  vs  Chong Ming Jun · Boys\' Singles Under 12 · Suku Akhir' }; speak(c, VOICE === 'off' ? 'ms' : VOICE); toast('Contoh: ' + callScript(c, VOICE === 'en' ? 'en' : 'ms')); },
  'desk-say': id => { const c = (D?.calls || []).find(x => x.id === id); if (c) speak(c, VOICE === 'off' ? 'ms' : VOICE); },
  'shirt-give': async (id, el) => { const on = el.dataset.key === '1'; try { const at = await rpc('tn_shirt_give', { p_entry: id, p_on: on }); const e = byId('tournament_entries', id); if (e) e.shirt_given_at = at; toast(on ? 'Jersi ditanda sudah diberi ✓' : 'Tanda jersi dibatalkan'); app.render(); } catch (e) { toast(e.message, true); } },
  'desk-live': async (id, el) => { const on = el.dataset.key === '1';
    const go = async () => { const n = await rpc('tn_live', { p_t: id, p_on: on }); await update('tournaments', id, { live_ops: on }).catch(() => {}); toast(on ? `Operasi langsung dimulakan — ${n} court dipanggil` : 'Panggilan automatik dihentikan'); app.render(); };
    on ? confirmModal({ title: 'Mula operasi langsung?', message: 'Court kosong akan diisi automatik dan 1st Call dihantar ke telefon pemain. Pastikan cabutan semua kategori sudah dijana.', ok: 'Mula sekarang', onOk: go }) : go(); },
  'desk-sched': id => confirmModal({ title: 'Susun semula jadual?', message: 'Turutan & anggaran masa perlawanan yang belum dipanggil akan dikira semula (pusingan awal dahulu, junior dahulu, akhir di penghujung).', ok: 'Susun', onOk: async () => { const n = await rpc('tn_schedule', { p_t: id }); toast(`${n} perlawanan disusun`); load(false); } }),
  'desk-act': async (id, el) => { try { await rpc('tn_desk_act', { p_m: id, p_act: el.dataset.key, p_val: null }); toast({ recall: 'Panggilan dihantar', present: 'Ditanda hadir', unassign: 'Ditangguh ke hujung giliran', first: 'Dinaikkan ke depan giliran' }[el.dataset.key] || 'OK'); load(false); } catch (e) { toast(e.message, true); } },
  'desk-wo': (id, el) => { const m = (D?.active || []).find(x => x.id === id); const w = el.dataset.key === 'a' ? m?.a : m?.b;
    confirmModal({ title: 'Beri walkover?', message: `<b>${esc(w || '')}</b> menang walkover. Court akan dikosongkan dan perlawanan seterusnya dipanggil.`, ok: 'Beri walkover', danger: true, onOk: async () => { await rpc('tn_desk_act', { p_m: id, p_act: 'wo_' + el.dataset.key, p_val: null }); toast('Walkover direkod'); load(false); } }); },
  'desk-ann': async id => { try { await rpc('tn_announce', { p_call: id || null }); load(false); } catch (e) { toast(e.message, true); } },
  'desk-umplinks': async () => { const n = D?.t?.courts || 10, txt = `Pautan umpire — ${D?.t?.name || ''}\n` + Array.from({ length: n }, (_, i) => `Court ${i + 1}: ${umpLink(i + 1)}`).join('\n');
    try { await navigator.clipboard.writeText(txt); toast('Pautan umpire disalin — tampal dalam grup WhatsApp umpire'); } catch { prompt('Salin pautan:', txt); } },
  'desk-drawall': id => { const cats = T('tournament_categories').filter(c => c.tournament_id === id && !T('tournament_matches').some(m => m.category_id === c.id));
    const ok = e => e.status !== 'withdrawn' && (['paid', 'waived'].includes(e.pay_status) || e.status === 'confirmed');
    const rows = cats.map(c => { const es = T('tournament_entries').filter(e => e.category_id === c.id); return { c, n: es.filter(ok).length, skip: es.filter(e => e.status !== 'withdrawn' && !ok(e)).length }; });
    confirmModal({ title: 'Jana cabutan semua kategori?', message: `Hanya peserta yang sudah <b>dibayar / disahkan</b> dimasukkan.<br><br>${rows.map(r => `${esc(r.c.name)}: <b>${r.n}</b>${r.skip ? ` <span style="color:#b45309">(${r.skip} belum bayar — tidak dimasukkan)</span>` : ''}${r.n < 2 ? ' — <i>dilangkau (kurang 2)</i>' : ''}`).join('<br>')}`, ok: 'Jana cabutan',
      onOk: async () => { let k = 0; for (const r of rows) { if (r.n < 2) continue; const es = T('tournament_entries').filter(e => e.category_id === r.c.id && ok(e));
          await insert('tournament_matches', buildDraw(es.map(e => ({ id: e.id, seed: e.seed }))).map(m => ({ ...m, category_id: r.c.id }))); k++; }
        const t = byId('tournaments', id); if (['draft', 'open', 'closed'].includes(t.status)) await update('tournaments', id, { status: 'ongoing' });
        try { await rpc('tn_schedule', { p_t: id }); } catch { /* abaikan */ } toast(`Cabutan ${k} kategori dijana & jadual disusun`); app.render(); } }); },
});
