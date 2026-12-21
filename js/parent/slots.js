// v129: Portal ibu bapa — kad slot latihan (tempah / senarai menunggu / mohon sertai), "Mohon slot" dan tempahan personal coaching ikut masa lapang coach.
import { ACTIONS, INPUTS } from '../registry.js';
import { S, rpc, insert, refresh } from '../data.js';
import { esc, shortName, F, UI, app, toast, openModal, hm, todayISO, addDays, DAYS, friendlyError, fmtShort, parseISO } from '../ui.js';
import { T, byId, venueName, progName, pkgRemaining } from '../admin/helpers.js';
import { t } from '../i18n.js';
import { tr } from '../i18n-dom.js';
import { photoAvatar } from '../media.js';
import { bandLbl, fill, closeAt, fmtWhen, dayLbl, loadParentSlots, rules, ageCheck } from '../slots-core.js';

const render = () => app.render();
const me = () => S.profile?.id;
const kShort = k => shortName(k?.full_name, myKids().map(x => x.full_name));
const myKids = () => T('students').filter(s => s.guardian_id === me() && !s.merged_into && !s.archived_at);
const pkgFor = (kid, prog, date) => T('student_packages').filter(p => p.student_id === kid && p.status === 'active' && p.programme_id === prog && (!p.expires_on || p.expires_on >= date) && pkgRemaining(p) > 0)
  .sort((a, b) => (a.expires_on || '9').localeCompare(b.expires_on || '9'))[0];

/* Program anak (pakej aktif/menunggu + program pelajar) dan lokasi biasa anak (kehadiran 90 hari, kemudian lokasi pelajar) */
const kidProgs = k => { const ids = new Set(T('student_packages').filter(p => p.student_id === k.id && ['active', 'pending'].includes(p.status)).map(p => p.programme_id));
  if (k.programme_id) ids.add(k.programme_id); return ids; };
const kidVenue = k => { const since = addDays(todayISO(), -90), cnt = {};
  T('attendance').filter(a => a.student_id === k.id && a.session_date >= since && ['present', 'late', 'booked'].includes(a.status)).forEach(a => {
    const cs = byId('class_sessions', a.session_id), v = cs?.venue_id || byId('classes', cs?.class_id)?.venue_id; if (v) cnt[v] = (cnt[v] || 0) + 1; });
  const top = Object.entries(cnt).sort((a, b) => b[1] - a[1])[0]?.[0] || k.venue_id; return top ? venueName(top) : ''; };

function ensure() {
  if (S.pSlots && S.pSlots !== 'loading') return true;
  if (S.pSlots !== 'loading') {
    S.pSlots = 'loading'; S.pSlotsErr = null;
    const kids = S.mode === 'demo' ? (myKids().length ? myKids() : T('students').slice(0, 2)) : myKids();
    loadParentSlots(kids).then(r => { S.pSlots = r || []; render(); }).catch(e => { console.warn(e); S.pSlots = []; S.pSlotsErr = friendlyError(e); render(); });
  }
  return false;
}
export const reloadSlots = () => { S.pSlots = null; };

