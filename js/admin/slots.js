// v129: Portal Admin — "Slot & Tempahan": jana draf slot dari jadual mingguan, buka (notifikasi ibu bapa), panggilan terakhir,
// tutup T-48j, tempah court & sahkan, sesi sambungan, slot tambahan / personal kongsi, permohonan umur & "Mohon slot", tetapan.
import { VIEWS, ACTIONS, INPUTS } from '../registry.js';
import { S, update, remove, refresh, rpc, saveSetting, insert } from '../data.js';
import { ic, esc, F, UI, app, toast, openModal, confirmModal, pageHead, hm, todayISO, addDays, parseISO, fmtShort, DAYS } from '../ui.js';
import { T, byId, venueName, progName, staffName } from './helpers.js';
import { attendanceTrials, trialName } from './sessions.js';
import { BANDS, bandLbl, STATE, rules, ruleOf, dayLbl, fill, fmtWhen, demoSlots, demoReserveFixedSlot } from '../slots-core.js';

const render = () => app.render();
const monOf = d => addDays(d, -((parseISO(d).getDay() + 6) % 7));
const from = () => UI.aslFrom || monOf(todayISO());
const to = () => addDays(from(), 20);
const live = () => S.mode === 'supabase';

async function load(force) {
  if (!force && S.aSlots && S.aSlotsKey === from()) return;
  S.aSlotsKey = from(); S.aSlots = 'loading';
  try { S.aSlots = live() ? (await rpc('admin_slot_list', { p_from: from(), p_to: to() }) || []) : demoSlots(from(), to()); }
  catch (e) { S.aSlots = []; S.aSlotsErr = e.message; }
  render();
}
async function after(msg, tables = ['class_sessions', 'attendance', 'booking_requests', 'slot_asks', 'slot_waitlist']) {
  if (live()) await refresh(tables);
  S.aSlots = null; if (msg) toast(msg); await load(true);
}
const courtFirst = () => rules().court_first !== false;
const hasCourt = x => !!(x.court || (x.groups || []).some(g => g.court));
const CO_ST = { ok: ['Tersedia', 'b-ok'], outside: ['Luar masa tersedia', 'b-warn'], clash: ['Ada sesi lain', 'b-bad'], off: ['Cuti', 'b-bad'] };
async function coachOptions(o) {
  if (live()) return await rpc('slot_coach_options', { p_venue: o.venue_id, p_date: o.date, p_start: o.start, p_end: o.end, p_prog: o.programme_id, p_ignore: o.id || null }) || [];
  return T('staff').filter(s => s.active !== false).map(s => ({ id: s.id, name: s.full_name, status: 'ok', teaches: T('classes').some(c => c.coach_id === s.id && c.programme_id === o.programme_id), week: 0, rank: 0 }));
}
/** Senarai coach pintar (radio) — diisi selepas modal dibuka. */
const coachPick = cur => `<div class="f full"><b>Coach</b><div class="muted" style="font-size:12px">Disusun: tersedia & mengajar program ini dahulu, kemudian paling kurang sesi minggu itu.</div><div id="aslCo" class="asl-co"><span class="muted">Memuatkan coach…</span></div><input type="hidden" name="coach_id" value="${esc(cur || '')}"></div>`;
async function fillCoaches(o, cur) {
  const box = document.getElementById('aslCo'); if (!box) return;
  try { const L = await coachOptions(o);
    box.innerHTML = L.map(c => { const [l, tone] = CO_ST[c.status] || [c.status, 'b-muted'];
      return `<label class="asl-coi ${c.status !== 'ok' ? 'dim' : ''}"><input type="radio" name="co_pick" value="${c.id}" ${c.id === cur ? 'checked' : ''} onchange="this.form.coach_id.value=this.value"><b>${esc(c.name)}</b>
        <span class="badge ${tone}">${l}</span>${c.teaches ? '<span class="badge b-info">Ajar program ini</span>' : ''}<small class="muted">${c.week || 0} sesi minggu ini${c.rating ? ' · ★ ' + c.rating : ''}${c.type === 'part_time' ? ' · part time' : ''}</small></label>`; }).join('') || '<span class="muted">Tiada coach aktif.</span>';
  } catch (e) { box.innerHTML = `<span class="t-bad">${esc(e.message)}</span>`; }
}
const run = async (fn, msg) => { try { await fn(); await after(msg); } catch (e) { console.error(e); toast(e.message || String(e), true); } };

/* ---------------- Senarai tindakan ---------------- */
const slotReqs = () => T('booking_requests').filter(b => b.status === 'new' && b.session_id && ['join', 'book'].includes(b.action || 'book') && b.source === 'slot');
const askReqs = () => T('booking_requests').filter(b => b.status === 'new' && b.action === 'request');
const personalReqs = () => T('booking_requests').filter(b => b.status === 'new' && b.kind === 'personal' && (b.action || 'book') === 'book');
export const slotQueueCount = () => T('class_sessions').filter(s => s.slot_state === 'closed' && s.status === 'scheduled' && s.session_date >= todayISO()).length
  + T('slot_asks').filter(a => a.status === 'accepted').length + slotReqs().length + askReqs().length;

