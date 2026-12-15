import { installCard, installBanner } from '../install.js';
// Portal Coach: sesi hari ini & minggu ini (termasuk kategori umur yang diberi), tanda kehadiran, pelajar, akaun.
import { ACTIONS, INPUTS } from '../registry.js';
import { S, setting, loadCoach, markRead, subscribeNotifications, subscribeTables, setPassword, insert, rpc, refresh } from '../data.js';
import { uploadMedia, mediaGrid, publicUrl, photoAvatar } from '../media.js';
import { planCard, planView, openPlanEditor, copyPlan } from '../planner.js';
import { LANGS_ALL } from '../admin/sessions.js';
import { $, esc, ic, F, avatar, UI, app, toast, openModal, fmtDate, fmtShort, hm, addDays, parseISO, DAYS, LABEL, friendlyError, liveRender , loadErrorBox } from '../ui.js';
import { T, byId, venueName, progName, attRate, studentName } from '../admin/helpers.js';
import { courtLbl, calItems, sessionAlerts, sTime, sCourt, sVenue, groupsOf, rosterOf, ageOn, ageCat, isPersonal, coachMayMark, ensureSession, openSession, langName, trialsOf } from '../admin/sessions.js';
import { setI18nActive } from '../i18n.js';
import { annCard, visibleAnns, showAnnPopup } from '../admin/announce.js';
import { showTour } from '../tour.js';
import { startDomI18n } from '../i18n-dom.js';
import { langSwitch } from '../i18n.js';
import { themeSwitch } from '../theme.js';
import { coachExtraCards } from './v25.js';
import { CV26, sopCard, sopGate, assignBanner, checkStrip, sopHtml, ackSopSilent, penaltyCard } from './v26.js';
import { obNeed, startOnboarding, obActive } from '../onboarding.js';
import { coachSteps, sopStale } from './onboard.js';
import { academyDate as todayISO, coachRoute, sessionInfo } from './schedule.js';
import { canReport, isReviewedSessionRating } from './session-workflow.js';

const CV = {};
Object.assign(CV, CV26);
const SKILLS = [['footwork', 'Footwork'], ['strokes', 'Pukulan'], ['tactics', 'Taktik'], ['fitness', 'Kecergasan'], ['attitude', 'Sikap']];
const NAV = [['hari', 'Hari Ini', 'home'], ['minggu', 'Jadual', 'calendar'], ['pelajar', 'Pelajar', 'users'], ['pelan', 'Pelan Latihan', 'check'], ['akaun', 'Akaun', 'user']];
const meStaff = () => T('staff').find(s => s.profile_id === S.profile.id) || (S.mode === 'demo' ? (T('staff').find(s => /alvi/i.test(s.full_name)) || T('staff')[0]) : null);
const mine = (from, to) => { const st = meStaff(); return st ? calItems(from, to, { mine: st.id }) : []; };
/** Jadual coach bermula dari tarikh yang ditetapkan admin (Tetapan → coach_portal.from); sesi sebelum itu disembunyikan. */
const coachFrom = () => setting('coach_portal', {})?.from || '';
const mineS = (from, to) => { const f = coachFrom(); if (f && to < f) return []; return mine(f && from < f ? f : from, to); };
const sessionRatings = () => T('feedback').filter(f => {
  if (!isReviewedSessionRating(f)) return false;
  const s = byId('class_sessions', f.session_id), c = s && byId('classes', s.class_id);
  return coachMayMark(s, c, byId('students', f.student_id));
});
const unread = () => T('notifications').filter(n => !n.read_at && n.user_id === S.profile.id);

function renderShell() {
  $('#root').innerHTML = `
  <div class="app">
    <aside class="sidebar" id="sidebar"><div class="brand"><div class="brand-mark"><img src="assets/logo.png" alt="MBA" class="brand-img"></div><div><div class="brand-name">MAXXIMA</div><div class="brand-sub">Portal Coach</div></div></div>
      <nav class="nav" id="nav"></nav>
      <div class="side-foot"><div class="avatar lime">${esc((S.profile.full_name || 'C').slice(0, 2).toUpperCase())}</div><div style="min-width:0;flex:1"><div class="who">${esc(S.profile.full_name || S.profile.email)}</div><div class="role">Coach</div></div>
      <button class="icon-btn dark" data-action="logout" title="Log keluar">${ic('logout', 'sm')}</button></div></aside>
    <div class="overlay" data-action="close-nav"></div>
    <div class="main-col"><header class="topbar"><button class="menu-btn" data-action="open-nav" aria-label="Buka menu">${ic('menu')}</button>
      <div class="crumb"><div class="crumb-top">Maxxima Badminton Academy</div><div class="crumb-title" id="crumbTitle"></div></div>
      ${S.mode === 'demo' ? '<span class="demo-pill">DEMO</span>' : ''}<button class="icon-btn" data-action="c-notif" id="bellBtn" aria-label="Notifikasi"></button></header>
      <main id="view"></main></div></div>
  <nav class="bottomnav" id="bottomnav"></nav>`;
}
const parse = () => coachRoute(location.hash, CV);
function render() {
  if (!$('#view')) return;
  if (UI.cob) { $('#view').innerHTML = onboard(); $('#crumbTitle').textContent = 'Selamat datang'; $('#nav').innerHTML = ''; $('#bottomnav').innerHTML = ''; $('#bellBtn').innerHTML = ic('bell') + (unread().length ? '<span class="dot"></span>' : ''); return; }
  const id = parse(), sy = window.scrollY;
  try {
    const unlinked = !meStaff() && ['hari', 'minggu', 'pelajar'].includes(id);
    $('#view').innerHTML = unlinked ? '<div class="card card-pad" role="status"><b>Akaun belum dipautkan kepada rekod coach.</b><p class="muted">Hubungi admin Maxxima untuk memautkan rekod coach dan jadual anda.</p></div>' : CV[id]();
  } catch (e) { console.error(e); $('#view').innerHTML = `<div class="card card-pad"><b>Ralat memaparkan halaman.</b><p class="muted">${esc(e.message)}</p></div>`; }
  const item = NAV.find(n => n[0] === id) || [id, id === 'kursus' ? 'Kursus' : id === 'sop' ? 'SOP Sesi' : 'Berita & acara', 'msg'];
  $('#crumbTitle').textContent = item[1]; document.title = `${item[1]} — Maxxima Coach`;
  $('#nav').innerHTML = `<div class="nav-group">${NAV.map(([k, l, i]) => `<a href="#${k}" class="nav-link ${k === id ? 'active' : ''}">${ic(i)}<span>${l}</span></a>`).join('')}</div>`;
  $('#bottomnav').innerHTML = NAV.map(([k, l, i]) => `<a href="#${k}" class="${k === id ? 'active' : ''}">${ic(i)}${l}</a>`).join('');
  $('#bellBtn').innerHTML = ic('bell') + (unread().length ? '<span class="dot"></span>' : '');
  window.scrollTo(0, sy);
}