const kidState = (x, k) => (x.mine || []).find(m => m.student_id === k.id) || { status: null, age: ageCheck(k.birth_date, x.age_band, x.date) };
function actionFor(x, k) {
  const m = kidState(x, k), key = `${x.id}|${k.id}`, closed = x.state !== 'open' || closeAt(x) < new Date();
  if (m.status === 'booked' || m.status === 'present' || m.status === 'late') return `<span class="badge b-ok">✓ ${t('Tempat anak ditempah')}</span><a class="btn sm ghost" href="#jadual">${t('Urus di Jadual')}</a>`;
  if (m.status === 'unpaid') return `<span class="badge b-warn">${t('Slot tetap — belum ditempah')}</span><a class="btn sm primary" href="#yuran">${t('Bayar untuk dapatkan tempat')}</a>`;
  if (m.status === 'enrolled') return `<span class="badge b-muted">${t('Slot tetap')} ✓</span>`;
  if (m.status === 'waiting') return `<span class="badge b-warn">${t('Senarai menunggu')}</span><button class="btn sm danger-o" data-action="sl-leave" data-id="${key}">${t('Keluar')}</button>`;
  if (m.status === 'pending') return `<span class="badge b-warn">${t('Menunggu pengesahan admin')}</span>`;
  if (closed) return `<span class="badge b-muted">${x.state === 'confirmed' ? t('Sesi disahkan') : t('Tempahan ditutup')}</span>`;
  if (m.age === 'no') return `<span class="badge b-muted" title="${esc(t('Pilih slot lain atau guna Mohon slot'))}">${t('Bukan kumpulan umur anak')}</span>`;
  if (m.age === 'ask') return `<button class="btn sm" data-action="sl-book" data-id="${key}">${t('Mohon sertai')}</button>`;
  if (x.seats <= 0) return `<button class="btn sm" data-action="sl-book" data-id="${key}">${t('Masuk senarai menunggu')}</button>`;
  return `<button class="btn primary sl-cta" data-action="sl-book" data-id="${key}">${pkgFor(k.id, x.programme_id, x.date) ? t('Tempah · guna 1 sesi pakej') : T('student_packages').some(p => p.student_id === k.id && p.status === 'active' && pkgRemaining(p) > 0) ? t('Tempah · program lain (bayar berasingan)') : t('Tempah')}</button>`;
}
function card(x, k) {
  const full = x.seats <= 0, below = x.count < x.min;
  return `<div class="sl-card st-${x.state}${full ? ' full' : ''}">
    <div class="sl-top"><div class="sl-time"><b>${hm(x.start)}</b><span>${hm(x.end)}</span></div>
      <div class="sl-main"><div class="sl-title">${esc(tr(x.programme))}${x.age_band ? ` <span class="badge b-info">${t(bandLbl(x.age_band))}</span>` : ''}${x.ext ? ` <span class="badge b-purple">${t('Sesi sambungan')}</span>` : ''}${x.kind === 'personal_open' ? ` <span class="badge b-purple">${t('Personal kongsi')}</span>` : ''}</div>
        <div class="sl-meta">📍 ${esc(x.venue || '')}</div>
        <div class="sl-meta sl-court ${x.court_ok || x.state === 'confirmed' ? 'ok' : ''}">${(x.court_ok || x.state === 'confirmed') && x.court ? `✓ ${t('Gelanggang ditempah')}: <b>${esc(x.court)}</b>` : x.court_ok || x.state === 'confirmed' ? `✓ ${t('Gelanggang disahkan')}` : `🕓 ${t('Gelanggang belum disahkan')}`}</div>
        ${x.coach ? `<div class="sl-coach">${photoAvatar(x.coach, x.coach_photo, { size: 34 })}<span><b>Coach ${esc(x.coach)}</b></span></div>` : ''}</div></div>
    <div class="sl-row"><b class="sl-joined">${t('{n}/{c} pelajar', { n: x.count, c: x.cap })}</b><span class="sl-left ${full ? 'full' : x.seats === 1 ? 'last' : ''}">${full ? t('Penuh') + (x.waiting ? ' · ' + t('{n} menunggu', { n: x.waiting }) : '') : x.seats === 1 ? t('Tinggal 1 tempat') : t('{n} tempat kosong', { n: x.seats })}</span></div>
    ${fill(x.count, x.cap, x.min)}
    <div class="sl-sub">${t('Minimum {n} pelajar', { n: x.min })} · ${below ? t('perlu {n} lagi untuk sesi berjalan', { n: x.min - x.count }) : `<b class="t-ok">✓ ${t('Minimum dicapai')}</b>`}</div>
    ${x.note ? `<div class="sl-note">${esc(x.note)}</div>` : ''}
    <div class="sl-foot"><span class="sl-close">${x.state === 'open' ? `⏳ ${t('Tutup')} ${fmtWhen(closeAt(x))}` : ''}</span><div class="actions">${actionFor(x, k)}</div></div></div>`;
}

