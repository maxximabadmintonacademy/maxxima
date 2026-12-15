import { photoAvatar } from '../media.js';
import { canReport, coachCanRecord } from '../coach/session-workflow.js';
// Sesi bertarikh: kategori umur, coach & court setiap kategori, amaran, panel kehadiran.
// Dikongsi oleh Kalendar (admin) dan Portal Coach.
import { ACTIONS, INPUTS } from '../registry.js';
import { S, insert, update, remove, setting, rpc, refresh } from '../data.js';
import { planView, openPlanEditor } from '../planner.js';
import { ic, esc, F, val, badge, avatar, app, toast, openModal, hm, todayISO, addDays, parseISO, fmtDate, DAYS, LABEL } from '../ui.js';
import { T, byId, venueName, progName, staffName, enrolledIn, livePackages, pkgRemaining, EXTRA_TASKS } from './helpers.js';

export const LANGS_ALL = [['ms', 'B. Melayu'], ['en', 'English'], ['zh', '中文'], ['ta', 'Tamil']];
export const langName = c => (LANGS_ALL.find(x => x[0] === c) || [c, c])[1];
export const ageGroups = () => { const g = setting('age_groups', null); return Array.isArray(g) && g.length ? g : [{ code: 'U8', min: 0, max: 8 }, { code: 'U12', min: 9, max: 12 }, { code: 'U17', min: 13, max: 17 }, { code: 'Dewasa', min: 18, max: 99 }]; };
export const ageOn = (birth, on) => { if (!birth) return null; const b = parseISO(birth), d = parseISO(on || todayISO()); let a = d.getFullYear() - b.getFullYear(); if (d.getMonth() < b.getMonth() || (d.getMonth() === b.getMonth() && d.getDate() < b.getDate())) a--; return a; };
export const ageCat = (st, on) => { const a = ageOn(st?.birth_date, on); if (a == null) return null; return ageGroups().find(g => a >= Number(g.min) && a <= Number(g.max))?.code || null; };
export const NO_CAT = 'Tiada umur';
export const courtLbl = x => (/^\s*\d+\s*$/.test(String(x)) ? 'Court ' + String(x).trim() : String(x).replace(/[&<>"']/g, ''));

export const isPersonal = c => byId('programmes', c?.programme_id)?.kind === 'personal';
export const sTime = (s, c) => [hm(s?.start_time || c?.start_time), hm(s?.end_time || c?.end_time)];
export const sCoach = (s, c) => s?.coach_id || c?.coach_id || null;
export const sCourt = (s, c) => s?.court || c?.court || null;
/** Lokasi sesi: lokasi sementara sesi (jika ada) atau lokasi kelas. */
export const sVenue = (s, c) => s?.venue_id || c?.venue_id || null;
export const groupsOf = sid => T('session_groups').filter(g => g.session_id === sid);
/** Kumpulan sesi: jika admin cipta kumpulan sendiri untuk sesi ini (cth. Kumpulan A/B/C), guna itu sahaja — kategori umur kelas mingguan (U8/U12/U17) disembunyikan. */
export const sessCats = (s, c) => { const base = c?.categories || []; const own = s?.id ? groupsOf(s.id).filter(g => !/^coach \d+$/i.test(g.category || '')).map(g => g.category) : []; return own.length && own.some(k => !base.includes(k)) ? own : base; };
const toMin = x => { const [h, m] = String(x || '0:0').split(':').map(Number); return h * 60 + (m || 0); };
export const sHours = (s, c) => { const [a, b] = sTime(s, c); return Math.max((toMin(b) - toMin(a)) / 60, 0); };

/** Bahasa diperlukan oleh lokasi tetapi coach tidak bertutur. */
export function langGap(coachId, venueId) {
  const v = byId('venues', venueId), st = byId('staff', coachId);
  const need = v?.required_langs || []; if (!need.length || !st) return [];
  const has = new Set(st.languages || []); return need.filter(l => !has.has(l));
}
export const langWarn = (coachId, venueId) => { const g = langGap(coachId, venueId); return g.length ? `<div class="hint warn">${ic('alert', 'sm')} ${esc(staffName(coachId))} tidak disenaraikan bertutur ${g.map(langName).join(', ')} — lokasi ini memerlukannya.</div>` : ''; };

/** Pelajar sesi: kumpulan = tempahan/rekod hari itu sahaja; personal = pelajar kelas + rekod. */
export function rosterOf(s, c) {
  // Sesi kumpulan: hanya pelajar yang ditempah / direkod pada tarikh itu (bukan semua pelajar tetap kelas).
  const marked = s ? T('attendance').filter(a => a.session_id === s.id) : [];
  const ids = new Set(marked.map(a => a.student_id));
  if (c && isPersonal(c)) enrolledIn(c.id).forEach(e => ids.add(e.student_id));
  return [...ids].map(id => byId('students', id)).filter(Boolean).sort((a, b) => a.full_name.localeCompare(b.full_name));
}
/** Kategori pelajar dalam sesi: rekod kehadiran (jika ditetapkan) atau dikira ikut umur. */
export function catFor(st, s, c) {
  const a = T('attendance').find(x => x.session_id === s?.id && x.student_id === st.id);
  if (a?.category) return a.category;
  const cat = ageCat(st, s?.session_date) || NO_CAT, list = sessCats(s, c);
  if (!list.length || list.includes(cat)) return cat;
  return list.find(x => x !== NO_CAT && ageGroups().findIndex(g => g.code === x) > ageGroups().findIndex(g => g.code === cat)) || list[list.length - 1];
}
export function byCategory(s, c) {
  const out = new Map(); sessCats(s, c).forEach(k => out.set(k, []));
  rosterOf(s, c).forEach(st => { const k = catFor(st, s, c); if (!out.has(k)) out.set(k, []); out.get(k).push(st); });
  return out;
}

/** Trial dalam sesi: dipautkan ke kelas, atau (trial lama) lokasi sama & masa trial dalam waktu sesi. */
export const trialsOf = (s, c) => { const [a, b] = sTime(s, c); return T('trials').filter(t => t.status !== 'cancelled' && t.trial_date === s?.session_date && (t.class_id ? t.class_id === c?.id : t.venue_id === c?.venue_id && !!t.trial_time && hm(t.trial_time) >= a && hm(t.trial_time) < b)); };
const trialName = t => t.child_name || byId('leads', t.lead_id)?.child_name || 'Pelajar trial';
const trialAge = t => t.child_age || byId('leads', t.lead_id)?.child_age;
function trialBox(s, c) {
  const list = trialsOf(s, c); if (!list.length) return '';
  const btn = (t, st, lbl, cls) => `<button type="button" class="btn sm ${t.status === st ? cls : 'ghost'}" data-action="sp-trial" data-id="${t.id}|${t.status === st ? 'scheduled' : st}">${lbl}</button>`;
  return `<div class="card card-pad" style="margin:0 0 10px;padding:10px 12px;border-left:3px solid var(--warn)"><b>${ic('flag', 'sm')} Pelajar trial <span class="muted">(${list.length})</span></b>
    <ul class="list">${list.map(t => `<li class="list-item" style="padding:8px 4px;flex-wrap:wrap">${avatar(trialName(t))}<div class="li-main"><div class="li-title">${esc(trialName(t))} <span class="badge b-warn">Trial</span>${trialAge(t) ? ` <span class="muted" style="font-size:11.5px">${trialAge(t)} thn</span>` : ''}</div>
      <div class="li-sub">${t.status === 'done' ? 'Hadir — trial selesai' : t.status === 'no_show' ? 'Tidak hadir' : t.status === 'requested' ? '<b style="color:var(--warn)">Belum disahkan admin</b>' : 'Belum direkod'}${t.notes ? ' · ' + esc(t.notes) : ''}</div></div>
      <div class="actions" style="gap:6px">${btn(t, 'done', 'Hadir', 'primary')}${btn(t, 'no_show', 'Tidak hadir', 'danger-o')}${!isCoach() && ACTIONS['trial-result'] ? `<button type="button" class="btn sm ghost" data-action="sp-trial-res" data-id="${t.id}" title="Program dicadangkan & catatan">Keputusan</button>` : ''}</div></li>`).join('')}</ul>
    <div class="muted" style="font-size:12px">Trial percuma — tidak masuk kehadiran pelajar & tidak tolak pakej. Selepas trial, admin susuli pendaftaran.</div></div>`;
}
/** Amaran sesi kumpulan: coach / court belum ditetapkan. */
export function sessionAlerts(s, c) {
  if (!c || isPersonal(c) || s?.status === 'cancelled') return [];
  const out = [], cats = sessCats(s, c);
  if (cats.length && s) {
    const gs = groupsOf(s.id);
    for (const [k, list] of byCategory(s, c)) {
      if (!list.length && !cats.includes(k)) continue;
      const g = gs.find(x => x.category === k);
      if (!(g?.coach_id || sCoach(s, c))) out.push(`${k}: tiada coach`);       // kumpulan ikut coach / court sesi jika tidak ditetapkan
      if (!(g?.court || sCourt(s, c))) out.push(`${k}: tiada court`);
    }
  } else {
    if (!sCoach(s, c)) out.push('tiada coach');
    if (!sCourt(s, c)) out.push('tiada court');
  }
  return out;
}

/** Senarai item kalendar (sesi sebenar + sesi maya daripada jadual mingguan yang belum dijana). */
export function calItems(from, to, f = {}) {
  const out = [], have = new Set();
  T('class_sessions').filter(s => s.session_date >= from && s.session_date <= to).forEach(s => {
    const c = byId('classes', s.class_id); if (!c) return; have.add(c.id + '|' + s.session_date); out.push({ s, c, date: s.session_date });
  });
  const today = todayISO();
  for (let d = from > today ? from : today; d <= to; d = addDays(d, 1)) {
    const wd = parseISO(d).getDay();
    T('classes').filter(c => c.active && c.weekday === wd && !have.has(c.id + '|' + d)).forEach(c => out.push({ s: null, c, date: d }));
  }
  return out.filter(({ s, c }) => {
    if (f.venue && c.venue_id !== f.venue) return false;
    if (f.prog && c.programme_id !== f.prog) return false;
    if (f.type === 'group' && isPersonal(c)) return false;
    if (f.type === 'personal' && !isPersonal(c)) return false;
    if (f.coach && !coachIds(s, c).includes(f.coach)) return false;
    if (f.mine && !coachIds(s, c).includes(f.mine)) return false;
    if (f.alert && !sessionAlerts(s, c).length) return false;
    return true;
  }).sort((a, b) => a.date.localeCompare(b.date) || sTime(a.s, a.c)[0].localeCompare(sTime(b.s, b.c)[0]));
}

/** Baris "Coach 1/2/…" = coach bersama (bukan kategori umur). */
export const isCoGroup = g => /^coach \d+$/i.test(g?.category || '');
/** Semua coach sesi: sesi sebenar → coach sesi + kumpulan; sesi belum dijana → coach kelas + coach tambahan kelas. */
export const coachIds = (s, c) => [...new Set((s ? [sCoach(s, c), ...groupsOf(s.id).map(g => g.coach_id)] : [c?.coach_id, ...(c?.extra_coach_ids || [])]).filter(Boolean))];
/** Selepas sesi baharu dicipta: coach tambahan kelas → baris "Coach n" (pelayan buat sendiri melalui SQL 54; demo buat di sini). */
export async function syncCoCoaches(sessionIds) {
  const ids = [].concat(sessionIds || []).filter(Boolean); if (!ids.length) return;
  if (S.mode === 'supabase') { try { await refresh(['session_groups']); } catch (_) {} return; }
  for (const id of ids) {
    const ss = byId('class_sessions', id), c = ss && byId('classes', ss.class_id); if (!ss || !c || ss.status !== 'scheduled') continue;
    const gs = groupsOf(id); if (gs.some(g => !isCoGroup(g))) continue;
    for (const g of gs) await remove('session_groups', g.id);
    const main = ss.coach_id || c.coach_id, extra = (c.extra_coach_ids || []).filter(x => x && x !== main), all = [...new Set([main, ...extra].filter(Boolean))];
    if (extra.length) for (const [n, x] of all.entries()) await insert('session_groups', { session_id: id, category: `Coach ${n + 1}`, coach_id: x, court: ss.court || c.court });
  }
}
export async function ensureSession(classId, date) {
  const ex = T('class_sessions').find(s => s.class_id === classId && s.session_date === date);
  if (ex) return ex;
  let ns;
  try { ns = await insert('class_sessions', { class_id: classId, session_date: date, status: 'scheduled' }); }
  catch (e) {   // sesi sudah wujud di pelayan tetapi belum dimuat (di luar tetingkap 90 hari) → ambil yang sedia ada
    if (S.mode !== 'supabase') throw e;
    const { data } = await S.client.from('class_sessions').select('*').eq('class_id', classId).eq('session_date', date).limit(1);
    if (!data?.[0]) throw e; S.t.class_sessions.push(data[0]);
    const { data: at } = await S.client.from('attendance').select('*').eq('session_id', data[0].id);
    const have = new Set(S.t.attendance.map(r => r.id)); S.t.attendance.push(...(at || []).filter(r => !have.has(r.id)));
    return data[0];
  }
  if ((byId('classes', classId)?.extra_coach_ids || []).length) await syncCoCoaches(ns?.id);
  return ns;
}

/* ---------------------------------------------------------------- PANEL SESI */
const ATT_OPTS = ['present', 'late', 'absent', 'excused', 'late_cancel', 'trial'];   // trial = percuma, tidak tolak pakej
const isCoach = () => S.profile?.role === 'coach';
const markedBy = () => (S.mode === 'demo' ? null : S.profile.id);
const coachOpts = () => [['', '— Pilih coach —'], ...T('staff').filter(x => x.active !== false).map(x => [x.id, x.full_name + ((x.languages || []).length ? ' (' + x.languages.join('/') + ')' : '')])];
const pkgLine = (stId, a) => {
  if (isCoach()) return '';
  const sp = a?.student_package_id ? byId('student_packages', a.student_package_id) : livePackages(stId)[0];
  if (!sp) return `<div class="li-sub" style="color:var(--warn)">tiada pakej aktif — dibil bulanan / walk-in</div>`;
  const u = sp.unit === 'jam' ? 'jam' : 'sesi', rem = pkgRemaining(sp);
  return `<div class="li-sub" style="color:${rem <= 1 ? 'var(--bad)' : ''}">${esc(sp.name)} · baki ${rem}/${Number(sp.sessions_total)} ${u}</div>`;
};

export function openSession(sid) {
  const s = byId('class_sessions', sid), c = s && byId('classes', s.class_id);
  if (!c) return toast('Sesi tidak dijumpai', true);
  const [t1, t2] = sTime(s, c), personal = isPersonal(c), cats = byCategory(s, c), gs = groupsOf(s.id), alerts = sessionAlerts(s, c);
  const multi = !personal && ((c.categories || []).length > 0 || gs.some(g => !isCoGroup(g)));
  const sc = sCoach(s, c), sct = sCourt(s, c);
  // Beberapa coach dalam sesi kumpulan (tanpa kategori umur) → satu tab setiap coach, pelajar diagih melalui attendance.category = "Coach n".
  const coG = !personal && !multi ? gs.filter(g => isCoGroup(g) && g.coach_id).sort((a, b) => a.category.localeCompare(b.category, undefined, { numeric: true })) : [];
  const coMode = coG.length > 1, roster = rosterOf(s, c);
  const coOf = st => { const k = T('attendance').find(x => x.session_id === s.id && x.student_id === st.id)?.category; return coG.some(g => g.category === k) ? k : ''; };
  const tabs = multi ? [...cats].map(([k, list]) => { const g = gs.find(x => x.category === k); return { key: k, label: k, coach: g?.coach_id || sc, court: g?.court || sct, list, g }; })
    : coMode ? [...coG.map(g => ({ key: g.category, label: staffName(g.coach_id), coach: g.coach_id, court: g.court || sct, list: roster.filter(st => coOf(st) === g.category), g })),
      ...(roster.some(st => !coOf(st)) ? [{ key: '', label: 'Belum diagih', list: roster.filter(st => !coOf(st)), none: true }] : [])] : [];
  const me = isCoach() ? myStaffId() : null, tabKey = openSession.tab?.sid === s.id && tabs.some(t => t.key === openSession.tab.key) ? openSession.tab.key : (tabs.find(t => me && t.coach === me) || tabs[0])?.key;
  const stRow = st => {
    const a = T('attendance').find(x => x.session_id === s.id && x.student_id === st.id);
    const canMark = !isCoach() || coachMayMark(s, c, st);
    return `<li class="list-item" style="padding:8px 4px;flex-wrap:wrap">${photoAvatar(st.full_name, st.photo_path, { priv: true })}<div class="li-main"><div class="li-title">${esc(st.full_name)} ${a?.status === 'booked' ? '<span class="badge b-info">ditempah</span>' : ''}${st.birth_date ? ` <span class="muted" style="font-size:11.5px">${ageOn(st.birth_date, s.session_date)} thn</span>` : ''}</div>${st.medical_notes ? `<div class="li-sub" style="color:var(--bad)">⚕ ${esc(st.medical_notes)}</div>` : ''}${pkgLine(st.id, a)}</div>
      ${personal && !isCoach() ? `<input class="date-input" style="width:70px" type="number" step="0.25" min="0" title="Jam" placeholder="${sHours(s, c)}" value="${a?.hours ?? ''}" data-on-change="sp-hours" data-key="${s.id}|${st.id}">` : ''}
      ${multi && !isCoach() && s.status !== 'cancelled' ? `<select class="att-select" title="Pindah ke kumpulan lain" data-on-change="sp-cat" data-key="${s.id}|${st.id}">${[...new Set([...sessCats(s, c), ...(sessCats(s, c) === (c.categories || []) ? ageGroups().map(g => g.code) : [])])].map(k => { const g = gs.find(x => x.category === k); return `<option value="${esc(k)}" ${catFor(st, s, c) === k ? 'selected' : ''}>${esc(k)}${g?.coach_id && g.coach_id !== sc ? ' · ' + esc(staffName(g.coach_id).split(' ')[0]) : ''}</option>`; }).join('')}</select>` : ''}
      ${coMode && !isCoach() && s.status !== 'cancelled' ? `<select class="att-select" title="Pindah ke coach lain" data-on-change="sp-cat" data-key="${s.id}|${st.id}"><option value="">— Pilih coach —</option>${coG.map(g => `<option value="${esc(g.category)}" ${coOf(st) === g.category ? 'selected' : ''}>${esc(staffName(g.coach_id))}</option>`).join('')}</select>` : ''}
      <select class="att-select ${a ? 'a-' + a.status : ''}" ${s.status === 'cancelled' || !canMark ? 'disabled' : ''} data-on-change="sp-att" data-key="${s.id}|${st.id}"><option value="">${a?.status === 'booked' ? 'ditempah — belum direkod' : '— belum direkod —'}</option>${ATT_OPTS.map(o => `<option value="${o}" ${a?.status === o ? 'selected' : ''}>${LABEL[o]}</option>`).join('')}</select>${isCoach() && canMark && canReport(s, c, a) ? `<button type="button" class="btn sm" data-action="c-session-report" data-id="${s.id}|${st.id}">Laporan selepas sesi</button>` : ''}${isCoach() ? '' : `<button type="button" class="sp-x" data-action="sp-rm" data-id="${s.id}|${st.id}" title="Keluarkan ${esc(st.full_name)} dari sesi">✕</button>`}</li>`;
  };
  // Satu kumpulan sahaja → ikut coach & court sesi (tiada isian berulang). Beberapa kumpulan → boleh asingkan, kosong = ikut sesi.
  const oneGroup = cats.size <= 1;
  const assign = (k, g) => oneGroup && !coMode ? '' : isCoach() ? `<span class="muted" style="font-size:12.5px">${esc(staffName(g?.coach_id || sc))} · ${esc(g?.court || sct || '—')}</span>` : `
    <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">
      <label class="field"><select data-on-change="sp-gcoach" data-key="${s.id}|${esc(k)}">${coMode ? '' : `<option value="">Ikut sesi${sc ? ' (' + esc(staffName(sc)) + ')' : ''}</option>`}${coachOpts().filter(([v]) => v).map(([v, l]) => `<option value="${v}" ${g?.coach_id === v && (coMode || g.coach_id !== sc) ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
      <input class="date-input" style="width:120px" placeholder="${sct ? 'Ikut sesi (' + esc(sct) + ')' : 'Court no.'}" value="${esc(g?.court && g.court !== sct ? g.court : '')}" data-on-change="sp-gcourt" data-key="${s.id}|${esc(k)}">
    </div>${g?.coach_id && g.coach_id !== sc ? langWarn(g.coach_id, c.venue_id) : ''}`;
  const body = `
    <div class="sp-when"><span class="muted">${DAYS[parseISO(s.session_date).getDay()]}, ${fmtDate(s.session_date)} · ${t1}–${t2} · ${esc(venueName(sVenue(s, c)))}${s.venue_id && s.venue_id !== c.venue_id ? ' <span class="badge b-warn">Lokasi sementara</span>' : ''}${s.status === 'cancelled' ? ' · <b style="color:var(--bad)">Dibatalkan</b>' : ''}</span>
      ${isCoach() ? '' : `<span class="sp-when-a">${s.status !== 'cancelled' ? `<button type="button" class="btn sm" data-action="sp-move" data-id="${s.id}">${ic('calendar', 'sm')} Ubah tarikh / masa / lokasi</button>` : ''}${personal ? '' : `<button type="button" class="btn sm ghost" data-action="sp-class-edit" data-id="${c.id}" title="Ubah hari, masa, lokasi, program & coach untuk setiap minggu">${ic('edit', 'sm')} Edit kelas mingguan</button>`}</span>`}</div>
    ${s.status !== 'cancelled' ? trialBox(s, c) : ''}
    ${alerts.length ? `<div class="hint bad" style="margin-bottom:10px">${ic('alert', 'sm')} Belum lengkap: ${alerts.map(esc).join(' · ')}</div>` : ''}
    ${isCoach() ? '' : `<div class="form-grid" style="margin-bottom:8px">
      <label class="f">Coach sesi<select data-on-change="sp-coach" data-key="${s.id}">${coachOpts().map(([v, l]) => `<option value="${v}" ${sCoach(s, c) === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
      <label class="f">Court no.<input value="${esc(sCourt(s, c) || '')}" placeholder="cth. 3" enterkeyhint="done" onkeydown="if(event.key==='Enter')this.blur()" data-on-change="sp-court" data-key="${s.id}"></label>
    </div>${!multi ? (() => { const extra = gs.filter(isCoGroup).map(g => g.coach_id).filter(x => x && x !== sCoach(s, c));
      return `<div class="f" style="margin-bottom:8px">Coach tambahan <span class="muted" style="font-weight:500">(${personal ? 'cth. 2 coach untuk 3:1' : 'untuk sesi ini sahaja — untuk setiap minggu, guna Edit kelas mingguan'} · setiap coach dikira dalam gaji)</span><div class="pw-chips">${T('staff').filter(x => x.active !== false && x.id !== sCoach(s, c)).map(x => `<button type="button" class="pw-chip sm ${extra.includes(x.id) ? 'on' : ''}" data-action="sp-xcoach" data-id="${s.id}|${x.id}">${esc(x.full_name)}</button>`).join('')}</div></div>`; })() : ''}${langWarn(sCoach(s, c), c.venue_id)}`}
    ${tabs.length ? `<div class="chips" style="margin:12px 0 0;gap:6px;flex-wrap:wrap">${tabs.map(t => `<button type="button" class="chip ${t.key === tabKey ? 'on' : ''}" data-action="sp-tab" data-id="${s.id}|${esc(t.key)}">${esc(t.label)} <span class="muted">(${t.list.length})</span>${t.court && !t.none ? ` · ${esc(courtLbl(t.court))}` : ''}${me && t.coach === me ? ' ★' : ''}</button>`).join('')}</div>
      ${tabs.filter(t => t.key === tabKey).map(t => `<div class="card card-pad" style="margin:8px 0 10px;padding:10px 12px">
        ${t.none ? `<div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;align-items:center"><span class="muted" style="font-size:13px">Pilih coach bagi setiap pelajar di bawah.</span>${isCoach() ? '' : `<button type="button" class="btn sm" data-action="sp-co-auto" data-id="${s.id}">Agih sama rata ikut umur</button>`}</div>`
          : `<div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;align-items:center"><b>${multi ? esc(t.key) + ' · ' : ''}${esc(staffName(t.coach) || '— tiada coach —')}${t.court ? ' · ' + esc(courtLbl(t.court)) : ''}</b>${assign(t.key, t.g)}</div>`}
        <ul class="list">${t.list.map(stRow).join('') || '<li class="empty" style="padding:8px">Belum ada pelajar dalam kumpulan ini</li>'}</ul>
        ${s.status !== 'cancelled' && t.list.some(st => !isCoach() || coachMayMark(s, c, st)) ? `<div class="actions" style="margin-top:6px"><button type="button" class="btn sm" data-action="sp-all" data-id="${s.id}|${esc(t.key)}">Semua hadir (kumpulan ini)</button></div>` : ''}</div>`).join('')}`
      : `<ul class="list">${roster.map(stRow).join('') || '<li class="empty">Belum ada pelajar.</li>'}</ul>`}
    ${s.status === 'cancelled' ? '' : `<div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap"><label class="field grow"><select id="spAdd"><option value="">+ Tambah pelajar${tabs.length && tabKey ? ' ke ' + esc(tabs.find(t => t.key === tabKey)?.label || '') : ''} (walk-in / tempahan)…</option>${T('students').filter(x => x.status === 'active' && !x.merged_into && !roster.some(r => r.id === x.id)).sort((a, b) => a.full_name.localeCompare(b.full_name)).map(x => `<option value="${x.id}">${esc(x.full_name)}</option>`).join('')}</select></label><button type="button" class="btn" data-action="sp-add" data-id="${s.id}|${tabs.length ? esc(tabKey || '') : ''}">Tambah</button></div>`}
    ${planBox(s, c)}
    <label class="f" style="margin-top:12px">Pelan / nota sesi<textarea data-on-change="sp-plan" data-key="${s.id}" placeholder="Fokus latihan hari ini…">${esc(s.lesson_plan || '')}</textarea></label>
    <div class="actions" style="margin-top:14px;flex-wrap:wrap">
      ${s.status !== 'cancelled' && (!isCoach() || (!tabs.length && roster.some(st => coachMayMark(s, c, st)))) ? `<button type="button" class="btn sm" data-action="sp-all" data-id="${s.id}">Semua hadir</button>` : ''}
      ${s.status === 'scheduled' ? `<button type="button" class="btn sm" data-action="sp-held" data-id="${s.id}">Tandakan selesai</button>` : ''}
      ${isCoach() ? '' : s.status !== 'cancelled' ? `<button type="button" class="btn sm" data-action="sess-cancel" data-id="${s.id}">Batal sesi</button>` : `<button type="button" class="btn sm" data-action="sess-reopen" data-id="${s.id}">Buka semula</button>`}
      ${isCoach() || !personal ? '' : `<button type="button" class="btn sm danger-o" data-action="sp-del" data-id="${s.id}">${ic('trash', 'sm')} Padam sesi</button>`}
    </div>`;
  openModal({ title: `${esc(c.title || progName(c.programme_id))}${s.status === 'cancelled' ? ' · ' + badge('cancelled') : ''}`, body, wide: true, cancel: 'Tutup' });
  openSession.cur = s.id;
}
const reopen = () => { app.render(); if (openSession.cur && document.querySelector('#modal.open')) openSession(openSession.cur); };
/* ---- Pelan latihan dipautkan ke sesi ---- */
const planOf = sid => T('lesson_plans').find(p => p.session_id === sid);
function planBox(s, c) {
  const p = planOf(s.id), me = S.profile?.role === 'coach' ? (T('staff').find(x => x.profile_id === S.profile.id)?.id || null) : null;
  if (p) return `<div class="card card-pad" style="margin-top:12px;padding:10px 12px"><div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;align-items:center"><div><b>${ic('list', 'sm')} Pelan latihan: ${esc(p.title)}</b><div class="muted" style="font-size:12px">${(p.blocks || []).length} aktiviti${p.coach_id ? ' · ' + esc(staffName(p.coach_id)) : ''}</div></div>
    <div class="actions"><button type="button" class="btn sm" data-action="sp-plan-view" data-id="${p.id}">Lihat</button><button type="button" class="btn sm" data-action="sp-plan-edit" data-id="${p.id}">Edit</button><button type="button" class="btn sm danger-o" data-action="sp-plan-unlink" data-id="${p.id}">Tanggal</button></div></div></div>`;
  const opts = T('lesson_plans').filter(x => !x.session_id && (x.is_template || !me || x.coach_id === me)).sort((a, b) => Number(b.is_template) - Number(a.is_template) || (b.plan_date || '').localeCompare(a.plan_date || ''));
  return `<div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap;align-items:center"><label class="field grow"><select id="spPlan"><option value="">— Pautkan pelan latihan —</option>${opts.map(x => `<option value="${x.id}">${x.is_template ? '[Templat] ' : ''}${esc(x.title)}${x.plan_date ? ' · ' + esc(x.plan_date) : ''}</option>`).join('')}</select></label>
    <button type="button" class="btn sm" data-action="sp-plan-link" data-id="${s.id}">Pautkan</button><button type="button" class="btn sm" data-action="sp-plan-new" data-id="${s.id}">${ic('plus', 'sm')} Pelan baharu</button></div>`;
}
const myStaffId = () => S.profile?.role === 'coach' ? (T('staff').find(x => x.profile_id === S.profile.id)?.id || null) : null;
async function linkPlan(sid, planId) {
  const p = byId('lesson_plans', planId), s = byId('class_sessions', sid), c = byId('classes', s.class_id), [t1, t2] = sTime(s, c);
  const at = { session_id: sid, class_id: c.id, plan_date: s.session_date, start_time: t1 || null, end_time: t2 || null, programme_id: p.programme_id || c.programme_id, venue_id: p.venue_id || c.venue_id };
  if (p.is_template) { const { id, created_at, ...rest } = p; await insert('lesson_plans', { ...rest, ...at, is_template: false, coach_id: myStaffId() || sCoach(s, c) || p.coach_id }); }
  else await update('lesson_plans', p.id, at);
}
/* ---- Pindah sesi ke tarikh / masa lain ---- */
/** Sesi personal tukar lokasi: jika kelas ini hanya ada satu sesi, tukar lokasi kelas; jika tidak, salin kelas ke lokasi baharu dan pindahkan sesi ini sahaja. */
async function moveVenue(sid, venueId) {
  const s = byId('class_sessions', sid), c = byId('classes', s.class_id);
  if (T('class_sessions').filter(x => x.class_id === c.id && x.status !== 'cancelled').length <= 1) return update('classes', c.id, { venue_id: venueId });
  const { id, created_at, ...rest } = c;
  const nc = await insert('classes', { ...rest, venue_id: venueId, active: false });
  for (const e of T('class_enrolments').filter(x => x.class_id === c.id)) { const { id: _i, created_at: _c, ...er } = e; await insert('class_enrolments', { ...er, class_id: nc.id }); }
  await update('class_sessions', sid, { class_id: nc.id });
}
export async function moveSession(sid, { date, start, end, court, notify, venue }) {
  const s = byId('class_sessions', sid), c = byId('classes', s.class_id);
  if (!date || !start || !end) throw new Error('Isi tarikh, masa mula dan tamat.');
  if (end <= start) throw new Error('Masa tamat mesti selepas masa mula.');
  const [o1, o2] = sTime(s, c), oV = sVenue(s, c), nV = venue || oV, oldLbl = `${DAYS[parseISO(s.session_date).getDay()]} ${fmtDate(s.session_date)} ${o1}–${o2}${nV !== oV ? ' @ ' + venueName(oV) : ''}`;
  const newLbl = `${DAYS[parseISO(date).getDay()]} ${fmtDate(date)} ${start}–${end}${nV !== oV ? ' @ ' + venueName(nV) : ''}`;
  const times = { start_time: start === hm(c.start_time) ? null : start, end_time: end === hm(c.end_time) ? null : end };
  if (venue !== undefined && !isPersonal(c)) times.venue_id = venue && venue !== c.venue_id ? venue : null;
  if (court !== undefined) times.court = court || null;
  const roster = rosterOf(s, c).map(x => x.id);
  let target = s;
  if (date === s.session_date) await update('class_sessions', s.id, times);
  else {
    const clash = T('class_sessions').find(x => x.class_id === c.id && x.session_date === date && x.id !== s.id);
    // Kelas mingguan: sesi asal dibatalkan (supaya tidak muncul semula dari jadual), sesi baharu dibuat pada tarikh baharu.
    const weekly = c.active && c.weekday === parseISO(s.session_date).getDay() && !isPersonal(c);
    if (!weekly && !clash) { await update('class_sessions', s.id, { session_date: date, ...times }); for (const a of T('attendance').filter(x => x.session_id === s.id)) await update('attendance', a.id, { session_date: date }); }
    else {
      target = clash || await insert('class_sessions', { class_id: c.id, session_date: date, status: 'scheduled', coach_id: s.coach_id || null, court: s.court || null, venue_id: s.venue_id || null, lesson_plan: s.lesson_plan || null });
      await update('class_sessions', target.id, { ...times, status: 'scheduled' });
      // pelajar tetap kelas mingguan juga perlu direkod pada sesi baharu
      for (const a of T('attendance').filter(x => x.session_id === s.id)) {
        if (T('attendance').some(x => x.session_id === target.id && x.student_id === a.student_id)) await remove('attendance', a.id);
        else await update('attendance', a.id, { session_id: target.id, session_date: date });
      }
      for (const g of groupsOf(s.id)) await update('session_groups', g.id, { session_id: target.id });
      const pl = planOf(s.id); if (pl) await update('lesson_plans', pl.id, { session_id: target.id, plan_date: date });
      await update('class_sessions', s.id, { status: 'cancelled', cancel_reason: 'Dipindah ke ' + newLbl });
    }
  }
  // coach turut dimaklumkan (sesi dipindah)
  if (notify && S.mode === 'supabase') { const cs = [...new Set([sCoach(target, c), ...groupsOf(target.id).map(g => g.coach_id)].filter(Boolean))];
    if (cs.length) { try { await rpc('admin_notify_staff', { p_staff: cs, p_title: 'Sesi dipindahkan', p_body: `${progName(c.programme_id)} · ${venueName(c.venue_id)}: ${oldLbl} → ${newLbl}`, p_link: 'hari' }); } catch (e) { console.warn(e); } } }
  if (notify && roster.length && S.mode === 'supabase') {
    try { await rpc('admin_notify_parents', { p_students: roster, p_title: 'Sesi dipindahkan', p_body: `${progName(c.programme_id)} · ${venueName(c.venue_id)}: ${oldLbl} → ${newLbl}`, p_link: 'jadual' }); } catch (e) { console.warn(e); toast('Sesi dipindah, tetapi notifikasi gagal: ' + e.message, true); }
  }
  return { target, roster, oldLbl, newLbl };
}
const keyOf = el => el.dataset.key.split('|');

async function setGroup(sid, cat, patch) {
  const g = T('session_groups').find(x => x.session_id === sid && x.category === cat);
  if (g) await update('session_groups', g.id, patch); else await insert('session_groups', { session_id: sid, category: cat, ...patch });
}
export function coachMayMark(s, c, st) {
  if (!s || !c || !st) return false;
  const groups = groupsOf(s.id);
  const multi = !isPersonal(c) && ((c.categories || []).length > 0 || groups.some(g => !isCoGroup(g)));
  const co = !isPersonal(c) && !multi ? groups.filter(g => isCoGroup(g) && g.coach_id) : [];
  const grouped = co.length > 1;
  const category = multi ? catFor(st, s, c) : T('attendance').find(a => a.session_id === s.id && a.student_id === st.id)?.category;
  return coachCanRecord({ coachId: myStaffId(), leadId: sCoach(s, c), groups: grouped ? co : groups, grouped, multi, category });
}
const isMutableSession = sid => { const s = byId('class_sessions', sid); return s && s.status !== 'cancelled'; };
async function setAtt(sid, stid, patch) {
  if (!isMutableSession(sid)) throw new Error('Sesi dibatalkan atau tidak lagi tersedia.');
  const rec = T('attendance').find(a => a.session_id === sid && a.student_id === stid);
  if (rec) return update('attendance', rec.id, patch);
  return insert('attendance', { session_id: sid, student_id: stid, status: 'booked', ...patch });
}

Object.assign(INPUTS, {
  'sp-att': async (v, el) => {
    const [sid, stid] = keyOf(el), rec = T('attendance').find(a => a.session_id === sid && a.student_id === stid);
    if (!isMutableSession(sid)) return reopen();
    const ses = byId('class_sessions', sid), cls = byId('classes', ses.class_id), st = byId('students', stid);
    if (isCoach() && (!cls || !rosterOf(ses, cls).some(x => x.id === stid) || !coachMayMark(ses, cls, st))) return reopen();
    if (v && !ATT_OPTS.includes(v)) throw new Error('Status kehadiran tidak sah.');
    if (!v) { if (rec && rec.status !== 'booked') await update('attendance', rec.id, { status: 'booked', marked_by: markedBy() }); }
    else await setAtt(sid, stid, { status: v, marked_by: markedBy() });
    reopen();
  },
  'sp-hours': async (v, el) => { const [sid, stid] = keyOf(el); await setAtt(sid, stid, { hours: v === '' ? null : Number(v) }); reopen(); },
  'sp-cat': async (v, el) => { if (isCoach()) return; const [sid, stid] = keyOf(el); await setAtt(sid, stid, { category: v }); reopen(); },
  // Tukar coach / court sesi → kumpulan yang ikut nilai lama (atau kosong) turut dikemas kini, supaya tiada isian berulang.
  'sp-coach': async (v, el) => { const sid = keyOf(el)[0], s = byId('class_sessions', sid), old = sCoach(s, byId('classes', s.class_id));
    await update('class_sessions', sid, { coach_id: val(v) });
    const one = !isPersonal(byId('classes', s.class_id)) && (byId('classes', s.class_id)?.categories || []).length <= 1;
    for (const g of groupsOf(sid)) if ((one && !isCoGroup(g)) || !g.coach_id || g.coach_id === old) await update('session_groups', g.id, { coach_id: val(v) });
    reopen(); },
  'sp-court': async (v, el) => { const sid = keyOf(el)[0], s = byId('class_sessions', sid), old = sCourt(s, byId('classes', s.class_id));
    await update('class_sessions', sid, { court: val(v.trim()) });
    const one = !isPersonal(byId('classes', s.class_id)) && (byId('classes', s.class_id)?.categories || []).length <= 1;
    for (const g of groupsOf(sid)) if ((one && !isCoGroup(g)) || !g.court || g.court === old) await update('session_groups', g.id, { court: val(v.trim()) });
    toast(v.trim() ? `Court ${v.trim()} disimpan` : 'Court dikosongkan'); if (groupsOf(sid).length) reopen(); else app.render(); },
  'sp-gcoach': async (v, el) => { const [sid, k] = keyOf(el), s = byId('class_sessions', sid); await setGroup(sid, k, { coach_id: val(v) || sCoach(s, byId('classes', s.class_id)) || null }); reopen(); },
  'sp-gcourt': async (v, el) => { const [sid, k] = keyOf(el), s = byId('class_sessions', sid); await setGroup(sid, k, { court: val(v.trim()) || sCourt(s, byId('classes', s.class_id)) || null }); toast('Court kumpulan disimpan'); reopen(); },
  'sp-plan': async (v, el) => { await update('class_sessions', keyOf(el)[0], { lesson_plan: val(v) }); toast('Nota disimpan'); },
});
Object.assign(ACTIONS, {
  'sess-open': id => openSession(id),
  'sess-open-v': async key => { const [cid, d] = key.split('|'); const s = await ensureSession(cid, d); openSession(s.id); app.render(); },
  'sp-add': async key => { const [sid, grp] = key.split('|'), v = document.getElementById('spAdd')?.value; if (!v) return toast('Pilih pelajar dahulu', true); const ses = byId('class_sessions', sid), cls = ses && byId('classes', ses.class_id);
    if (isCoach()) {
      const gs = groupsOf(sid), group = gs.find(g => g.category === grp);
      if (!cls || !myStaffId() || (group ? (group.coach_id || sCoach(ses, cls)) !== myStaffId() : gs.some(g => g.coach_id && g.coach_id !== myStaffId()) || sCoach(ses, cls) !== myStaffId())) throw new Error('Hanya coach yang ditugaskan boleh menambah pelajar ke kumpulan ini.');
    }
    await setAtt(sid, v, grp ? { category: grp } : {}); toast('Pelajar ditambah ke sesi'); reopen(); },
  'sp-tab': key => { const i = key.indexOf('|'); openSession.tab = { sid: key.slice(0, i), key: key.slice(i + 1) }; reopen(); },
  /** Agih pelajar yang belum ada coach: susun ikut umur, bahagi sama rata (pelajar sudah diagih tidak diubah). */
  'sp-co-auto': async sid => {
    const s = byId('class_sessions', sid), c = byId('classes', s.class_id), gs = groupsOf(sid).filter(g => isCoGroup(g) && g.coach_id).sort((a, b) => a.category.localeCompare(b.category, undefined, { numeric: true }));
    if (gs.length < 2) return toast('Pilih sekurang-kurangnya 2 coach dahulu', true);
    const catOf = st => T('attendance').find(x => x.session_id === sid && x.student_id === st.id)?.category, keys = gs.map(g => g.category);
    const all = rosterOf(s, c), cnt = Object.fromEntries(keys.map(k => [k, all.filter(st => catOf(st) === k).length]));
    const todo = all.filter(st => !keys.includes(catOf(st))).sort((a, b) => (b.birth_date || '0').localeCompare(a.birth_date || '0'));
    const per = Math.ceil((all.length) / keys.length);
    for (const st of todo) { const k = keys.find(x => cnt[x] < per) || keys.reduce((a, b) => cnt[a] <= cnt[b] ? a : b); await setAtt(sid, st.id, { category: k }); cnt[k]++; }
    toast(`${todo.length} pelajar diagih`); reopen();
  },
  'sp-all': async key => {
    const [sid, grp] = key.split('|'), s = byId('class_sessions', sid);
    if (!isMutableSession(sid)) return;
    const c = byId('classes', s.class_id);
    if (!c || (isCoach() && grp === undefined && ((c.categories || []).length || groupsOf(sid).length))) return;
    const inGrp = st => { if (grp === undefined) return true; const multi = (c.categories || []).length > 0 || groupsOf(sid).some(g => !isCoGroup(g)); if (multi) return catFor(st, s, c) === grp; const k = T('attendance').find(x => x.session_id === sid && x.student_id === st.id)?.category || ''; return grp ? k === grp : !groupsOf(sid).some(g => isCoGroup(g) && g.category === k); };
    for (const st of rosterOf(s, c).filter(st => inGrp(st) && (!isCoach() || coachMayMark(s, c, st)))) { const a = T('attendance').find(x => x.session_id === sid && x.student_id === st.id); if (!a || a.status === 'booked') await setAtt(sid, st.id, { status: 'present', marked_by: markedBy() }); }
    toast('Semua ditandakan hadir'); reopen();
  },
  'sp-class-edit': id => { ACTIONS['class-edit'](id); },
  /** Sesi personal: coach tambahan disimpan sebagai session_groups (satu rekod setiap coach, termasuk coach utama) supaya gaji & portal coach mengira semua. */
  'sp-xcoach': async key => {
    const [sid, cid] = key.split('|'), s = byId('class_sessions', sid), c = byId('classes', s.class_id), main = sCoach(s, c), gs = groupsOf(sid).filter(isCoGroup);
    const cur = [...new Set([main, ...gs.map(g => g.coach_id)].filter(Boolean))], next = cur.includes(cid) ? cur.filter(x => x !== cid) : [...cur, cid];
    // Kekalkan baris sedia ada (court & pelajar yang sudah diagih tidak hilang); hanya tambah / buang coach yang ditekan.
    if (cur.includes(cid)) { for (const g of gs.filter(g => g.coach_id === cid)) await remove('session_groups', g.id); }
    else {
      const num = g => Number(String(g.category).replace(/\D/g, '')) || 0; let n = gs.reduce((m, g) => Math.max(m, num(g)), 0);
      if (main && !gs.some(g => g.coach_id === main)) await insert('session_groups', { session_id: sid, category: `Coach ${++n}`, coach_id: main, court: sCourt(s, c) });
      await insert('session_groups', { session_id: sid, category: `Coach ${++n}`, coach_id: cid, court: sCourt(s, c) });
    }
    const left = groupsOf(sid).filter(isCoGroup); if (left.length === 1) await remove('session_groups', left[0].id);
    toast(next.length > 1 ? `${next.length} coach untuk sesi ini` : 'Coach tambahan dibuang'); reopen();
  },
  'sp-move': sid => {
    const s = byId('class_sessions', sid), c = byId('classes', s.class_id), [t1, t2] = sTime(s, c);
    openModal({ title: 'Ubah Tarikh / Masa Sesi', submit: 'Simpan', body: `<p class="muted" style="font-size:13px;margin-bottom:10px">${esc(progName(c.programme_id))} · ${esc(venueName(c.venue_id))} — asal ${DAYS[parseISO(s.session_date).getDay()]} ${fmtDate(s.session_date)} ${t1}–${t2}</p><div class="form-grid">
      ${F('Tarikh', 'date', { type: 'date', value: s.session_date, req: true })}${F('Court no.', 'court', { value: sCourt(s, c) || '' })}
      ${F('Mula', 'start', { type: 'time', value: t1, req: true })}${F('Tamat', 'end', { type: 'time', value: t2, req: true })}
      ${isPersonal(c) ? `<label class="f full">Lokasi<select name="venue_id">${T('venues').filter(v => v.active || v.id === c.venue_id).map(v => `<option value="${v.id}" ${v.id === c.venue_id ? 'selected' : ''}>${esc(v.name)}</option>`).join('')}</select></label>`
        : `<label class="f full">Lokasi sesi ini <span class="muted" style="font-weight:500">(sementara — kelas mingguan kekal di ${esc(venueName(c.venue_id))})</span><select name="tmp_venue">${T('venues').filter(v => v.active || v.id === sVenue(s, c)).map(v => `<option value="${v.id}" ${v.id === sVenue(s, c) ? 'selected' : ''}>${esc(v.name)}${v.id === c.venue_id ? ' (biasa)' : ''}</option>`).join('')}</select></label>`}
      <label class="f full" style="flex-direction:row;gap:8px;align-items:center"><input type="checkbox" name="notify" value="1" checked style="width:auto;height:auto"> Beritahu ibu bapa (notifikasi dalam portal)</label></div>
      <p class="muted" style="font-size:12.5px;margin-top:8px">Untuk betulkan masa sahaja, kekalkan tarikh. Untuk pindah ke hari lain (cth. Selasa 2–3 petang), tukar tarikh — kehadiran & pelan latihan ikut dipindahkan. Untuk ubah masa setiap minggu, edit kelas di Jadual Latihan.</p>`,
      onSubmit: async d => { if (d.venue_id && d.venue_id !== c.venue_id) await moveVenue(sid, d.venue_id); const r = await moveSession(sid, { date: d.date, start: d.start, end: d.end, court: d.court, notify: d.notify === '1', venue: d.tmp_venue }); toast('Sesi dikemas kini: ' + r.newLbl); openSession.cur = r.target.id; setTimeout(reopen, 0); } });
  },
  'sp-plan-view': id => { const p = byId('lesson_plans', id); openModal({ title: esc(p.title), body: planView(p), cancel: 'Tutup', wide: true }); },
  'sp-plan-edit': id => openPlanEditor(byId('lesson_plans', id), { coachId: myStaffId(), onSaved: () => setTimeout(reopen, 0) }),
  'sp-plan-unlink': async id => { await update('lesson_plans', id, { session_id: null }); toast('Pelan ditanggalkan dari sesi'); reopen(); },
  'sp-plan-link': async sid => { const v = document.getElementById('spPlan')?.value; if (!v) return toast('Pilih pelan dahulu', true); await linkPlan(sid, v); toast('Pelan dipautkan ke sesi'); reopen(); },
  'sp-plan-new': sid => { const s = byId('class_sessions', sid), c = byId('classes', s.class_id), [t1, t2] = sTime(s, c);
    openPlanEditor({ title: `${progName(c.programme_id)} — ${fmtDate(s.session_date)}`, programme_id: c.programme_id, venue_id: c.venue_id, plan_date: s.session_date, start_time: t1, end_time: t2 }, { coachId: myStaffId() || sCoach(s, c), onSaved: async () => {
      const p = T('lesson_plans').filter(x => !x.session_id && x.plan_date === s.session_date).sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''))[0]; if (p) await update('lesson_plans', p.id, { session_id: sid, class_id: c.id }); setTimeout(reopen, 0); } }); },
  'sp-trial': async key => {
    const [id, st] = key.split('|'), t = byId('trials', id); if (!t) return;
    if (isCoach() && S.mode === 'supabase') { await rpc('coach_trial_mark', { p_trial: id, p_status: st }); await refresh(['trials']); }
    else {
      await update('trials', id, { status: st });
      const l = byId('leads', t.lead_id);
      if (l && ['trial_scheduled', 'trial_done', 'contacted'].includes(l.status)) await update('leads', l.id, { status: st === 'done' ? 'trial_done' : st === 'no_show' ? 'contacted' : 'trial_scheduled' });
    }
    toast(st === 'done' ? 'Trial: hadir' : st === 'no_show' ? 'Trial: tidak hadir' : 'Trial: belum direkod'); reopen();
  },
  'sp-trial-res': id => ACTIONS['trial-result']?.(id),
  'sp-held': async sid => { if (!isMutableSession(sid)) return; await update('class_sessions', sid, { status: 'held' }); toast('Sesi ditandakan selesai'); reopen(); },
  'sp-rm': key => {
    const [sid, stid] = key.split('|'), s = byId('class_sessions', sid), c = byId('classes', s.class_id), st = byId('students', stid);
    const a = T('attendance').find(x => x.session_id === sid && x.student_id === stid), enr = enrolledIn(c.id).find(e => e.student_id === stid);
    if (a && ['present', 'late'].includes(a.status)) return toast(`${st.full_name} sudah direkod ${LABEL[a.status]} — tukar status dahulu jika salah.`, true);
    const later = T('class_sessions').filter(x => x.class_id === c.id && x.session_date > s.session_date && x.status !== 'cancelled').length;
    openModal({ title: `Keluarkan ${esc(st.full_name)}`, submit: 'Keluarkan', body: `<p style="font-size:13.5px;margin-top:0">${fmtDate(s.session_date)} · ${esc(progName(c.programme_id))} · ${esc(venueName(c.venue_id))}</p>
      ${enr ? `<label class="check-row"><input type="radio" name="scope" value="all" checked> <span><b>Sesi ini & semua sesi akan datang</b> — ${esc(st.full_name)} bukan dalam kelas ini${later ? ` (${later} sesi lagi)` : ''}. Rekod kehadiran lama kekal.</span></label>
        <label class="check-row"><input type="radio" name="scope" value="one"> <span><b>Sesi ini sahaja</b> — ${isPersonal(c) ? 'sesi ini diasingkan tanpa ' + esc(st.full_name) : 'ditanda tidak hadir (cuti) untuk tarikh ini'}</span></label>`
        : `<p style="font-size:13.5px">${esc(st.full_name)} hanya ditempah untuk sesi ini — rekod tempahan akan dipadam.</p>`}`,
      onSubmit: async d => {
        if (enr && d.scope === 'all') {
          await remove('class_enrolments', enr.id);
          for (const x of T('attendance').filter(x => x.student_id === stid && x.status === 'booked' && T('class_sessions').some(y => y.id === x.session_id && y.class_id === c.id && y.session_date >= s.session_date))) await remove('attendance', x.id);
        } else if (enr && isPersonal(c)) {
          // asingkan sesi ini ke salinan kelas tanpa pelajar ini
          const { id, created_at, ...rest } = c, nc = await insert('classes', { ...rest, active: false });
          for (const e of enrolledIn(c.id).filter(e => e.student_id !== stid)) await insert('class_enrolments', { class_id: nc.id, student_id: e.student_id });
          await update('class_sessions', sid, { class_id: nc.id });
          if (a) await remove('attendance', a.id);
        } else if (enr) await setAtt(sid, stid, { status: 'excused', marked_by: markedBy() });
        else if (a) await remove('attendance', a.id);
        toast(`${st.full_name} dikeluarkan`); setTimeout(reopen, 0);
      } });
  },
  'sp-del': async sid => {
    if (T('attendance').some(a => a.session_id === sid && a.status !== 'booked')) return toast('Sesi ada rekod kehadiran — batalkan sahaja, jangan padam.', true);
    await remove('class_sessions', sid); openSession.cur = null; document.querySelector('[data-action=close-modal]')?.click(); toast('Sesi dipadam'); app.render();
  },
});

/** Sesi kumpulan 7 hari akan datang yang belum lengkap (coach / court). */
let _gapCache = { at: 0, v: [] };
export function sessionGaps() {
  if (Date.now() - _gapCache.at < 1500) return _gapCache.v;
  const t = todayISO(); _gapCache = { at: Date.now(), v: calItems(t, addDays(t, 7), { type: 'group' }).filter(x => sessionAlerts(x.s, x.c).length) }; return _gapCache.v;
}
EXTRA_TASKS.push(add => {
  add(sessionGaps().length, 'alert', 't-bad', '{n} sesi kumpulan 7 hari ini belum ada coach / court', 'kalendar');
  add(T('booking_requests').filter(b => b.status === 'new').length, 'calendar', 't-warn', '{n} tempahan baharu daripada ibu bapa', 'tempahan');
});