export async function enterCoach() {
  setI18nActive(true); startDomI18n();
  renderShell(); app.render = render; app.relang = () => { renderShell(); render(); };
  $('#view').innerHTML = `<div class="boot">Memuatkan jadual anda…</div>`;
  try { await loadCoach(); } catch (e) { console.error(e); $('#view').innerHTML = loadErrorBox(e); return; }
  const need = meStaff() && obNeed('coach', sopStale());   // Wait for staff linkage before staff-only onboarding RPCs.
  subscribeNotifications(n => { if (n?.title) toast('🔔 ' + n.title); liveRender(render); });
  subscribeTables(['coach_penalties', 'cover_requests', 'session_assignments', 'coach_checkins', 'attendance', 'class_sessions', 'classes', 'class_enrolments', 'session_groups', 'students', 'staff', 'settings', 'venues', 'programmes', 'announcements', 'feedback', 'progress_records', 'trials', 'events', 'lesson_plans'], () => { if (obActive()) return; liveRender(render); if (!UI.cob) setTimeout(() => { if (!obActive()) showAnnPopup(); }, 600); }, { snapshot: true });
  window.addEventListener('hashchange', () => { document.body.classList.remove('nav-open'); render(); window.scrollTo(0, 0); });
  render();
  if (need) startOnboarding({ role: 'coach', steps: coachSteps(), mode: need, needsConsent: sopStale(), onFinish: async () => {
    try { if (S.mode === 'supabase') await rpc('user_onboard_done'); } catch (e) { console.warn(e); }
    S.profile.tc_accepted_at = S.profile.tc_accepted_at || new Date().toISOString(); renderShell(); render(); setTimeout(() => showAnnPopup(), 600); } });
  else setTimeout(() => { if (!obActive() && !sopGate()) showAnnPopup(); }, 900);
}

/* ---- Onboarding coach: kata laluan → paparan → profil → panduan ---- */
function onboard() {
  const st = meStaff(), step = UI.cob, bar = `<div class="chips mb">${['Kata laluan', 'Paparan', 'Profil coach', 'SOP sesi'].map((l, i) => `<span class="chip ${step === i + 1 ? 'on' : ''}">${i + 1}. ${l}</span>`).join('')}</div>`;
  let b = '';
  if (step === 1) b = `<h3>Tukar kata laluan sementara</h3><div class="form-grid" style="margin-top:12px"><label class="f full">Kata laluan baharu (min. 8 aksara)<input type="password" id="cP1"></label><label class="f full">Ulang kata laluan<input type="password" id="cP2"></label></div><button class="btn primary" style="margin-top:14px" data-action="cob-pw">Simpan & teruskan</button>`;
  if (step === 2) b = `<h3>Bahasa & tema</h3><div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-top:12px"><span>Bahasa</span>${langSwitch()}</div><div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-top:10px"><span>Tema</span>${themeSwitch()}</div><button class="btn primary" style="margin-top:16px" data-action="cob-go" data-id="3">Teruskan</button>`;
  if (step === 3) b = `<h3>Profil coach</h3><p class="muted" style="font-size:13px;margin:4px 0 12px">Admin guna maklumat ini untuk menetapkan kelas yang sesuai (cth. lokasi yang memerlukan coach berbahasa Inggeris). Ibu bapa nampak bahasa & kelayakan semasa memilih coach personal.</p>
    <div class="f full">Bahasa pertuturan<div class="langchk">${LANGS_ALL.map(([k, l]) => `<label><input type="checkbox" name="clang" value="${k}" ${(st?.languages || []).includes(k) ? 'checked' : ''}> ${l}</label>`).join('')}</div></div>
    <label class="f full" style="margin-top:10px">Kelayakan & pencapaian<textarea id="cQual" placeholder="cth. BAM Level 2, bekas pemain negeri">${esc(st?.qualifications || '')}</textarea></label>
    <label class="f full" style="margin-top:10px">No. telefon<input id="cPhone" value="${esc(st?.phone || '')}"></label>
    <button class="btn primary" style="margin-top:14px" data-action="cob-prof">Simpan & teruskan</button>`;
  if (step === 4) b = `<h3>SOP sesi coach</h3><p class="muted" style="font-size:13px;margin:4px 0 12px">Sila baca prosedur sesi. Ibu bapa memberi maklum balas selepas setiap sesi.</p>${sopHtml()}
    <button class="btn primary" style="margin-top:16px" data-action="cob-done">Saya faham & akan patuh — mula guna portal</button>`;
  return `<div class="page-head"><div><h1>Selamat datang, Coach ${esc((st?.full_name || S.profile.full_name || '').split(' ')[0])} 👋</h1><p>Lengkapkan langkah ringkas ini sebelum mula.</p></div></div>${bar}<div class="card card-pad">${b}</div>`;
}