function queue(L) {
  const now = Date.now(), lc = rules().last_call_hours * 3600e3, items = [];
  const closed = L.filter(x => x.state === 'closed');
  closed.forEach(x => items.push(`<li class="list-item q-${x.count < x.min ? 'bad' : 'warn'}"><div class="li-main"><div class="li-title">${x.count < x.min ? '⚠️ Bawah minimum' : '🏸 Tempah court'} — ${esc(lbl(x))}</div>
    <div class="li-sub">${x.count}/${x.cap} pelajar (min ${x.min}) · Coach ${esc(x.coach || '—')}</div></div>
    <div class="actions"><button class="btn sm primary" data-action="asl-court" data-id="${x.id}">Court ditempah → Sahkan</button>${x.count < x.min ? `<button class="btn sm danger-o" data-action="asl-cancel" data-id="${x.id}">Batal</button>` : ''}</div></li>`));
  L.filter(x => x.state === 'open' && !x.last_call_at && x.seats > 0 && new Date(x.start_at || `${x.date}T${x.start}:00+08:00`).getTime() - now <= lc).forEach(x => items.push(`<li class="list-item"><div class="li-main"><div class="li-title">⏰ Panggilan terakhir — ${esc(lbl(x))}</div><div class="li-sub">${x.count}/${x.cap} · tinggal ${x.seats} tempat · tutup ${fmtWhen(x.close_at)}</div></div><button class="btn sm" data-action="asl-lastcall" data-id="${x.id}">Hantar panggilan terakhir</button></li>`));
  L.filter(x => x.ask && ['asked', 'accepted'].includes(x.ask.status)).forEach(x => items.push(`<li class="list-item"><div class="li-main"><div class="li-title">${x.ask.status === 'accepted' ? '✅ Coach setuju sesi sambungan' : '⏳ Menunggu jawapan coach'} — ${esc(lbl(x))}</div>
    <div class="li-sub">Sambungan ${hm(x.ask.start_time)}–${hm(x.ask.end_time)}${x.ask.note ? ' · “' + esc(x.ask.note) + '”' : ''} · ${x.waitlist.length} dalam senarai menunggu</div></div>
    <div class="actions"><button class="btn sm ${x.ask.status === 'accepted' ? 'primary' : ''}" data-action="asl-extend" data-id="${x.ask.id}">Court ditempah → Buka sambungan</button><button class="btn sm ghost" data-action="asl-ask-x" data-id="${x.ask.id}">Abaikan</button></div></li>`));
  slotReqs().forEach(b => { const st = byId('students', b.student_id), s = L.find(x => x.id === b.session_id);
    items.push(`<li class="list-item"><div class="li-main"><div class="li-title">${b.action === 'join' ? '🧒 Mohon sertai (umur luar kumpulan)' : '💳 Tempahan tanpa pakej'} — ${esc(st?.full_name || '')}</div>
      <div class="li-sub">${s ? esc(lbl(s)) + (s.age_band ? ' · kumpulan ' + bandLbl(s.age_band) : '') : fmtShort(b.session_date)}${st?.birth_date ? ' · umur ' + ageNow(st.birth_date, b.session_date) : ' · umur tiada'}${b.notes ? ' · “' + esc(b.notes) + '”' : ''}</div></div>
      <div class="actions"><button class="btn sm primary" data-action="asl-acc" data-id="${b.id}">Terima</button><button class="btn sm danger-o" data-action="bk-reject" data-id="${b.id}">Tolak</button></div></li>`); });
  const agg = {}; askReqs().forEach(b => { const k = [b.programme_id, b.venue_id || '', (b.pref_days || []).join(','), (b.pref_time || '').toLowerCase().replace(/\s/g, '')].join('|'); (agg[k] ||= []).push(b); });
  Object.values(agg).sort((a, b) => b.length - a.length).forEach(g => { const b = g[0];
    items.push(`<li class="list-item"><div class="li-main"><div class="li-title">🙋 Mohon slot (${g.length}) — ${esc(progName(b.programme_id))}${b.venue_id ? ' · ' + esc(venueName(b.venue_id)) : ''}</div>
      <div class="li-sub">${(b.pref_days || []).map(d => DAYS[d]).join(', ')} · ${esc(b.pref_time || '')} · ${g.map(x => esc(byId('students', x.student_id)?.full_name || '')).join(', ')}</div></div>
      <div class="actions"><button class="btn sm primary" data-action="asl-new" data-id="${g.map(x => x.id).join(',')}">Cipta slot</button></div></li>`); });
  const pr = personalReqs(); if (pr.length) items.push(`<li class="list-item"><div class="li-main"><div class="li-title">🎯 ${pr.length} permintaan personal — Menunggu court</div><div class="li-sub">${pr.slice(0, 4).map(b => esc(byId('students', b.student_id)?.full_name || '') + (b.coach_id ? ' (Coach ' + esc(staffName(b.coach_id)) + ')' : '')).join(', ')}</div></div><a class="btn sm" href="#tempahan">Buka Tempahan</a></li>`);
  L.filter(x => ['draft', 'open'].includes(x.state) && x.coach_ok && x.coach_ok !== 'ok').forEach(x => items.push(`<li class="list-item q-warn"><div class="li-main"><div class="li-title">👤 Semak coach — ${esc(lbl(x))}</div><div class="li-sub">Coach ${esc(x.coach || '—')}: ${{ off: 'bercuti pada tarikh ini', outside: 'di luar masa tersedia', clash: 'ada sesi lain bertindih' }[x.coach_ok] || x.coach_ok}</div></div><div class="actions">${x.coach_ok === 'outside' && x.coach_id ? `<button class="btn sm primary" data-action="asl-coach-ok" data-id="${x.id}">Coach setuju — benarkan</button>` : ''}<button class="btn sm" data-action="asl-edit" data-id="${x.id}">Tukar coach</button></div></li>`));
  const noCourt = L.filter(x => x.state === 'draft' && courtFirst() && !hasCourt(x));
  if (noCourt.length) items.push(`<li class="list-item"><div class="li-main"><div class="li-title">🏟️ ${noCourt.length} slot draf perlu court dahulu</div><div class="li-sub">Langkah 1: tempah court di Courtsite / venue, isi no. court & pilih coach yang tersedia. Langkah 2: buka slot kepada ibu bapa.</div></div><button class="btn sm primary" data-action="asl-court" data-id="${noCourt[0].id}">Mula — ${esc(dayLbl(noCourt[0].date))} ${hm(noCourt[0].start)}</button></li>`);
  const drafts = L.filter(x => x.state === 'draft' && x.coach_ok === 'ok' && (!courtFirst() || hasCourt(x)));
  if (drafts.length) items.push(`<li class="list-item"><div class="li-main"><div class="li-title">📢 ${drafts.length} slot draf sedia dibuka</div><div class="li-sub">Pastikan coach & had betul, kemudian buka — ibu bapa program & lokasi berkaitan akan dimaklumkan.</div></div><button class="btn sm primary" data-action="asl-open-drafts">Buka semua draf</button></li>`);
  return items.length ? `<div class="card mb"><div class="card-head"><div><h3>Perlu tindakan</h3><div class="sub">${courtFirst() ? `Aliran: tempah court & coach → buka slot → panggilan terakhir (T-${rules().last_call_hours}j) → keputusan minimum (T-${rules().decision_hours || 54}j, sempat batal court) → tutup & disahkan automatik (T-${rules().close_hours}j)` : `Aliran: draf → dibuka → panggilan terakhir (T-${rules().last_call_hours}j) → ditutup (T-${rules().close_hours}j) → court ditempah`}</div></div></div><ul class="list">${items.join('')}</ul></div>` : `<div class="card card-pad mb muted">Tiada tindakan buat masa ini. ✅</div>`;
}
const ageNow = (b, on) => { const x = parseISO(b), d = parseISO(on || todayISO()); let a = d.getFullYear() - x.getFullYear(); if (d < new Date(d.getFullYear(), x.getMonth(), x.getDate())) a--; return a; };
const lbl = x => `${dayLbl(x.date)} ${hm(x.start)}–${hm(x.end)} · ${progName(x.programme_id)} · ${x.venue || ''}`;