/** Tab "Slot latihan" dalam halaman Tempah. */
export function slotTab(k) {
  if (!ensure()) return `<div class="boot">${t('Memuatkan slot…')}</div>`;
  const all = Array.isArray(S.pSlots) ? S.pSlots : [];
  UI.slKid = k.id; const kp = kidProgs(k), mineX = x => !!kidState(x, k).status;
  const pool = kp.size ? all.filter(x => kp.has(x.programme_id) || mineX(x)) : all;
  const vs = [...new Map(pool.map(x => [x.venue, x.venue])).keys()].filter(Boolean), ps = [...new Map(pool.map(x => [x.programme_id, x.programme])).entries()];
  // Profile locations are default filters, not booking permissions.
  const linked = T('student_programmes').filter(p => p.student_id === k.id).map(p => p.venue_id);
  const profileVenues = [...new Set([k.venue_id, ...linked].filter(Boolean))];
  const profileLabels = profileVenues.map(id => byId('venues', id)?.name).filter(Boolean);
  const combined = '__profile_venues__', showProfileVenues = profileVenues.length > 1;
  const choices = showProfileVenues ? [combined, ...vs] : vs;
  UI.slVk ||= {};
  const primary = k.venue_id ? venueName(k.venue_id) : '';
  const singleVenue = profileLabels[0] || primary || kidVenue(k);
  const defaultVenue = showProfileVenues ? combined : vs.includes(singleVenue) ? singleVenue : '';
  const savedVenue = UI.slVk[k.id];
  const vf = savedVenue === '' || choices.includes(savedVenue) ? savedVenue : defaultVenue;
  const pf = UI.slP ?? '', fitOnly = UI.slFit !== false;
  // Live RPC rows may carry only the venue name; demo rows also include the venue ID.
  const venueMatches = x => !vf || (vf === combined ? (x.venue_id ? profileVenues.includes(x.venue_id) : profileLabels.includes(x.venue)) : x.venue === vf);
  const list = pool.filter(x => mineX(x) || (venueMatches(x) && (!pf || x.programme_id === pf) && (!fitOnly || kidState(x, k).age !== 'no')));
  const dates = [...new Set(list.map(x => x.date))];
  const r = rules();
  return `<div class="card card-pad mb sl-intro"><div class="filters">
      <label class="field"><select data-on-change="sl-v"><option value="" ${!vf ? 'selected' : ''}>${t('Semua lokasi')}</option>${showProfileVenues ? `<option value="${combined}" ${vf === combined ? 'selected' : ''}>${t('Lokasi pilihan')}${profileLabels.length ? ': ' + esc(profileLabels.join(' + ')) : ''}</option>` : ''}${vs.map(v => `<option value="${esc(v)}" ${vf === v ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select></label>
      <label class="field"><select data-on-change="sl-p"><option value="">${kp.size ? t('Semua program anak') : t('Semua program')}</option>${ps.map(([id, n]) => `<option value="${id}" ${pf === id ? 'selected' : ''}>${esc(tr(n))}</option>`).join('')}</select></label>
      <label class="chk"><input type="checkbox" data-on-change="sl-fit" ${fitOnly ? 'checked' : ''}> ${t('Sesuai umur {name}', { name: esc(kShort(k)) })}</label></div>
    <p class="muted" style="font-size:12.5px;margin-top:8px">${t('Slot dibuka 2–3 minggu awal. Tempahan tutup {h} jam sebelum sesi (court perlu ditempah). Batal/tukar percuma sebelum {h} jam; selepas itu sesi dikira.', { h: r.close_hours })}</p></div>
    ${S.pSlotsErr ? `<div class="hint warn mb">${esc(S.pSlotsErr)}</div>` : ''}
    ${dates.map(d => `<h3 class="sec-h">${dayLbl(d)}</h3><div class="sl-grid">${list.filter(x => x.date === d).map(x => card(x, k)).join('')}</div>`).join('')
      || `<div class="card empty">${t('Tiada slot dibuka buat masa ini.')}<br><span class="muted" style="font-size:12.5px">${t('Tak jumpa masa yang sesuai? Tekan "Mohon slot" — admin akan buka slot bila cukup permintaan.')}</span></div>`}
    <div class="card card-pad" style="margin-top:14px;display:flex;gap:10px;align-items:center;justify-content:space-between;flex-wrap:wrap"><div><b>${t('Tak jumpa slot yang sesuai?')}</b><div class="muted" style="font-size:12.5px">${t('Beritahu kami hari & masa pilihan. Bila cukup permintaan, slot baharu akan dibuka.')}</div></div>
      <div class="actions"><button class="btn" data-action="sl-request" data-id="${k.id}">${t('Mohon slot')}</button></div></div>`;
}

INPUTS['sl-v'] = v => { UI.slVk ||= {}; if (UI.slKid) UI.slVk[UI.slKid] = v; render(); };
INPUTS['sl-p'] = v => { UI.slP = v; render(); };
INPUTS['sl-fit'] = (v, el) => { UI.slFit = !!el.checked; render(); };

const policyNote = () => `<div class="sl-pol"><b>${t('Polisi ringkas')}</b><ul>
  <li>${t('Batal atau tukar sekurang-kurangnya {h} jam sebelum sesi — percuma.', { h: rules().close_hours })}</li>
  <li>${t('Kurang {h} jam atau tidak hadir — sesi dikira (burn).', { h: rules().close_hours })}</li>
  <li>${t('Sakit / kecemasan: hantar bukti di Jadual; jika diluluskan akademi, sesi tidak ditolak.')}</li>
  <li>${t('Akademi batalkan sesi — tiada caj.')}</li></ul></div>`;

Object.assign(ACTIONS, {
  'sl-book': key => {
    const [sid, kid] = key.split('|'), x = (S.pSlots || []).find(y => y.id === sid), k = byId('students', kid); if (!x || !k) return;
    const m = kidState(x, k), pk = pkgFor(kid, x.programme_id, x.date), mode = m.age === 'ask' ? 'ask' : x.seats <= 0 ? 'wait' : 'book';
    const title = { ask: t('Mohon sertai slot'), wait: t('Masuk senarai menunggu'), book: t('Sahkan tempahan') }[mode];
    const info = mode === 'ask' ? t('Umur {name} di luar kumpulan {band}. Admin akan semak dan sahkan.', { name: esc(kShort(k)), band: t(bandLbl(x.age_band)) })
      : mode === 'wait' ? t('Slot penuh. Anak akan ditempah automatik jika ada tempat kosong (jika pakej masih ada baki), dan anda akan dimaklumkan.')
      : pk ? t('Sesi akan ditolak daripada pakej {p} (baki {n}).', { p: esc(pk.name || ''), n: pkgRemaining(pk) }) : t('Tiada pakej aktif untuk program ini — admin akan sahkan dan menghantar invois. Setiap latihan perlu dibayar dahulu.');
    openModal({ title, submit: { ask: t('Hantar permohonan'), wait: t('Masuk senarai'), book: pk ? t('Tempah') : t('Hantar tempahan') }[mode],
      body: `<div class="sl-sum"><b>${esc(k.full_name)}</b><div>${dayLbl(x.date)} · ${hm(x.start)}–${hm(x.end)}</div><div class="muted">${esc(tr(x.programme))} · ${esc(x.venue || '')}${x.coach ? ' · Coach ' + esc(x.coach) : ''}</div></div>
        <p style="font-size:13.5px;margin:10px 0">${info}</p>${policyNote()}${F(t('Catatan untuk admin/coach (pilihan)'), 'note', { type: 'textarea', full: true })}`,
      onSubmit: async d => {
        let r;
        if (S.mode === 'supabase') r = await rpc('slot_book', { p_student: kid, p_session: sid, p_note: d.note || null });
        else r = demoBook(x, k, mode, pk, d.note);
        const msg = { booked: t('Tempahan berjaya ✅'), waitlist: t('Anda dalam senarai menunggu (#{n}).', { n: r.pos || 1 }), request: t('Tempahan dihantar. Admin akan sahkan selepas bayaran.'), join_request: t('Permohonan dihantar kepada admin.') }[r?.result] || t('Selesai');
        toast(msg); reloadSlots(); await refresh(['attendance', 'booking_requests', 'slot_waitlist', 'student_packages', 'class_sessions']); render();
      } });
  },
  'sl-leave': async key => { const [sid, kid] = key.split('|');
    try { if (S.mode === 'supabase') await rpc('slot_leave_wait', { p_session: sid, p_student: kid });
      else T('slot_waitlist').filter(w => w.session_id === sid && w.student_id === kid).forEach(w => { w.status = 'left'; });
      toast(t('Dikeluarkan dari senarai menunggu')); reloadSlots(); render(); } catch (e) { toast(friendlyError(e), true); } },
  'sl-request': kid => {
    const k = byId('students', kid), progs = T('programmes').filter(p => p.active !== false && p.kind === 'group');
    openModal({ title: t('Mohon slot'), submit: t('Hantar'), body: `<p class="muted" style="font-size:13px;margin-bottom:10px">${esc(k.full_name)}</p><div class="form-grid">
      ${F(t('Program'), 'programme_id', { req: true, value: k.programme_id, opts: progs.map(p => [p.id, tr(p.name)]) })}
      ${F(t('Lokasi pilihan'), 'venue_id', { value: k.venue_id || '', opts: [['', t('Mana-mana')], ...T('venues').filter(v => v.active).map(v => [v.id, v.name])] })}
      <div class="f full">${t('Hari pilihan')}<div class="langchk">${[1, 2, 3, 4, 5, 6, 0].map(d => `<label><input type="checkbox" name="days" value="${d}"> ${DAYS[d]}</label>`).join('')}</div></div>
      ${F(t('Masa pilihan (cth. 9am–11am)'), 'pref_time', { req: true })}
      ${F(t('Catatan'), 'notes', { type: 'textarea', full: true, ph: t('cth. 2 beradik, boleh mula minggu depan') })}</div>`,
      onSubmit: async d => {
        const days = [].concat(d.days || []).filter(Boolean).map(Number); if (!days.length) { toast(t('Pilih sekurang-kurangnya satu hari.'), true); return false; }
        await insert('booking_requests', { student_id: kid, requested_by: S.mode === 'demo' ? null : me(), kind: 'group', action: 'request', source: 'slot', programme_id: d.programme_id, venue_id: d.venue_id || null, pref_days: days, pref_time: d.pref_time, notes: d.notes || null, status: 'new' });
        toast(t('Permohonan slot dihantar. Terima kasih!')); render(); } });
  },
});
function demoBook(x, k, mode, pk, note) {
  const s = byId('class_sessions', x.id);
  if (mode === 'ask' || (!pk && mode === 'book')) { const b = { id: crypto.randomUUID(), student_id: k.id, kind: 'group', action: mode === 'ask' ? 'join' : 'book', class_id: s.class_id, session_id: s.id, session_date: s.session_date, programme_id: x.programme_id, notes: note || null, status: 'new', source: 'slot', created_at: new Date().toISOString() };
    (S.t.booking_requests ||= []).push(b); return { result: mode === 'ask' ? 'join_request' : 'request' }; }
  if (mode === 'wait') { (S.t.slot_waitlist ||= []).push({ id: crypto.randomUUID(), session_id: s.id, student_id: k.id, status: 'waiting', created_at: new Date().toISOString() }); return { result: 'waitlist', pos: T('slot_waitlist').filter(w => w.session_id === s.id && w.status === 'waiting').length }; }
  (S.t.attendance ||= []).push({ id: crypto.randomUUID(), session_id: s.id, student_id: k.id, session_date: s.session_date, status: 'booked', student_package_id: pk?.id || null, note: note || null });
  return { result: 'booked' };
}

/* ---------------- Personal coaching: pilih coach → masa lapang → Menunggu court ---------------- */
const fmtRating = c => c.rating ? `<span class="sl-rate">★ ${Number(c.rating).toFixed(1)} <small>(${c.rating_n})</small></span>` : `<span class="muted" style="font-size:11.5px">${t('Belum ada penilaian')}</span>`;
export function personalTab(k) {
  if (!S.pCoaches) { S.pCoaches = []; (S.mode === 'supabase' ? rpc('parent_coaches') : Promise.resolve(T('staff').filter(x => x.active !== false))).then(r => { S.pCoaches = r || []; render(); }).catch(e => console.warn(e)); }
  const progs = T('programmes').filter(p => p.active !== false && p.kind === 'personal');
  setTimeout(bindPersonal, 0);
  return `<form class="card card-pad mb" id="pcForm" novalidate data-kid="${k.id}">
    <div class="f full"><b>1. ${t('Pilih coach')}</b><div class="coach-pick">${(S.pCoaches || []).map(c => `<label class="cp"><input type="radio" name="coach_id" value="${c.id}" data-on-change="pc-coach">${photoAvatar(c.full_name, c.photo_path, { size: 52 })}<div><b>${esc(c.full_name)}</b>${fmtRating(c)}<span class="pos">${esc(c.specialty || tr(c.position || 'Coach'))}</span>${(c.languages || []).length ? `<span>${c.languages.map(l => ({ ms: 'BM', en: 'EN', zh: '中文', ta: 'TA' })[l] || l).join(' · ')}</span>` : ''}${c.bio ? `<span class="q">${esc(c.bio)}</span>` : c.qualifications ? `<span class="q">${esc(c.qualifications)}</span>` : ''}</div></label>`).join('') || `<div class="muted">${t('Memuatkan coach…')}</div>`}</div></div>
    <div class="f full" style="margin-top:12px"><b>2. ${t('Jenis sesi')}</b><div class="langchk">${[['1', '1-to-1'], ['2', '2-to-1'], ['3', '3-to-1']].map(([v, l], i) => `<label><input type="radio" name="fmt" value="${v}" ${i ? '' : 'checked'}> ${l}</label>`).join('')}</div>
      <div class="muted" style="font-size:12px">${t('2-to-1 / 3-to-1: kongsi coach dengan rakan (yuran dikongsi). Admin boleh buka slot ini kepada pelajar lain.')}</div></div>
    <div class="f full" style="margin-top:12px"><b>3. ${t('Pilih masa')}</b><div id="pcFree" class="pc-free"><span class="muted" style="font-size:13px">${t('Pilih coach dahulu untuk lihat masa lapang.')}</span></div></div>
    <div class="form-grid" style="margin-top:6px">
      ${F(t('Tarikh'), 'date', { type: 'date', req: true, min: addDays(todayISO(), 3) })}
      ${F(t('Mula'), 'start', { type: 'time', req: true, step: 1800 })}
      ${F(t('Tempoh'), 'dur', { value: '60', opts: [['60', t('1 jam')], ['90', t('1.5 jam')], ['120', t('2 jam')]] })}
      ${F(t('Program'), 'programme_id', { req: true, opts: progs.map(p => [p.id, tr(p.name)]) })}
      ${F(t('Lokasi pilihan'), 'venue_id', { opts: [['', t('Mana-mana')], ...T('venues').filter(v => v.active).map(v => [v.id, v.name])] })}
      ${F(t('Catatan (tahap, sasaran, nama rakan 2-to-1)'), 'notes', { type: 'textarea', full: true })}</div>
    <div class="sl-pol" style="margin-top:12px"><b>${t('Polisi personal coaching')}</b><ul><li>${t('Setiap latihan perlu dibayar dahulu.')}</li><li>${t('Batal/tukar sekurang-kurangnya {h} jam sebelum — percuma.', { h: rules().close_hours })}</li><li>${t('Lewat batal / tidak hadir: court hangus + 50% yuran latihan.')}</li><li>${t('Sakit / kecemasan dengan bukti (diluluskan akademi): hanya court hangus.')}</li></ul></div>
    <button class="btn primary" type="submit" style="margin-top:12px">${t('Hantar permintaan')}</button>
    <p class="muted" style="font-size:12.5px;margin-top:8px">${t('Status awal: Menunggu court. Admin tempah court, kemudian anda terima pengesahan & invois.')}</p></form>`;
}
function bindPersonal() {
  const f = document.getElementById('pcForm'); if (!f || f._b) return; f._b = 1;
  f.addEventListener('submit', async e => { e.preventDefault(); if (!f.reportValidity()) return; const fd = new FormData(f), kid = f.dataset.kid;
    const coach = fd.get('coach_id'); if (!coach) return toast(t('Sila pilih coach.'), true);
    const [h, m] = String(fd.get('start')).split(':').map(Number), end = new Date(2000, 0, 1, h, m + Number(fd.get('dur') || 60)), endS = `${String(end.getHours()).padStart(2, '0')}:${String(end.getMinutes()).padStart(2, '0')}`;
    const d = fd.get('date'), fmt = fd.get('fmt') || '1', st = String(fd.get('start'));
    if (d < addDays(todayISO(), 2)) return toast(t('Sila pilih tarikh sekurang-kurangnya 48 jam dari sekarang (court perlu ditempah).'), true);
    let fits = null;   // semak semula masa lapang coach semasa Hantar (data mungkin berubah, atau ibu bapa ubah masa/tempoh)
    try { const L = S.mode === 'supabase' ? await rpc('coach_free_times', { p_coach: coach, p_from: d, p_days: 1 }) || [] : (S.pcFree || []);
      fits = L.some(w => w.date === d && w.from <= st && w.to >= endS); } catch (e) { console.warn(e); }
    if (fits === false && !confirm(t('Masa {a}–{b} pada {d} di luar masa lapang coach (mungkin sudah diambil atau tempoh terlalu panjang). Hantar juga sebagai permintaan untuk admin semak?', { a: st, b: endS, d: fmtShort(d) }))) return;
    try { await insert('booking_requests', { student_id: kid, requested_by: S.mode === 'demo' ? null : me(), kind: 'personal', action: 'book', source: 'portal', programme_id: fd.get('programme_id') || null, venue_id: fd.get('venue_id') || null, coach_id: coach,
        session_date: d, pref_days: [parseISO(d).getDay()], pref_time: `${fd.get('start')}–${endS}`, sessions: 1, notes: [fmt !== '1' ? `[${fmt}-to-1]` : '', fd.get('notes') || ''].filter(Boolean).join(' ') || null, status: 'new' });
      toast(t('Permintaan diterima, belum disahkan — status: Menunggu court.')); UI.pBk = 'mine'; render(); } catch (err) { toast(friendlyError(err), true); } });
}
INPUTS['pc-coach'] = async v => {
  const box = document.getElementById('pcFree'); if (!box) return;
  box.innerHTML = `<span class="muted">${t('Memuatkan masa lapang…')}</span>`;
  try {
    let L;
    if (S.mode === 'supabase') L = await rpc('coach_free_times', { p_coach: v, p_from: null, p_days: 21 }) || [];
    else { const st = byId('staff', v), av = st?.availability || []; L = []; for (let i = 3; i < 24; i++) { const d = addDays(todayISO(), i); av.filter(a => a.d === parseISO(d).getDay()).forEach(a => L.push({ date: d, from: a.from, to: a.to })); } }
    S.pcFree = L;
    if (!L.length) { box.innerHTML = `<span class="muted" style="font-size:13px">${t('Coach ini belum isi masa lapang dalam 3 minggu ini. Isi tarikh & masa pilihan di bawah — admin akan semak dengan coach.')}</span>`; return; }
    const byD = {}; L.forEach(x => (byD[x.date] ||= []).push(x));
    box.innerHTML = Object.entries(byD).map(([d, xs]) => `<div class="pc-day"><b>${dayLbl(d)}</b>${xs.map(x => `<button type="button" class="chip" data-action="pc-pick" data-id="${d}|${x.from}|${x.to}">${x.from}–${x.to}</button>`).join('')}</div>`).join('');
  } catch (e) { box.innerHTML = `<span class="t-bad">${esc(friendlyError(e))}</span>`; }
};
ACTIONS['pc-pick'] = key => { const [d, a, b] = key.split('|'), f = document.getElementById('pcForm'); if (!f) return;
  f.elements.date.value = d; f.elements.start.value = a;
  const span = (parseInt(b) * 60 + Number(b.slice(3))) - (parseInt(a) * 60 + Number(a.slice(3)));
  f.elements.dur.value = span >= 120 ? '120' : span >= 90 ? '90' : '60';
  document.querySelectorAll('#pcFree .chip').forEach(c => c.classList.toggle('on', c.dataset.id === key));
  toast(t('Masa dipilih: {d} {a}', { d: fmtShort(d), a })); };

/* ---------------- Laporan sesi daripada coach (Progres) ---------------- */
import { mediaGrid } from '../media.js';
export function sessionNotesCard(k) {
  const L = T('session_notes').filter(n => n.student_id === k.id).map(n => { const s = byId('class_sessions', n.session_id), c = s && byId('classes', s.class_id), r = T('session_reports').find(x => x.session_id === n.session_id);
    return { n, s, c, r, d: s?.session_date || (n.created_at || '').slice(0, 10) }; }).sort((a, b) => b.d.localeCompare(a.d)).slice(0, 8);
  if (!L.length) return '';
  return `<div class="card mb"><div class="card-head"><div><h3>${t('Laporan sesi daripada coach')}</h3><div class="sub">${t('Fokus latihan & catatan selepas setiap sesi')}</div></div></div>
    ${L.map(({ n, s, c, r, d }) => `<div class="card-pad" style="border-top:1px solid var(--line)"><div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap"><b>${dayLbl(d)}${c ? ' · ' + esc(tr(progName(c.programme_id))) : ''}</b><span class="muted" style="font-size:12px">${n.staff_id ? 'Coach ' + esc(byId('staff', n.staff_id)?.full_name || '') : ''}</span></div>
      ${r?.focus ? `<div style="font-size:13px;margin-top:6px"><b>${t('Fokus')}:</b> ${esc(r.focus)}</div>` : ''}${n.note ? `<div style="font-size:13.5px;margin-top:6px;white-space:pre-line">${esc(n.note)}</div>` : ''}${mediaGrid(n.media)}</div>`).join('')}</div>`;
}

/* ---------------- Gambar kecil anak untuk kad slot ---------------- */
export async function saveKidThumb(studentId, file) {
  if (S.mode !== 'supabase' || !file || !/^image\//.test(file.type)) return;
  const bmp = await createImageBitmap(file), z = Math.min(bmp.width, bmp.height), c = Object.assign(document.createElement('canvas'), { width: 96, height: 96 });
  c.getContext('2d').drawImage(bmp, (bmp.width - z) / 2, (bmp.height - z) / 2, z, z, 0, 0, 96, 96);
  const blob = await new Promise(r => c.toBlob(r, 'image/webp', 0.8)); if (!blob) return;
  const rnd = [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join('');
  const path = `kid/${S.session.user.id}/${rnd}.webp`;
  const { error } = await S.client.storage.from('public-media').upload(path, blob, { contentType: 'image/webp', upsert: false }); if (error) throw error;
  const old = byId('students', studentId)?.avatar_thumb;
  await rpc('parent_set_thumb', { p_student: studentId, p_path: path });
  const k = byId('students', studentId); if (k) k.avatar_thumb = path;
  if (old) S.client.storage.from('public-media').remove([old]).catch(() => {});
}