const head = (title, sub) => `<div class="page-head"><div><h1>${title}</h1><p>${sub || ''}</p></div></div>`;
const st = () => meStaff();
const myCat = s => { const me = st(); return s ? groupsOf(s.id).filter(g => g.coach_id === me?.id && !/^coach \d+$/i.test(g.category || '')).map(g => g.category) : []; };
/** Court coach ini: kumpulan umur / kumpulan coach miliknya, atau court sesi. */
const myCourt = (s, c) => { const me = st(), gs = s ? groupsOf(s.id).filter(g => g.coach_id === me?.id && g.court) : []; return gs.length ? [...new Set(gs.map(g => g.court))].join(', ') : sCourt(s, c); };
const vLbl = (s, c) => esc(venueName(sVenue(s, c))) + (s?.venue_id && s.venue_id !== c.venue_id ? ' <b style="color:var(--warn)">(lokasi sementara)</b>' : '');
const card = ({ s, c, date }, showDate) => {
  const [a, b] = sTime(s, c), cats = myCat(s), n = rosterOf(s, c).length;
  const done = s ? T('attendance').filter(x => x.session_id === s.id && x.status !== 'booked').length : 0;
  const court = myCourt(s, c);
  const strip = checkStrip({ s, c, date });
  return `${strip ? '<div class="slot-wrap">' : ''}<button class="slot ${s?.status === 'cancelled' ? 'cancel' : ''}" data-action="c-open" data-id="${s ? s.id : c.id + '|' + date}" style="margin-bottom:${strip ? 0 : 8}px">
    <b>${showDate ? DAYS[parseISO(date).getDay()] + ', ' + fmtShort(date) + ' · ' : ''}${a}–${b} · ${esc(c.title || progName(c.programme_id))}</b>
    <div class="meta">${vLbl(s, c)}${court ? ' · ' + courtLbl(court) : ''}${cats.length ? ' · Kategori anda: <b>' + cats.map(esc).join(', ') + '</b>' : ''}</div>
    <div class="meta">${isPersonal(c) ? esc(rosterOf(s, c).map(x => x.full_name).join(', ')) : n + ' pelajar'}${trN(s, c, date)}${s ? ` · ${done}/${n} direkod` : ''}${s?.status === 'held' ? ' · selesai' : ''}${s?.status === 'cancelled' ? ' · dibatalkan' : ''}</div>
  </button>${strip ? strip + '</div>' : ''}`;
};