/* ---------------- Paparan ---------------- */
VIEWS.slot = () => {
  load();
  const head = pageHead('Slot & Tempahan', 'Buka sesi bertarikh di sini. Pelajar slot tetap masuk automatik jika pakej sah dan berbaki; pelajar fleksibel boleh tempah tempat yang masih ada.',
    `<button class="btn" data-action="asl-settings">${ic('cog', 'sm')} Tetapan slot</button><button class="btn" data-action="asl-new">${ic('plus', 'sm')} Slot tambahan</button><button class="btn primary" data-action="asl-gen">${ic('calendar', 'sm')} Jana draf slot</button>`);
  if (!Array.isArray(S.aSlots)) return head + '<div class="boot">Memuatkan slot…</div>';
  const vf = UI.aslV || '', pf = UI.aslP || '', sf = UI.aslS || '', sel = UI.aslSel ||= new Set();
  const L = S.aSlots.filter(x => (!vf || x.venue_id === vf) && (!pf || x.programme_id === pf) && (!sf || x.state === sf));
  const dates = [...new Set(L.map(x => x.date))];
  const venues = [...new Map(S.aSlots.map(x => [x.venue_id, x.venue])).entries()], progs = [...new Map(S.aSlots.map(x => [x.programme_id, x.programme])).entries()];
  return `${head}${S.aSlotsErr ? `<div class="hint warn mb">${esc(S.aSlotsErr)}</div>` : ''}${queue(S.aSlots)}
  <div class="card card-pad mb"><div class="filters">
    <button class="btn sm" data-action="asl-wk" data-id="-1">‹</button><b style="align-self:center">${fmtShort(from())} – ${fmtShort(to())}</b><button class="btn sm" data-action="asl-wk" data-id="1">›</button><button class="btn sm ghost" data-action="asl-wk" data-id="0">Minggu ini</button>
    <label class="field"><select data-on-change="asl-v"><option value="">Semua lokasi</option>${venues.map(([id, n]) => `<option value="${id}" ${vf === id ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></label>
    <label class="field"><select data-on-change="asl-p"><option value="">Semua program</option>${progs.map(([id, n]) => `<option value="${id}" ${pf === id ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></label>
    <label class="field"><select data-on-change="asl-s"><option value="">Semua status</option>${Object.entries(STATE).map(([k, [l]]) => `<option value="${k}" ${sf === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label></div>
    <div class="actions" style="margin-top:10px"><span class="muted" style="font-size:12.5px;align-self:center">${sel.size} dipilih</span>
      <button class="btn sm" data-action="asl-bulk" data-id="open" ${sel.size ? '' : 'disabled'}>Buka</button><button class="btn sm" data-action="asl-bulk" data-id="lastcall" ${sel.size ? '' : 'disabled'}>Panggilan terakhir</button><button class="btn sm" data-action="asl-bulk" data-id="closed" ${sel.size ? '' : 'disabled'}>Tutup</button><button class="btn sm" data-action="asl-bulk" data-id="draft" ${sel.size ? '' : 'disabled'}>Jadikan draf</button><button class="btn sm ghost" data-action="asl-sel" data-id="${L.map(x => x.id).join(',')}">Pilih semua (${L.length})</button></div></div>
  ${slotGroups(L, dates)}`;
};
/* Sesi lepas & sesi lengkap disembunyikan secara lalai supaya fokus pada yang perlu tindakan */
const nowKey = () => { const d = new Date(), p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`; };
const isPast = x => `${x.date} ${hm(x.end) || '23:59'}` < nowKey();
const isSettled = x => x.state === 'confirmed' && hasCourt(x) && x.coach && x.count >= x.cap;
const mini = x => `<li class="list-item" style="padding:8px 14px"><div class="li-main"><div class="li-title" style="font-size:13.5px">${hm(x.start)}–${hm(x.end)} · ${esc(x.programme)}${x.age_band ? ' · ' + bandLbl(x.age_band) : ''} · <span class="num">${x.count}/${x.cap}</span></div><div class="li-sub">📍 ${esc(x.venue || '')}${x.court ? ' · Court ' + esc(x.court) : ''} · ${esc(x.coach || '—')}</div></div><div class="actions"><button class="btn sm ghost" data-action="asl-wa" data-id="${x.id}">${ic('msg', 'sm')}</button><button class="btn sm ghost" data-action="asl-edit" data-id="${x.id}">${ic('edit', 'sm')}</button></div></li>`;
function slotGroups(L, dates) {
  const showAll = !!UI.aslAll, act = [], done = [], past = [];
  L.forEach(x => (isPast(x) ? past : !showAll && isSettled(x) ? done : act).push(x));
  const byDay = (arr, fn) => [...new Set(arr.map(x => x.date))].map(d => `<h3 class="sec-h">${dayLbl(d)}</h3><div class="card mb"><ul class="list">${arr.filter(x => x.date === d).map(fn).join('')}</ul></div>`).join('');
  const toggle = `<div class="actions mb" style="justify-content:flex-start"><button class="btn sm ${showAll ? 'primary' : ''}" data-action="asl-all">${showAll ? 'Paparan penuh ✓' : 'Tunjuk semua kad penuh'}</button><span class="muted" style="font-size:12.5px;align-self:center">${act.length} perlu perhatian · ${done.length} lengkap · ${past.length} sudah lepas</span></div>`;
  if (!L.length) return '<div class="card empty">Tiada slot dalam julat ini. Tekan <b>Jana draf slot</b> untuk cipta draf daripada jadual mingguan.</div>';
  return toggle + (act.length ? byDay(act, row) : '<div class="card empty mb">✅ Semua sesi akan datang sudah lengkap (court, coach & penuh).</div>')
    + (done.length ? `<details class="card mb"><summary class="card-pad" style="cursor:pointer"><b>✅ Sesi lengkap (${done.length})</b> <span class="muted">— court ditempah, coach ada, penuh</span></summary>${byDay(done, mini)}</details>` : '')
    + (past.length ? `<details class="card mb"><summary class="card-pad" style="cursor:pointer"><b>🕘 Sesi sudah lepas (${past.length})</b> <span class="muted">— untuk rujukan</span></summary>${byDay(past.slice().reverse(), mini)}</details>` : '');
}
function row(x) {
  const [sl, tone] = STATE[x.state] || [x.state, 'b-muted'], sel = UI.aslSel;
  return `<li class="list-item asl-row" style="flex-wrap:wrap"><input type="checkbox" data-on-change="asl-chk" data-key="${x.id}" ${sel.has(x.id) ? 'checked' : ''} style="width:auto;height:auto">
    <div class="li-main" style="min-width:240px"><div class="li-title">${hm(x.start)}–${hm(x.end)} · ${esc(x.programme)}${x.age_band ? ` <span class="badge b-info">${bandLbl(x.age_band)}</span>` : ''} <span class="badge ${tone}">${sl}</span>${x.ext ? ' <span class="badge b-purple">Sambungan</span>' : ''}${x.kind === 'personal_open' ? ' <span class="badge b-purple">Personal kongsi</span>' : ''}${x.coach_ok && x.coach_ok !== 'ok' ? ` <span class="badge b-bad" title="Semak di Court / coach">${{ outside: 'Luar waktu coach', clash: 'Coach bertindih', off: 'Coach cuti' }[x.coach_ok] || 'Semak coach'}</span>` : ''}</div>
      <div class="li-sub">📍 ${esc(x.venue || '')} · ${hasCourt(x) ? `<b>Court ${esc(x.court || (x.groups || []).map(g => g.court).filter(Boolean).join(', '))}</b>${x.court_at ? ' ✓' : ''}` : '<span style="color:var(--warn)">Court belum ditempah</span>'} · Coach ${esc(x.coach || '—')}${x.state === 'open' ? ' · tutup ' + fmtWhen(x.close_at) : ''}${x.last_call_at ? ' · panggilan terakhir ✓' : ''}</div>
      <div style="display:flex;gap:10px;align-items:center;margin-top:6px"><div style="width:140px">${fill(x.count, x.cap, x.min)}</div><b class="num">${x.count}/${x.cap}</b><span class="muted" style="font-size:12px">min ${x.min}${x.waitlist.length ? ` · ${x.waitlist.length} menunggu` : ''}</span></div>
      <div class="li-sub" style="margin-top:4px">${x.students.map(s => `<span class="asl-st">${esc(s.name)}${s.age != null ? ` <small>${s.age}</small>` : ''}${x.age_band && s.age != null && !fits(s.age, x.age_band) ? ' ⚠' : ''}</span>`).join('') || '<span class="muted">Belum ada tempahan</span>'}${x.waitlist.length ? ` · <i>Menunggu: ${x.waitlist.map(w => esc(w.name)).join(', ')}</i>` : ''}${(x.unpaid || []).length ? `<div style="margin-top:4px;color:var(--warn)">💳 Tetap belum bayar (tidak ditempah): ${x.unpaid.map(u => esc(u.name)).join(', ')} — ditempah automatik bila bayaran disahkan</div>` : ''}</div></div>
    <div class="actions">
      ${(x.state === 'draft' || x.state === 'closed') && courtFirst() && !hasCourt(x) ? `<button class="btn sm primary" data-action="asl-court" data-id="${x.id}">1. Tempah court & coach</button>` : x.state === 'draft' || x.state === 'closed' ? `<button class="btn sm primary" data-action="asl-set" data-id="${x.id}|open">${courtFirst() ? '2. ' : ''}Buka</button>` : ''}
      ${x.state === 'open' ? `<button class="btn sm" data-action="asl-set" data-id="${x.id}|closed">Tutup</button>` : ''}
      ${x.state !== 'confirmed' && (hasCourt(x) || !courtFirst() || x.state === 'open') ? `<button class="btn sm" data-action="asl-court" data-id="${x.id}">${hasCourt(x) ? 'Court / coach' : 'Isi court'}</button>` : ''}
      <button class="btn sm" data-action="asl-add" data-id="${x.id}">+ Pelajar</button>
      <button class="btn sm" data-action="asl-wa" data-id="${x.id}">${ic('msg', 'sm')} Senarai</button>
      <button class="btn sm" data-action="asl-edit" data-id="${x.id}">${ic('edit', 'sm')}</button>
      <button class="btn sm danger-o" data-action="asl-cancel" data-id="${x.id}">Batal</button></div></li>`;
}
const fits = (a, b) => { const [lo, hi] = { '5-8': [5, 8], '9-12': [9, 12], '13-17': [13, 17], adult: [18, 200] }[b] || [0, 200]; return a >= lo && a <= hi; };
const slotOf = id => (Array.isArray(S.aSlots) ? S.aSlots : []).find(x => x.id === id);

INPUTS['asl-v'] = v => { UI.aslV = v; render(); };
INPUTS['asl-p'] = v => { UI.aslP = v; render(); };
INPUTS['asl-s'] = v => { UI.aslS = v; render(); };
INPUTS['asl-chk'] = (v, el) => { const s = UI.aslSel ||= new Set(); if (el.checked) s.add(el.dataset.key); else s.delete(el.dataset.key); render(); };

/* ---------------- Tindakan ---------------- */
async function setState(ids, state, notify = true) {
  if (live()) return rpc('admin_slot_set', { p_ids: ids, p_state: state, p_notify: notify });
  let changed = 0;
  for (const id of ids) {
    const s = byId('class_sessions', id);
    if (!s?.slot_state || s.status !== 'scheduled' || s.slot_state === state) continue;
    if (state === 'open' && courtFirst() && !hasCourt({ ...s, groups: T('session_groups').filter(g => g.session_id === id) })) continue;
    if (state === 'open') { demoReserveFixedSlot(s); s.opened_at ||= new Date().toISOString(); }
    if (state === 'confirmed') s.court_at ||= new Date().toISOString();
    s.slot_state = state;
    changed++;
  }
  return changed;
}
Object.assign(ACTIONS, {
  'asl-coach-ok': id => { const x = slotOf(id); if (!x?.coach_id) return;
    confirmModal({ title: 'Benarkan coach di luar waktu biasa?', message: `${esc(x.coach)} akan ditanda tersedia pada ${esc(dayLbl(x.date))}, ${hm(x.start)}–${hm(x.end)} sahaja. Waktu mingguan coach tidak berubah.`, ok: 'Benarkan',
      onOk: async () => { try { await insert('staff_avail_dates', [{ staff_id: x.coach_id, on_date: x.date, kind: 'extra', from_time: hm(x.start), to_time: hm(x.end), note: 'Dibenarkan admin dari Slot & Tempahan' }]); x.coach_ok = 'ok'; toast('Coach dibenarkan'); render(); } catch (e) { toast(e.message || 'Gagal', 'bad'); } } }); },
  'asl-all': () => { UI.aslAll = !UI.aslAll; render(); },
  'asl-wk': n => { const k = Number(n); UI.aslFrom = k ? addDays(from(), 7 * k) : monOf(todayISO()); S.aSlots = null; UI.aslSel = new Set(); render(); },
  'asl-sel': ids => { const s = UI.aslSel ||= new Set(), L = String(ids).split(',').filter(Boolean); if (L.every(i => s.has(i))) L.forEach(i => s.delete(i)); else L.forEach(i => s.add(i)); render(); },
  'asl-set': key => { const [id, st] = key.split('|'), x = slotOf(id);
    if (st === 'open') return confirmModal({ title: 'Buka slot?', message: `${esc(lbl(x))}<br><br>Pelajar slot tetap yang layak dimasukkan dahulu. Ibu bapa boleh semak Jadual atau tempah tempat yang masih ada.`, ok: 'Buka & maklumkan', onOk: () => run(() => setState([id], 'open'), 'Slot dibuka') });
    return run(() => setState([id], st), 'Slot dikemas kini'); },
  'asl-open-drafts': () => { const ids = S.aSlots.filter(x => x.state === 'draft' && x.coach_ok === 'ok').map(x => x.id);
    confirmModal({ title: `Buka ${ids.length} slot?`, message: 'Satu notifikasi ringkas dihantar kepada setiap ibu bapa berkaitan (bukan satu per slot). Coach juga dimaklumkan.', ok: 'Buka semua', onOk: () => run(() => setState(ids, 'open'), `${ids.length} slot dibuka`) }); },
  'asl-bulk': op => { const ids = [...(UI.aslSel || [])]; if (!ids.length) return;
    if (op === 'lastcall') return run(async () => { const n = live() ? await rpc('admin_slot_lastcall', { p_ids: ids }) : 0; toast(`Panggilan terakhir dihantar kepada ${n} ibu bapa`); }, null);
    confirmModal({ title: `${STATE[op]?.[0] || op} — ${ids.length} slot?`, message: op === 'open' ? 'Ibu bapa berkaitan akan dimaklumkan.' : op === 'closed' ? 'Tempahan baharu ditutup; senarai menunggu tamat dan dimaklumkan.' : 'Slot disembunyikan daripada ibu bapa.', ok: 'Teruskan',
      onOk: () => run(async () => { await setState(ids, op); UI.aslSel = new Set(); }, 'Selesai') }); },
  'asl-lastcall': id => run(async () => { const n = live() ? await rpc('admin_slot_lastcall', { p_ids: [id] }) : 0; toast(`Panggilan terakhir dihantar kepada ${n} ibu bapa`); }, null),
  'asl-court': id => { const x = slotOf(id); if (!x) return;
    const closed = x.state === 'closed';
    openModal({ title: closed ? 'Court ditempah — sahkan sesi' : 'Langkah 1: court & coach', wide: true, submit: closed ? 'Sahkan & maklumkan' : x.state === 'draft' ? 'Simpan' : 'Simpan',
      body: `<p style="font-size:13.5px;margin-bottom:10px"><b>${esc(lbl(x))}</b> · ${x.count}/${x.cap} pelajar</p>
      <div class="form-grid">${F('No. court (selepas ditempah di venue)', 'court', { value: x.court || '', req: true, ph: 'cth. RC10 atau Court A' })}</div>
      ${coachPick(x.coach_id)}
      ${x.state === 'draft' ? `<label class="chk" style="margin-top:10px"><input type="checkbox" name="open_now" checked> Langkah 2: terus buka slot & maklumkan ibu bapa</label>` : ''}
      ${closed ? `<label class="chk" style="margin-top:10px"><input type="checkbox" name="notify" checked> Maklumkan ibu bapa & coach</label>` : ''}
      <p class="muted" style="font-size:12px;margin-top:8px">Polisi court: batal percuma sehingga 48 jam sebelum. Jika slot bawah minimum, sistem beri amaran ${rules().decision_hours || 54} jam sebelum supaya court sempat dibatalkan.</p>`,
      onSubmit: async d => { await run(async () => {
        if (live()) { await rpc('admin_slot_court', { p_id: id, p_court: d.court, p_coach: d.coach_id || null, p_open: !!d.open_now });
          if (closed) await rpc('admin_slot_set', { p_ids: [id], p_state: 'confirmed', p_notify: !!d.notify }); }
        else { await update('class_sessions', id, { court: d.court, court_at: new Date().toISOString(), coach_id: d.coach_id || byId('class_sessions', id)?.coach_id || null }); if (d.open_now) await setState([id], 'open'); if (closed) await setState([id], 'confirmed'); }
      }, closed ? 'Sesi disahkan' : d.open_now ? 'Court disimpan & slot dibuka' : 'Court & coach disimpan'); } });
    setTimeout(() => fillCoaches(x, x.coach_id), 30); },
  'asl-cancel': id => { const x = slotOf(id);
    openModal({ title: 'Batalkan slot?', submit: 'Batalkan slot', body: `<p style="font-size:13.5px">${esc(lbl(x))} · ${x.count} pelajar</p><p class="muted" style="font-size:13px;margin:8px 0">Ibu bapa & coach dimaklumkan. Tempahan dipadam dan sesi tidak ditolak daripada pakej (akademi batalkan — tiada caj).</p>${F('Sebab (dipaparkan kepada ibu bapa)', 'reason', { req: true, full: true, ph: 'cth. tidak cukup minimum pelajar' })}`,
      onSubmit: async d => { await run(async () => { if (live()) await rpc('admin_slot_cancel', { p_id: id, p_reason: d.reason }); else await update('class_sessions', id, { status: 'cancelled', cancel_reason: d.reason }); }, 'Slot dibatalkan'); } });
    document.querySelector('#mform [type=submit]')?.classList.add('danger'); },
  'asl-extend': id => confirmModal({ title: 'Buka sesi sambungan?', message: 'Pastikan court sudah ditempah. Slot sambungan dibuka dan ibu bapa dalam senarai menunggu dimaklumkan.', ok: 'Buka sambungan',
    onOk: () => run(async () => { if (live()) await rpc('admin_slot_extend', { p_ask: id, p_open: true }); else toast('Demo: perlu pelayan'); }, 'Sesi sambungan dibuka') }),
  'asl-ask-x': id => run(async () => { await update('slot_asks', id, { status: 'dismissed' }); }, 'Diabaikan'),
  'asl-acc': id => run(async () => { const r = live() ? await rpc('slot_accept_request', { p_req: id, p_note: null }) : (await update('booking_requests', id, { status: 'accepted' }), { result: 'booked' });
    toast(r?.result === 'waitlist' ? 'Slot penuh — pelajar dimasukkan ke senarai menunggu' : 'Diterima & ditempah'); }, null),
  'asl-add': id => { const x = slotOf(id), have = new Set([...x.students.map(s => s.id), ...x.waitlist.map(w => w.student_id)]);
    const L = T('students').filter(s => s.status === 'active' && !s.archived_at && !have.has(s.id)).sort((a, b) => (a.programme_id === x.programme_id ? 0 : 1) - (b.programme_id === x.programme_id ? 0 : 1) || a.full_name.localeCompare(b.full_name));
    openModal({ title: 'Tambah pelajar ke slot', submit: 'Tambah', body: `<p class="muted" style="font-size:13px;margin-bottom:10px">${esc(lbl(x))} · ${x.count}/${x.cap}</p><input class="input" data-on-input="asl-q" placeholder="Cari nama pelajar…" autocomplete="off" style="margin-bottom:8px">${F('Pelajar', 'sid', { req: true, opts: [['', '— pilih —'], ...L.map(s => [s.id, s.full_name + (s.programme_id === x.programme_id ? ' · ' + progName(s.programme_id) + ' ✓' : ' (' + progName(s.programme_id) + ')')])] })}
      <p class="muted" style="font-size:12px;margin-top:4px">Pelajar program ${esc(progName(x.programme_id))} disenaraikan dahulu (✓), diikuti program lain.</p>
      <p class="muted" style="font-size:12.5px;margin-top:8px">Admin boleh tambah walaupun umur di luar kumpulan atau tiada pakej. Jika slot penuh, pelajar masuk senarai menunggu. Ibu bapa tidak dimaklumkan secara automatik.</p>`,
      onSubmit: async d => { if (!d.sid) return false; await run(async () => { const r = live() ? await rpc('slot_book', { p_student: d.sid, p_session: id, p_note: null }) : null; if (r?.result === 'waitlist') toast('Slot penuh — dimasukkan ke senarai menunggu'); }, 'Pelajar ditambah'); } }); },
  'asl-wa': id => { const x = slotOf(id); if (!x) return;
    const session = byId('class_sessions', id), cls = session && byId('classes', session.class_id);
    const listed = [...x.students.map(s => s.name), ...(cls ? attendanceTrials(session, cls).map(t => `${trialName(t)} (Trial)`) : [])];
    const txt = `*${x.programme}${x.age_band ? ' (' + bandLbl(x.age_band) + ')' : ''}*\n${dayLbl(x.date)} · ${hm(x.start)}–${hm(x.end)}\n📍 ${x.venue}${x.court ? ' · Court ' + x.court : ''}\nCoach ${x.coach || '-'}\n\n${listed.map((name, i) => `${i + 1}. ${name}`).join('\n')}${[...Array(Math.max(x.cap - listed.length, 0))].map((_, i) => `\n${listed.length + i + 1}. `).join('')}${x.waitlist.length ? `\n\n_Senarai menunggu:_\n${x.waitlist.map((w, i) => `${i + 1}. ${w.name}`).join('\n')}` : ''}`;
    const bk = T('attendance').filter(a => a.session_id === id && a.status === 'booked');
    openModal({ title: 'Senarai pelajar', cancel: 'Tutup', body: `<textarea style="width:100%;min-height:220px" data-noi18n>${esc(txt)}</textarea><div class="actions" style="margin-top:10px"><button type="button" class="btn primary" data-action="copy-text" data-id="${esc(txt)}">Salin untuk WhatsApp</button></div>
      ${bk.length ? `<h4 style="margin:16px 0 6px;font-size:13.5px">Keluarkan tempahan (tempat dibuka semula, senarai menunggu dinaikkan)</h4><ul class="list">${bk.map(a => `<li class="list-item"><div class="li-main">${esc(byId('students', a.student_id)?.full_name || '')}</div><button type="button" class="btn sm danger-o" data-action="asl-rm" data-id="${a.id}">Keluarkan</button></li>`).join('')}</ul>` : ''}` }); },
  'asl-rm': id => confirmModal({ title: 'Keluarkan tempahan?', message: 'Tempahan ini dipadam (tiada caj). Pelajar pertama dalam senarai menunggu akan ditempah automatik jika ada pakej.', ok: 'Keluarkan', danger: true,
    onOk: () => run(async () => { await remove('attendance', id); }, 'Tempahan dikeluarkan') }),
  'asl-edit': id => { const x = slotOf(id), s = byId('class_sessions', id) || {};
    const coaches = T('staff').filter(c => c.active !== false).sort((a, b) => a.full_name.localeCompare(b.full_name));
    openModal({ title: 'Edit slot', submit: 'Simpan', body: `<p class="muted" style="font-size:13px;margin-bottom:10px">${esc(lbl(x))}</p><div class="form-grid">
      ${F('Coach', 'coach_id', { value: x.coach_id || '', opts: [['', '— coach kelas —'], ...coaches.map(c => [c.id, c.full_name])] })}
      ${F('Kumpulan umur', 'age_band', { value: x.age_band || '', opts: [['', 'Semua umur'], ...BANDS] })}
      ${F('Had pelajar', 'cap', { type: 'number', min: 1, value: x.cap, req: true })}${F('Minimum', 'min', { type: 'number', min: 1, value: x.min, req: true })}
      ${F('Mula', 'start', { type: 'time', value: x.start })}${F('Tamat', 'end', { type: 'time', value: x.end })}
      ${F('Court', 'court', { value: x.court || '' })}
      ${F('Penerangan kad (dilihat ibu bapa)', 'note', { type: 'textarea', full: true, value: s.slot_note || x.note || '', ph: 'cth. Fokus footwork untuk pemula. Bawa raket & botol air.' })}</div>
      <p class="muted" style="font-size:12.5px;margin-top:8px">Had disyorkan ${esc(x.programme)}: ${ruleOf(x.programme_id).cap} (maks ${ruleOf(x.programme_id).max} dengan kelulusan pemilik), minimum ${ruleOf(x.programme_id).min}.</p>`,
      onSubmit: async d => { const r = ruleOf(x.programme_id), cap = Number(d.cap);
        if (cap > r.max && !confirm(`Had ${cap} melebihi maksimum ${r.max} untuk ${x.programme}. Teruskan (kelulusan pemilik)?`)) return false;
        if (d.start && d.end && d.start >= d.end) { toast('Masa tamat mesti selepas mula', true); return false; }
        await run(async () => { await update('class_sessions', id, { coach_id: d.coach_id || null, age_band: d.age_band || null, cap, min_students: Number(d.min), start_time: d.start || null, end_time: d.end || null, court: d.court || null, slot_note: d.note || null }); }, 'Slot dikemas kini'); } }); },
  'asl-gen': () => { const f0 = addDays(monOf(todayISO()), 7), t0 = addDays(f0, 7 * rules().open_weeks - 1);
    const cls = T('classes').filter(c => c.active && byId('programmes', c.programme_id)?.kind === 'group').sort((a, b) => venueName(a.venue_id).localeCompare(venueName(b.venue_id)) || a.weekday - b.weekday || (a.start_time || '').localeCompare(b.start_time || ''));
    const byV = {}; cls.forEach(c => (byV[c.venue_id] ||= []).push(c));
    openModal({ title: 'Jana draf slot', submit: 'Jana draf', wide: true, body: `<div class="form-grid">${F('Dari', 'from', { type: 'date', value: f0, req: true })}${F('Hingga', 'to', { type: 'date', value: t0, req: true })}</div>
      <p class="muted" style="font-size:12.5px;margin:8px 0">Draf dicipta untuk kelas dipilih (tiada notifikasi). Sesi yang sudah wujud dikekalkan bersama tempahannya. Had = had program × bilangan coach. Semak, kemudian tekan <b>Buka</b>.</p>
      <div class="asl-gen">${Object.entries(byV).map(([v, L]) => `<div><b>${esc(venueName(v))}</b>${L.map(c => `<label class="chk"><input type="checkbox" name="cls" value="${c.id}" checked> ${DAYS[c.weekday]} ${hm(c.start_time)}–${hm(c.end_time)} · ${esc(progName(c.programme_id))}${c.age_band ? ' · ' + bandLbl(c.age_band) : ''} · ${c.coach_id ? esc(staffName(c.coach_id)) : '<i>tiada coach</i>'}</label>`).join('')}</div>`).join('')}</div>`,
      onSubmit: async d => { const ids = [].concat(d.cls || []).filter(Boolean); if (!ids.length) { toast('Pilih sekurang-kurangnya satu kelas', true); return false; }
        if (d.to < d.from) { toast('Tarikh tidak sah', true); return false; }
        await run(async () => { let r;
          if (live()) r = await rpc('admin_slot_generate', { p_from: d.from, p_to: d.to, p_classes: ids });
          else { r = { created: 0, marked: 0, warnings: [] }; ids.forEach(cid => { const c = byId('classes', cid); for (let x = d.from; x <= d.to; x = addDays(x, 1)) { if (parseISO(x).getDay() !== c.weekday || x < todayISO()) continue; const ex = T('class_sessions').find(s => s.class_id === cid && s.session_date === x);
            if (ex) { if (!ex.slot_state && ex.status === 'scheduled') { ex.slot_state = 'draft'; ex.cap ??= Math.min(c.capacity, ruleOf(c.programme_id).cap); r.marked++; } }
            else { S.t.class_sessions.push({ id: crypto.randomUUID(), class_id: cid, session_date: x, status: 'scheduled', slot_state: 'draft', slot_kind: 'group', cap: Math.min(c.capacity, ruleOf(c.programme_id).cap), min_students: ruleOf(c.programme_id).min, age_band: c.age_band || null }); r.created++; } } }); }
          UI.aslFrom = monOf(d.from);
          toast(`${r.created} draf baharu, ${r.marked} sesi sedia ada ditanda${r.warnings?.length ? ` · ${r.warnings.length} amaran coach` : ''}`); }, null); } }); },
  'asl-new': reqIds => { const rq = String(reqIds || '').split(',').map(id => byId('booking_requests', id)).filter(Boolean), b = rq[0];
    const coaches = T('staff').filter(c => c.active !== false).sort((a, c) => a.full_name.localeCompare(c.full_name)), progs = T('programmes').filter(p => p.active !== false);
    const tm = String(b?.pref_time || '').match(/(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm|pg|ptg|mlm)?/i), st = tm ? `${String(Number(tm[1]) + (/pm|ptg|mlm/i.test(tm[3] || '') && Number(tm[1]) < 12 ? 12 : 0)).padStart(2, '0')}:${tm[2] || '00'}` : '09:00';
    let d0 = addDays(todayISO(), 7); if (b?.pref_days?.length) for (let i = 7; i < 21; i++) { const x = addDays(todayISO(), i); if (b.pref_days.includes(parseISO(x).getDay())) { d0 = x; break; } }
    openModal({ title: rq.length ? `Cipta slot untuk ${rq.length} permohonan` : 'Slot tambahan / personal kongsi', submit: 'Cipta', body: `<div class="form-grid">
      ${F('Jenis', 'kind', { opts: [['group', 'Kumpulan'], ['personal_open', 'Personal kongsi (2-to-1 / 3-to-1)']] })}
      ${F('Program', 'programme_id', { req: true, value: b?.programme_id || '', opts: progs.map(p => [p.id, p.name]) })}
      ${F('Lokasi', 'venue_id', { req: true, value: b?.venue_id || '', opts: [['', '— pilih —'], ...T('venues').filter(v => v.active).map(v => [v.id, v.name])] })}
      ${F('Tarikh', 'date', { type: 'date', req: true, value: d0, min: todayISO() })}${F('Mula', 'start', { type: 'time', req: true, value: st })}${F('Tamat', 'end', { type: 'time', req: true, value: addH(st, 2) })}
      ${F('No. court (jika sudah ditempah)', 'court', { ph: 'cth. RC10' })}
      <div class="f full"><button type="button" class="btn sm" data-action="asl-cosug">Cadang coach untuk masa ini</button></div>
      ${coachPick('')}
      ${F('Kumpulan umur', 'age_band', { opts: [['', 'Semua umur'], ...BANDS] })}
      ${F('Had', 'cap', { type: 'number', min: 1, ph: 'ikut program' })}${F('Minimum', 'min', { type: 'number', min: 1, ph: 'ikut program' })}
      ${F('Status', 'state', { opts: [['draft', 'Draf (belum dimaklumkan)'], ['open', 'Terus buka & maklumkan']] })}
      ${F('Penerangan kad', 'note', { type: 'textarea', full: true })}</div>
      ${rq.length ? `<label class="chk" style="margin-top:10px"><input type="checkbox" name="close_req" checked> Tanda ${rq.length} permohonan sebagai diterima (ibu bapa boleh tempah bila slot dibuka)</label>` : ''}`,
      onSubmit: async d => { if (d.start >= d.end) { toast('Masa tamat mesti selepas mula', true); return false; }
        await run(async () => {
          if (!live()) { toast('Demo: perlu pelayan'); return; }
          const sid = await rpc('admin_slot_create', { p: { kind: d.kind, programme_id: d.programme_id, venue_id: d.venue_id, date: d.date, start: d.start, end: d.end, coach_id: d.coach_id || '', court: d.court || '', age_band: d.age_band || '', cap: d.cap || '', min: d.min || '', state: 'draft', note: d.note || '' } });
          if (d.state === 'open') { if (courtFirst() && !d.court) toast('Slot disimpan sebagai draf — isi court dahulu sebelum dibuka.'); else await rpc('admin_slot_set', { p_ids: [sid], p_state: 'open', p_notify: true }); }
          if (d.close_req) for (const r of rq) await update('booking_requests', r.id, { status: 'accepted', handled_at: new Date().toISOString(), admin_note: `Slot dicipta: ${fmtShort(d.date)} ${d.start}` });
          UI.aslFrom = monOf(d.date);
        }, 'Slot dicipta'); } }); },
  'asl-settings': () => { const r = rules(), P = ['Foundation', 'Performance', 'Elite'];
    const cls = T('classes').filter(c => c.active && byId('programmes', c.programme_id)?.kind === 'group').sort((a, b) => venueName(a.venue_id).localeCompare(venueName(b.venue_id)) || a.weekday - b.weekday);
    openModal({ title: 'Tetapan slot', submit: 'Simpan', wide: true, body: `<div class="form-grid">
      ${F('Tutup tempahan (jam sebelum sesi)', 'close_hours', { type: 'number', min: 1, value: r.close_hours })}${F('Panggilan terakhir (jam sebelum)', 'last_call_hours', { type: 'number', min: 1, value: r.last_call_hours })}
      ${F('Jana draf berapa minggu', 'open_weeks', { type: 'number', min: 1, max: 9, value: r.open_weeks })}${F('Laporan coach dalam (jam)', 'report_hours', { type: 'number', min: 1, value: r.report_hours })}</div>
      <label class="chk" style="margin-top:8px"><input type="checkbox" name="auto_last_call" ${r.auto_last_call ? 'checked' : ''}> Hantar panggilan terakhir secara automatik</label><br>
      <label class="chk" style="margin-top:8px"><input type="checkbox" name="court_first" ${r.court_first !== false ? 'checked' : ''}> Court dulu: slot hanya boleh dibuka selepas court ditempah</label>
      <label class="chk" style="margin-top:8px"><input type="checkbox" name="smart" ${r.smart !== false ? 'checked' : ''}> Smart scheduling: kelas mingguan jadi slot (draf → court → coach → buka). Tempahan dalam sesi lama dipindah automatik ke slot yang dibuka pada masa &amp; lokasi sama</label>
      <div class="form-grid" style="margin-top:8px">${F('Amaran keputusan minimum (jam sebelum sesi)', 'decision_hours', { type: 'number', min: 49, value: r.decision_hours || 54 })}</div>
      <h4 style="margin:16px 0 6px;font-size:14px">Had & minimum ikut program</h4><table class="tbl"><tr><th>Program</th><th>Had biasa</th><th>Maks (kelulusan)</th><th>Minimum</th></tr>
      ${P.map(p => { const x = { ...r.default, ...(r.programmes?.[p] || {}) }; return `<tr><td>${p}</td><td><input type="number" min="1" name="${p}_cap" value="${x.cap}"></td><td><input type="number" min="1" name="${p}_max" value="${x.max}"></td><td><input type="number" min="1" name="${p}_min" value="${x.min}"></td></tr>`; }).join('')}</table>
      <h4 style="margin:16px 0 6px;font-size:14px">Kumpulan umur & penerangan setiap kelas mingguan</h4><div class="asl-cls">${cls.map(c => `<div class="asl-c"><span>${esc(venueName(c.venue_id))} · ${DAYS[c.weekday]} ${hm(c.start_time)} · ${esc(progName(c.programme_id))}</span>
        <select name="ab_${c.id}"><option value="">Semua umur</option>${BANDS.map(([v, l]) => `<option value="${v}" ${c.age_band === v ? 'selected' : ''}>${l}</option>`).join('')}</select><input name="nt_${c.id}" value="${esc(c.slot_note || '')}" placeholder="Penerangan kad (pilihan)"></div>`).join('')}</div>`,
      onSubmit: async d => {
        const programmes = { ...(r.programmes || {}) }; P.forEach(p => { programmes[p] = { cap: Number(d[p + '_cap']), max: Number(d[p + '_max']), min: Number(d[p + '_min']) }; });
        await saveSetting('slot_rules', { ...setting0(), close_hours: Number(d.close_hours), last_call_hours: Number(d.last_call_hours), open_weeks: Number(d.open_weeks), report_hours: Number(d.report_hours), auto_last_call: !!d.auto_last_call, court_first: !!d.court_first, smart: !!d.smart, decision_hours: Number(d.decision_hours) || 54, programmes });
        for (const c of cls) { const ab = d['ab_' + c.id] || null, nt = (d['nt_' + c.id] || '').trim() || null; if (ab !== (c.age_band || null) || nt !== (c.slot_note || null)) await update('classes', c.id, { age_band: ab, slot_note: nt }); }
        toast('Tetapan slot disimpan'); S.aSlots = null; render(); } }); },
});
ACTIONS['asl-cosug'] = () => { const f = document.getElementById('mform'); if (!f) return; const g = n => f.elements[n]?.value;
  if (!g('venue_id') || !g('date') || !g('start') || !g('end')) return toast('Isi lokasi, tarikh dan masa dahulu', true);
  fillCoaches({ venue_id: g('venue_id'), date: g('date'), start: g('start'), end: g('end'), programme_id: g('programme_id') }, g('coach_id')); };
const setting0 = () => (S.t.settings?.find(s => s.key === 'slot_rules')?.value) || {};
const addH = (t, h) => `${String(Math.min(Number(t.slice(0, 2)) + h, 23)).padStart(2, '0')}${t.slice(2)}`;
// v141: cari pelajar dalam senarai tambah-ke-slot
INPUTS['asl-q'] = (v, el) => { const f = el.closest('form, .modal, #mform') || document; const sel = f.querySelector('select[name=sid]'); if (!sel) return;
  const q = v.trim().toLowerCase(); let first = null;
  [...sel.options].forEach(o => { const hit = !o.value || !q || o.text.toLowerCase().includes(q); o.hidden = !hit; if (hit && o.value && !first) first = o; });
  if (q && first) sel.value = first.value; };