/* ---------- Bantuan paparan v69 ---------- */
const kindOf = c => isPersonal(c) ? 'personal' : /trial|percubaan/i.test(progName(c.programme_id) + ' ' + (c.title || '')) ? 'trial' : 'group';
const startAt = x => new Date(sessionInfo(x.s, x.c, x.date).startAt), endAt = x => new Date(sessionInfo(x.s, x.c, x.date).endAt);
const trN = (s, c, date) => { const n = (s || date) && !isPersonal(c) && s?.status !== 'cancelled' ? trialsOf(s || { session_date: date }, c).length : 0; return n ? ` · <b style="color:var(--warn)">+${n} trial</b>` : ''; };
const isDone = x => { if (!x.s) return false; if (x.s.status === 'held') return true; const n = rosterOf(x.s, x.c).length; return n > 0 && T('attendance').filter(a => a.session_id === x.s.id && a.status !== 'booked').length >= n; };
const rel = ms => { const m = Math.round(ms / 60000); if (m < 60) return `${m} minit`; const h = Math.floor(m / 60), r = m % 60; return r ? `${h} jam ${r} minit` : `${h} jam`; };
function countdown(x) {
  const now = Date.now(), a = startAt(x).getTime(), b = endAt(x).getTime();
  if (x.s?.status === 'cancelled') return 'Dibatalkan';
  if (now >= a && now < b) return `<b style="color:var(--ok)">● Sedang berlangsung</b> · tamat dalam ${rel(b - now)}`;
  if (x.date === todayISO()) return `Mula dalam <b>${rel(a - now)}</b>`;
  if (x.date === addDays(todayISO(), 1)) return `Esok, ${sTime(x.s, x.c)[0]}`;
  return `${DAYS[parseISO(x.date).getDay()]}, ${fmtDate(x.date)} · ${sTime(x.s, x.c)[0]}`;
}
const mapsLink = (c, s) => { const v = byId('venues', sVenue(s, c)); if (!v) return ''; const q = v.lat != null && v.lng != null ? `${v.lat},${v.lng}` : encodeURIComponent(`${v.name} ${v.area || ''}`); return `https://www.google.com/maps/search/?api=1&query=${q}`; };
function heroCard(x) {
  const [a, b] = sTime(x.s, x.c), n = rosterOf(x.s, x.c).length, court = myCourt(x.s, x.c);
  const strip = checkStrip(x), who = isPersonal(x.c) ? esc(rosterOf(x.s, x.c).map(z => z.full_name).join(', ')) : `${n} pelajar${trN(x.s, x.c, x.date)}`;
  return `<div class="hero-next k-${kindOf(x.c)}"><div class="hn-top"><span class="hn-lbl">Sesi seterusnya</span><span class="hn-cd" data-cd="${x.date}|${a}|${b}">${countdown(x)}</span></div>
    <div class="hn-time">${a}<span>–${b}</span></div>
    <div class="hn-title">${esc(x.c.title || progName(x.c.programme_id))}</div>
    <div class="hn-meta">📍 ${vLbl(x.s, x.c)}${court ? ' · ' + courtLbl(court) : ''}<br>👥 ${who}</div>
    <div class="hn-btns"><button class="btn primary lg" data-action="c-open" data-id="${x.s ? x.s.id : x.c.id + '|' + x.date}">${ic('users', 'sm')} Buka sesi & kehadiran</button>${mapsLink(x.c, x.s) ? `<a class="btn lg" href="${mapsLink(x.c, x.s)}" target="_blank" rel="noopener">🧭 Navigasi</a>` : ''}</div>
    ${strip ? `<div class="hn-ck">${strip}</div>` : ''}</div>`;
}
function todoCard(past) {
  const today = todayISO(), items = [];
  const openOut = mineS(today, today).filter(x => x.s && endAt(x) < new Date() && T('coach_checkins').some(k => k.session_id === x.s.id && k.staff_id === st()?.id && k.kind === 'in') && !T('coach_checkins').some(k => k.session_id === x.s.id && k.staff_id === st()?.id && k.kind === 'out'));
  if (past.length) items.push(`<a class="todo" href="#minggu" data-action="cw-go" data-id="${past[0].date}"><span class="td-n bad">${past.length}</span><span><b>Kehadiran belum ditanda</b><small>Sesi 7 hari lepas — tekan untuk tanda</small></span><span class="td-go">›</span></a>`);
  openOut.forEach(x => items.push(`<button class="todo" data-action="c-checkin" data-id="${x.s.id}|out"><span class="td-n warn">⏱</span><span><b>Belum check out</b><small>${sTime(x.s, x.c)[0]} · ${esc(x.c.title || progName(x.c.programme_id))}</small></span><span class="td-go">›</span></button>`));
  if ('Notification' in window && Notification.permission === 'default') items.push(`<button class="todo" data-action="notif-perm"><span class="td-n info">🔔</span><span><b>Hidupkan notifikasi</b><small>Terima tugasan & peringatan sesi di telefon</small></span><span class="td-go">›</span></button>`);
  return items.length ? `<div class="card mb todo-card"><div class="card-head"><h3>Perlu tindakan</h3></div>${items.join('')}</div>` : '';
}
CV.hari = () => {
  const me = st(); if (!me) return head('Portal Coach', '') + `<div class="card card-pad">Akaun anda belum dipautkan dengan profil staf. Hubungi admin.</div>`;
  const today = todayISO(), now = new Date(), list = mineS(today, today).filter(x => x.s?.status !== 'cancelled'), past = mineS(addDays(today, -7), addDays(today, -1)).filter(x => x.s && x.s.status === 'scheduled' && !isDone(x));
  const next = list.find(x => endAt(x) > now) || mineS(addDays(today, 1), addDays(today, 30)).find(x => x.s?.status !== 'cancelled');
  const rest = list.filter(x => x !== next);
  return `${head(`Hai, ${esc(me.full_name.split(' ')[0])} 👋`, `${DAYS[parseISO(today).getDay()]}, ${fmtDate(today)} · ${list.length ? list.length + ' sesi hari ini' : 'tiada sesi hari ini'}`)}
  ${assignBanner()}
  ${next ? heroCard(next) : `<div class="card card-pad mb"><b>Belum ada sesi ditugaskan kepada anda</b><p class="muted" style="font-size:13px;margin-top:6px">Sesi akan muncul di sini sebaik admin menetapkan anda sebagai coach kelas atau sesi.</p></div>`}
  ${todoCard(past)}
  ${rest.length ? `<h3 class="sec-h">${next && next.date === today ? 'Sesi lain hari ini' : 'Jadual hari ini'}</h3>${rest.map(x => tlItem(x)).join('')}` : ''}
  ${installBanner()}
  ${sopCard()}
  ${past.length ? `<h3 style="font-size:14px;margin:18px 0 8px">Belum ditanda (7 hari lepas)</h3>${past.map(x => card(x, true)).join('')}` : ''}
  ${T('events').filter(e => e.start_date >= today && e.status !== 'cancelled').length ? `<h3 style="font-size:14px;margin:20px 0 8px">Acara akan datang</h3>${T('events').filter(e => e.start_date >= today && e.status !== 'cancelled').sort((a, b) => a.start_date.localeCompare(b.start_date)).slice(0, 3).map(e => `<div class="card card-pad mb"><b>${esc(e.name)}</b><div class="muted" style="font-size:12.5px">${fmtDate(e.start_date)}${e.start_time ? ' · ' + hm(e.start_time) : ''}${e.venue_note ? ' · ' + esc(e.venue_note) : e.venue_id ? ' · ' + esc(venueName(e.venue_id)) : ''}${(e.staff_ids || []).includes(me.id) ? ' · <b>Anda bertugas</b>' : ''}</div></div>`).join('')}` : ''}
  ${T('courses').some(c => c.status === 'published') ? `<a class="card card-pad mb" href="#kursus" style="display:block;text-decoration:none;color:inherit">${ic('award', 'sm')} <b>Kursus</b> <span class="muted" style="font-size:12.5px">— bahan pembelajaran akademi →</span></a>` : ''}
  ${visibleAnns().length ? `<div style="display:flex;justify-content:space-between;align-items:center;margin:20px 0 10px"><h3 style="font-size:14px">Berita & acara terkini</h3><a class="btn sm ghost" href="#berita">Lihat semua</a></div>${visibleAnns().slice(0, 2).map(a => annCard(a)).join('')}` : ''}`;
};
CV.berita = () => `${head('Berita & acara', 'Pengumuman akademi')}${visibleAnns().map(a => annCard(a)).join('') || '<div class="card empty">Belum ada berita.</div>'}`;
CV.pelan = () => { const me = st(), mine = T('lesson_plans').filter(p => p.coach_id === me?.id && !p.is_template).sort((a, b) => (b.plan_date || '').localeCompare(a.plan_date || '')), tpl = T('lesson_plans').filter(p => p.is_template);
  return `${head('Pelan Latihan', 'Rancang sesi: warm up, footwork, feeding, fizikal, sparring, pemerhatian & kelas seterusnya')}<button class="btn primary mb" data-action="c-lp-new">${ic('plus', 'sm')} Pelan baharu</button>
  ${tpl.length ? `<h3 style="font-size:14px;margin:6px 0 8px">Templat</h3>${tpl.map(p => planCard(p, { canEdit: p.coach_id === me?.id })).join('')}` : ''}
  <h3 style="font-size:14px;margin:12px 0 8px">Pelan saya</h3>${mine.map(p => planCard(p)).join('') || '<div class="card empty">Belum ada pelan. Tekan "Pelan baharu" atau salin templat.</div>'}`; };
CV.kursus = () => { const cs = T('courses').filter(c => c.status === 'published'); return `${head('Kursus', 'Bahan pembelajaran akademi')}${cs.map(c => `<div class="card card-pad mb"><b>${esc(c.title)}</b>${c.summary ? `<p class="muted" style="font-size:13px">${esc(c.summary)}</p>` : ''}<ol style="margin:8px 0 0 18px;font-size:13.5px">${T('course_lessons').filter(l => l.course_id === c.id).sort((a, b) => a.sort - b.sort).map(l => `<li style="margin-bottom:6px"><b>${esc(l.title)}</b>${l.video_url ? ` · <a target="_blank" rel="noopener" href="${esc(l.video_url)}">video</a>` : ''}${l.body ? `<div style="white-space:pre-line">${esc(l.body)}</div>` : ''}</li>`).join('')}</ol></div>`).join('') || '<div class="card empty">Belum ada kursus.</div>'}`; };
/* ---------- Minggu Ini: kalendar mesra telefon ---------- */
const monOf = d => addDays(d, -((parseISO(d).getDay() + 6) % 7));
const DS = ['Ahd', 'Isn', 'Sel', 'Rab', 'Kha', 'Jum', 'Sab'];
function tlItem(x) {
  const [a, b] = sTime(x.s, x.c), cats = myCat(x.s), n = rosterOf(x.s, x.c).length;
  const court = myCourt(x.s, x.c);
  const done = isDone(x), cancel = x.s?.status === 'cancelled', strip = checkStrip(x);
  const who = isPersonal(x.c) ? esc(rosterOf(x.s, x.c).map(z => z.full_name).join(', ') || '—') : `${n} pelajar${trN(x.s, x.c, x.date)}`;
  return `<div class="tl k-${kindOf(x.c)} ${cancel ? 'cancel' : ''}"><div class="tl-t"><b>${a}</b><span>${b}</span></div>
    <div class="tl-body"><button class="tl-card" data-action="c-open" data-id="${x.s ? x.s.id : x.c.id + '|' + x.date}">
      <div class="tl-title">${esc(x.c.title || progName(x.c.programme_id))}${done ? ' <span class="tl-ok">✓</span>' : ''}${cancel ? ' <span class="badge b-muted">Dibatalkan</span>' : ''}</div>
      <div class="tl-meta">📍 ${vLbl(x.s, x.c)}${court ? ' · ' + courtLbl(court) : ''}</div>
      <div class="tl-meta">👥 ${who}${cats.length ? ' · Kategori: <b>' + cats.map(esc).join(', ') + '</b>' : ''}</div></button>${strip}</div></div>`;
}
CV.minggu = () => {
  const today = todayISO(); UI.cday = UI.cday || today; UI.cview = UI.cview || 'week';
  const sel = UI.cday, view = UI.cview;
  const seg = `<div class="cw-top"><div class="langsw" role="group"><button type="button" class="${view === 'week' ? 'on' : ''}" data-action="cw-view" data-id="week">Minggu</button><button type="button" class="${view === 'month' ? 'on' : ''}" data-action="cw-view" data-id="month">Bulan</button></div>
    <div class="cw-nav"><button class="icon-btn" data-action="cw-nav" data-id="-1" aria-label="Sebelum">‹</button><button class="btn sm" data-action="cw-nav" data-id="0">Hari ini</button><button class="icon-btn" data-action="cw-nav" data-id="1" aria-label="Seterusnya">›</button></div></div>`;
  if (view === 'month') {
    const m0 = sel.slice(0, 8) + '01', [yy, mm] = m0.split('-').map(Number), ld = new Date(yy, mm, 0).getDate(), mEnd = `${m0.slice(0, 8)}${String(ld).padStart(2, '0')}`;
    const g0 = monOf(m0), items = mineS(g0, addDays(g0, 41)), cells = [];
    const nCell = Math.ceil((Math.round((parseISO(mEnd) - parseISO(g0)) / 864e5) + 1) / 7) * 7;
    for (let i = 0; i < nCell; i++) { const d = addDays(g0, i); const xs = items.filter(x => x.date === d && x.s?.status !== 'cancelled');
      cells.push(`<button class="mc ${d.slice(0, 7) !== m0.slice(0, 7) ? 'out' : ''} ${d === today ? 'today' : ''} ${d === sel ? 'sel' : ''}" data-action="cw-day" data-id="${d}"><span>${Number(d.slice(8))}</span><i class="dots">${xs.slice(0, 4).map(x => `<em class="k-${kindOf(x.c)}"></em>`).join('')}</i></button>`); }
    const mname = new Date(m0 + 'T00:00').toLocaleDateString('ms-MY', { month: 'long', year: 'numeric' });
    return `${head('Jadual', mname)}${seg}<div class="card card-pad mb"><div class="mcal">${['Isn', 'Sel', 'Rab', 'Kha', 'Jum', 'Sab', 'Ahd'].map(h => `<b>${h}</b>`).join('')}${cells.join('')}</div>${legend()}</div>
      <p class="muted" style="font-size:12.5px;text-align:center">Tekan tarikh untuk lihat sesi hari itu.</p>`;
  }
  const w0 = monOf(sel), wk = mineS(w0, addDays(w0, 6)), days = [...Array(7)].map((_, i) => addDays(w0, i));
  const strip = `<div class="wk-strip" data-swipe="1">${days.map(d => { const xs = wk.filter(x => x.date === d && x.s?.status !== 'cancelled');
    return `<button class="wk-d ${d === sel ? 'sel' : ''} ${d === today ? 'today' : ''}" data-action="cw-day" data-id="${d}"><small>${DS[parseISO(d).getDay()]}</small><b>${Number(d.slice(8))}</b><i class="dots">${xs.slice(0, 3).map(x => `<em class="k-${kindOf(x.c)}"></em>`).join('')}${xs.length > 3 ? '<em class="more"></em>' : ''}</i></button>`; }).join('')}</div>`;
  const dayItems = wk.filter(x => x.date === sel).sort((a, b) => sTime(a.s, a.c)[0].localeCompare(sTime(b.s, b.c)[0]));
  const label = `${DAYS[parseISO(sel).getDay()]}, ${fmtDate(sel)}`;
  return `${head('Jadual', `${fmtShort(w0)} – ${fmtShort(addDays(w0, 6))} · ${wk.filter(x => x.s?.status !== 'cancelled').length} sesi minggu ini`)}${seg}${strip}
    <div class="day-h"><b>${sel === today ? 'Hari ini · ' : ''}${label}</b><span class="muted">${dayItems.length} sesi</span></div>
    ${dayItems.map(tlItem).join('') || `<div class="card empty">Tiada sesi pada hari ini. Leret jalur tarikh atau tekan ‹ › untuk minggu lain.</div>`}${legend()}`;
};
const legend = () => `<div class="cw-legend"><span><em class="k-group"></em>Kumpulan</span><span><em class="k-personal"></em>Personal</span><span><em class="k-trial"></em>Trial</span><span>✓ kehadiran lengkap</span></div>`;
Object.assign(ACTIONS, {
  'cw-day': d => { UI.cday = d; if (UI.cview === 'month') UI.cview = 'week'; render(); },
  'cw-view': v => { UI.cview = v; render(); },
  'cw-nav': n => { const k = Number(n), sel = UI.cday || todayISO();
    if (!k) UI.cday = todayISO();
    else if (UI.cview === 'month') { const [y, m] = sel.split('-').map(Number), d = new Date(y, m - 1 + k, 1); UI.cday = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`; }
    else UI.cday = addDays(sel, 7 * k);
    render(); },
  'cw-go': d => { UI.cday = d; UI.cview = 'week'; if (parse() === 'minggu') render(); else location.hash = '#minggu'; },
});
/* leret jalur minggu (kiri/kanan) */
let swX = null;
document.addEventListener('touchstart', e => { if (e.target.closest?.('[data-swipe]')) swX = e.touches[0].clientX; }, { passive: true });
document.addEventListener('touchend', e => { if (swX == null) return; const dx = e.changedTouches[0].clientX - swX; swX = null; if (Math.abs(dx) > 50) ACTIONS['cw-nav'](dx < 0 ? 1 : -1); }, { passive: true });
/* kiraan detik kad "Sesi seterusnya" — kemas kini setiap 30 saat tanpa render semula */
setInterval(() => { document.querySelectorAll('[data-cd]').forEach(el => { const [d, a, b] = el.dataset.cd.split('|'), now = Date.now(), {startAt: A, endAt: B} = sessionInfo(null, {start_time: a, end_time: b}, d);
  if (d !== todayISO()) return; el.innerHTML = now >= A && now < B ? `<b style="color:var(--ok)">● Sedang berlangsung</b> · tamat dalam ${rel(B - now)}` : now < A ? `Mula dalam <b>${rel(A - now)}</b>` : 'Selesai'; }); }, 30000);
CV.pelajar = () => {
  const today = todayISO(), ids = new Set(); mine(addDays(today, -60), addDays(today, 14)).forEach(({ s, c }) => rosterOf(s, c).forEach(x => ids.add(x.id)));
  T('class_enrolments').filter(e => T('classes').some(c => c.id === e.class_id && c.coach_id === st()?.id)).forEach(e => ids.add(e.student_id));
  const list = [...ids].map(id => byId('students', id)).filter(Boolean).sort((a, b) => a.full_name.localeCompare(b.full_name));
  return `${head('Pelajar', `${list.length} pelajar dalam sesi anda`)}<div class="card"><ul class="list">${list.map(x => { const r = attRate(x.id); return `<li class="list-item" style="cursor:pointer" data-action="c-student" data-id="${x.id}">${photoAvatar(x.full_name, x.photo_path, { priv: true })}<div class="li-main"><div class="li-title">${esc(x.full_name)}${x.medical_notes ? ' <span style="color:var(--bad)">⚕</span>' : ''}</div>
    <div class="li-sub">${x.birth_date ? ageOn(x.birth_date) + ' thn · ' + esc(ageCat(x) || '') + ' · ' : ''}${esc(progName(x.programme_id))}</div></div>${r != null ? `<b class="num" style="color:${r < 75 ? 'var(--bad)' : 'var(--ok)'}">${r}%</b>` : ''}</li>`; }).join('') || '<li class="empty">Belum ada pelajar.</li>'}</ul></div>`;
};
CV.akaun = () => { const me = st(); return `${head('Akaun', '')}${installCard()}<div class="card card-pad mb"><div class="cell-person">${photoAvatar(S.profile.full_name || S.profile.email, me?.photo_path, { size: 56 })}<div><b>${esc(S.profile.full_name || '')}</b><span>${esc(S.profile.email || '')}</span></div></div>
  ${me ? `<p class="muted" style="margin-top:10px;font-size:13px">Bahasa: ${(me.languages || []).map(langName).join(', ') || '—'}${me.qualifications ? '<br>Kelayakan: ' + esc(me.qualifications) : ''}</p>` : ''}
  <div class="actions" style="margin-top:14px">${me ? `<label class="btn" style="cursor:pointer">📷 ${me.photo_path ? 'Tukar gambar profil' : 'Tambah gambar profil'}<input type="file" accept="image/*" style="display:none" data-on-change="c-photo"></label>` : ''}${'Notification' in window && Notification.permission === 'default' ? '<button class="btn" data-action="notif-perm">🔔 Hidupkan notifikasi</button>' : ''}<button class="btn" data-action="tour-open" data-id="coach">📖 Panduan app</button><a class="btn" href="#sop">📋 SOP sesi</a><button class="btn" data-action="c-pw">Tukar kata laluan</button><button class="btn danger-o" data-action="logout">${ic('logout', 'sm')} Log keluar</button></div></div>
  ${coachExtraCards(me)}
  ${penaltyCard()}
  ${sessionRatings().length ? `<div class="card mb"><div class="card-head"><div><h3>Maklum balas ibu bapa</h3><div class="sub">Disemak admin · Untuk sesi anda</div></div><b>${(sessionRatings().reduce((n, f) => n + Number(f.rating), 0) / sessionRatings().length).toFixed(1)} ★</b></div><ul class="list">${sessionRatings().sort((a, b) => (b.created_at || '').localeCompare(a.created_at || '')).slice(0, 10).map(f => `<li class="list-item"><div class="li-main"><div class="li-title"><span style="color:#f5b301">${'★'.repeat(f.rating)}</span><span style="color:#d1d5db">${'★'.repeat(5 - f.rating)}</span> ${esc(studentName(f.student_id) || '')}</div>${f.comment ? `<div class="li-sub">“${esc(f.comment)}”</div>` : ''}<div class="li-sub">${fmtShort((f.created_at || '').slice(0, 10))}</div></div></li>`).join('')}</ul></div>` : ''}
  <div class="card card-pad"><b>Tetapan paparan</b>
    <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-top:12px"><span>Bahasa</span>${langSwitch()}</div>
    <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-top:10px"><span>Tema</span>${themeSwitch()}</div></div>`; };

Object.assign(ACTIONS, {
  'cob-pw': async () => { const a = $('#cP1').value, b = $('#cP2').value; if (a.length < 8) return toast('Kata laluan mesti sekurang-kurangnya 8 aksara.', true); if (a !== b) return toast('Kata laluan tidak sepadan.', true);
    try { if (S.mode === 'supabase') await setPassword(a); UI.cob = 2; render(); } catch (e) { toast(friendlyError(e), true); } },
  'cob-go': n => { UI.cob = Number(n); render(); },
  'cob-prof': async () => {
    const langs = [...document.querySelectorAll('[name=clang]:checked')].map(x => x.value), q = $('#cQual').value, ph = $('#cPhone').value;
    try { if (S.mode === 'supabase') await rpc('coach_update_self', { p_langs: langs, p_quals: q, p_phone: ph }); const st = meStaff(); if (st) Object.assign(st, { languages: langs, qualifications: q || null, phone: ph || st.phone }); UI.cob = 4; render(); }
    catch (e) { toast(friendlyError(e), true); }
  },
  'cob-done': async () => { try { if (S.mode === 'supabase') await rpc('user_onboard_done'); await ackSopSilent(); S.profile.must_change_pw = false; S.profile.tc_accepted_at = new Date().toISOString(); UI.cob = 0; renderShell(); render(); toast('Selamat bertugas!'); setTimeout(() => showTour('coach'), 500); } catch (e) { toast(friendlyError(e), true); } },
  /* Profil pelajar + progres bergambar/video */
  'c-student': id => {
    const x = byId('students', id), recs = T('progress_records').filter(r => r.student_id === id).sort((a, b) => (b.recorded_on || '').localeCompare(a.recorded_on || '')).slice(0, 8);
    openModal({ title: esc(x.full_name), wide: true, cancel: 'Tutup', body: `<p class="muted">${x.birth_date ? ageOn(x.birth_date) + ' thn · ' + esc(ageCat(x) || '') + ' · ' : ''}${esc(progName(x.programme_id))}</p>
      ${x.medical_notes ? `<div class="hint bad" style="margin-top:10px">⚕ ${esc(x.medical_notes)}</div>` : ''}${x.emergency_contact ? `<p style="margin-top:8px;font-size:13px">Kecemasan: <b>${esc(x.emergency_contact)}</b></p>` : ''}
      <div style="display:flex;justify-content:space-between;align-items:center;margin:16px 0 8px"><h3 style="font-size:14.5px">Progres</h3><button class="btn sm primary" data-action="c-prog-add" data-id="${id}">${ic('plus', 'sm')} Tambah progres</button></div>
      ${recs.map(r => `<div class="card card-pad mb"><div style="display:flex;justify-content:space-between"><b>${esc(r.title || 'Penilaian')}</b><span class="muted" style="font-size:12px">${fmtShort(r.recorded_on)}</span></div>
        <div class="muted" style="font-size:12.5px;margin-top:4px">${SKILLS.filter(([f]) => r[f]).map(([f, l]) => `${l} ${r[f]}/5`).join(' · ')}</div>${r.notes ? `<p style="font-size:13px;margin-top:6px;white-space:pre-line">${esc(r.notes)}</p>` : ''}${mediaGrid(r.media)}</div>`).join('') || '<div class="empty">Belum ada rekod progres.</div>'}` });
  },
  'c-session-report': key => {
    const [sid, id] = String(key).split('|');
    return ACTIONS['c-prog-add'](id, sid);
  },
  'c-prog-add': (id, sid) => {
    const scope = () => {
      const st = byId('students', id), coach = meStaff(), s = sid && byId('class_sessions', sid), c = s && byId('classes', s.class_id);
      const a = s && T('attendance').find(r => r.session_id === sid && r.student_id === id);
      if (!st || !coach || (sid && (!coachMayMark(s, c, st) || !canReport(s, c, a)))) throw new Error('Laporan ini hanya untuk pelajar yang hadir dalam sesi anda yang telah tamat.');
      return {coach, s, c};
    };
    const {s: session, c: cls} = scope();
    const due = session ? sessionInfo(session, cls, session.session_date).endAt + 86400000 : null;
    const dueLabel = Number.isFinite(due) ? new Intl.DateTimeFormat('ms-MY', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kuala_Lumpur' }).format(due) : '';
    const defaultTitle = session ? ('Laporan selepas sesi: ' + (cls.title || progName(cls.programme_id))) : '';
    const sel = n => `<label class="f">${n[1]}<select name="${n[0]}"><option value="">—</option>${[1, 2, 3, 4, 5].map(v => `<option>${v}</option>`).join('')}</select></label>`;
    openModal({ title: (session ? 'Laporan selepas sesi — ' : 'Tambah progres — ') + esc(studentName(id)), submit: 'Simpan', wide: true, body: `${session ? `<p class="muted">${fmtDate(session.session_date)} · ${esc(venueName(sVenue(session, cls)))}${dueLabel ? `<br>Tarikh akhir laporan: ${esc(dueLabel)} (MYT)` : ''}</p>` : ''}<div class="form-grid">
      ${F('Tajuk', 'title', { full: true, value: defaultTitle, ph: 'cth. Latihan smash — minggu 2' })}${SKILLS.map(sel).join('')}
      ${F('Nota untuk ibu bapa', 'notes', { type: 'textarea', full: true, req: !!session })}
      <label class="f full">Gambar / video (boleh pilih beberapa; video maks 50MB)<input type="file" name="files" multiple accept="image/*,video/*"></label></div>`,
      onSubmit: async d => {
        const {coach, s} = scope();
        const notes = (d.notes || '').trim();
        if (s && !notes) throw new Error('Tulis nota latihan sebelum menyimpan laporan.');
        const files = [].concat(d.files || []).filter(f => f && f.size), media = [];
        for (const f of files) { const path = await uploadMedia('progress-media', id, f, { maxMB: f.type.startsWith('video/') ? 50 : 10 }); media.push({ path, type: f.type }); }
        const row = { student_id: id, coach_id: coach.id, recorded_on: s?.session_date || todayISO(), title: (d.title || defaultTitle).trim() || null, notes: notes || null, media };
        SKILLS.forEach(([f]) => { if (d[f]) row[f] = Number(d[f]); });
        await insert('progress_records', row); toast(session ? 'Laporan disimpan dalam Progres' : 'Progres disimpan — ibu bapa boleh lihat di portal'); setTimeout(() => session ? openSession(sid) : ACTIONS['c-student'](id), 60);
      } });
  },
  'c-lp-new': () => openPlanEditor(null, { coachId: st()?.id || null, onSaved: () => render() }),
  'lp-edit': id => openPlanEditor(byId('lesson_plans', id), { onSaved: () => render() }),
  'lp-view': id => { const p = byId('lesson_plans', id); openModal({ title: esc(p.title), wide: true, cancel: 'Tutup', body: planView(p) }); },
  'lp-copy': async id => { await copyPlan(byId('lesson_plans', id), st()?.id); toast('Pelan disalin'); render(); },
  'c-open': async key => {
    if (!key.includes('|')) return openSession(key);
    const [cid, d] = key.split('|');
    try {
      const cached = T('class_sessions').find(x => x.class_id === cid && x.session_date === d);
      let sid = cached?.id;
      if (!sid && S.mode === 'supabase') {
        sid = await rpc('coach_ensure_session', { p_class: cid, p_date: d });
        await refresh(['class_sessions', 'session_groups', 'attendance']);
      } else if (!sid) sid = (await ensureSession(cid, d)).id;
      if (!sid || !byId('class_sessions', sid)) throw new Error('Sesi tidak tersedia');
      openSession(sid); render();
    }
    catch (e) { toast('Sesi belum dijana oleh admin — hubungi admin.', true); }
  },
  'c-pw': () => openModal({ title: 'Tukar Kata Laluan', submit: 'Simpan', body: `<div class="form-grid">${F('Kata laluan baharu (min. 8 aksara)', 'p1', { type: 'password', req: true, full: true })}${F('Ulang kata laluan', 'p2', { type: 'password', req: true, full: true })}</div>`,
    onSubmit: async d => { if (d.p1.length < 8) throw new Error('Kata laluan mesti sekurang-kurangnya 8 aksara.'); if (d.p1 !== d.p2) throw new Error('Kata laluan tidak sepadan.'); if (S.mode === 'demo') return toast('Mod demo: tiada perubahan.'); await setPassword(d.p1); toast('Kata laluan dikemas kini'); } }),
  'c-notif': async () => {
    const ns = T('notifications').filter(n => n.user_id === S.profile.id).sort((a, b) => (b.created_at || '').localeCompare(a.created_at || '')).slice(0, 30), ids = ns.filter(n => !n.read_at).map(n => n.id);
    openModal({ title: 'Notifikasi', cancel: 'Tutup', body: ns.length ? `<ul class="list" style="margin:0 -20px">${ns.map(n => `<li class="list-item" style="padding:10px 20px"><div class="li-main"><div class="li-title">${esc(n.title)}</div><div class="li-sub">${esc(n.body || '')}</div></div></li>`).join('')}</ul>` : '<div class="empty">Tiada notifikasi.</div>' });
    if (ids.length) { try { await markRead(ids); render(); } catch (e) { console.warn(e); } }
  },
});

INPUTS['c-photo'] = async (v, el) => {
  const f = el.files?.[0], me = st(); if (!f || !me) return;
  try { const path = await uploadMedia('public-media', 'staff/' + me.id, f, { maxMB: 5 });
    if (S.mode === 'supabase') await rpc('coach_set_photo', { p_path: path });
    me.photo_path = path; toast('Gambar profil disimpan — dipaparkan kepada ibu bapa semasa memilih coach'); render(); }
  catch (e) { toast(friendlyError(e), true); }
};
