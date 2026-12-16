// v129: Teras slot latihan — label, kad slot dan sandaran mod demo (dikongsi portal ibu bapa, coach & admin).
import { S, rpc, setting } from './data.js';
import { esc, hm, DAYS, fmtShort, todayISO, addDays, parseISO } from './ui.js';
import { T, byId, progName, venueName, staffName } from './admin/helpers.js';
import { publicUrl } from './media.js';

export const BANDS = [['5-8', '5–8 tahun'], ['9-12', '9–12 tahun'], ['13-17', '13–17 tahun'], ['adult', 'Dewasa']];
export const bandLbl = b => (BANDS.find(x => x[0] === b) || [, ''])[1];
export const STATE = { draft: ['Draf', 'b-muted'], open: ['Dibuka', 'b-ok'], closed: ['Ditutup', 'b-warn'], confirmed: ['Court ditempah', 'b-info'] };
export const rules = () => ({ close_hours: 48, last_call_hours: 72, open_weeks: 3, ask_hours: 12, report_hours: 24, auto_last_call: false, enabled: true,
  programmes: { Foundation: { cap: 6, max: 6, min: 4 }, Performance: { cap: 4, max: 5, min: 4 }, Elite: { cap: 3, max: 4, min: 3 } }, default: { cap: 6, max: 6, min: 1 }, ...setting('slot_rules', {}) });
export const ruleOf = progId => { const r = rules(), n = progName(progId); return { ...r.default, ...(r.programmes?.[n] || {}) }; };
export const dayLbl = d => `${DAYS[parseISO(d).getDay()]}, ${fmtShort(d)}`;
export const slotWhen = x => `${dayLbl(x.date)} · ${hm(x.start)}–${hm(x.end)}`;
export const initials = n => String(n || '?').trim().split(/\s+/).filter(w => !/^(bin|binti|bt|b\.?|a\/l|a\/p|al|ap)$/i.test(w)).slice(0, 2).map(w => w[0] || '').join('').toUpperCase() || '?';
const age = (b, on) => { if (!b) return null; const x = parseISO(b), d = parseISO(on); let a = d.getFullYear() - x.getFullYear(); if (d.getMonth() < x.getMonth() || (d.getMonth() === x.getMonth() && d.getDate() < x.getDate())) a--; return a; };
/** Sama dengan public.slot_age_check: 'ok' | 'ask' | 'no' */
export function ageCheck(birth, band, on) {
  if (!band) return 'ok'; const a = age(birth, on); if (a == null) return 'ask';
  const [lo, hi] = { '5-8': [5, 8], '9-12': [9, 12], '13-17': [13, 17], adult: [18, 120] }[band] || [0, 120];
  if (a >= lo && a <= hi) return 'ok';
  if (a >= 18) return band === '13-17' ? 'ask' : 'no';
  if (band === 'adult') return a >= 16 ? 'ask' : 'no';
  return a >= lo - 2 && a <= hi + 2 ? 'ask' : 'no';
}
/** Deretan avatar anak dalam slot: gambar kecil (tidak boleh dibuka) atau huruf awal. */
export const kidDots = (list, cap) => {
  const L = list || [], n = Math.max(cap || 0, L.length);
  return `<div class="sl-kids" aria-label="${L.length}/${cap}">${L.map(k => k.t ? `<span class="sl-kid ph" style="background-image:url('${esc(publicUrl(k.t))}')" aria-hidden="true"></span>` : `<span class="sl-kid">${esc(k.i)}</span>`).join('')}${[...Array(Math.max(n - L.length, 0))].map(() => '<span class="sl-kid sl-open"></span>').join('')}</div>`;
};
export const fill = (count, cap, min) => `<div class="sl-bar" title="${count}/${cap}"><i style="width:${Math.min(100, Math.round(100 * count / Math.max(cap, 1)))}%"></i>${min ? `<b style="left:${Math.min(100, Math.round(100 * min / Math.max(cap, 1)))}%"></b>` : ''}</div>`;
export const closeAt = x => x.close_at ? new Date(x.close_at) : new Date(new Date(`${x.date}T${hm(x.start)}:00+08:00`).getTime() - rules().close_hours * 3600e3);
export const fmtWhen = dt => { const d = new Date(dt); return `${DAYS[d.getDay()]} ${d.getDate()}/${d.getMonth() + 1} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };

/* ---------------- Mod demo: kira slot daripada data tempatan ---------------- */
const enrolled = c => T('class_enrolments').filter(e => e.class_id === c.id).map(e => e.student_id);
export function demoRoster(s) {
  const c = byId('classes', s.class_id), out = new Set(s.fixed_roster || s.slot_state === 'draft' || !c ? [] : enrolled(c));
  T('attendance').filter(a => a.session_id === s.id && ['excused', 'late_cancel'].includes(a.status)).forEach(a => out.delete(a.student_id));
  T('attendance').filter(a => a.session_id === s.id && ['booked', 'present', 'late'].includes(a.status)).forEach(a => out.add(a.student_id));
  return [...out].map(id => byId('students', id)).filter(Boolean);
}
/** Simulated Admin opening; the live path uses the SQL trigger. */
export function demoReserveFixedSlot(s) {
  const c = byId('classes', s.class_id);
  if (s.fixed_roster || s.opened_at || s.status !== 'scheduled' || !c?.active ||
      byId('programmes', c.programme_id)?.kind !== 'group' ||
      parseISO(s.session_date).getDay() !== c.weekday ||
      new Date(`${s.session_date}T${hm(s.start_time || c.start_time)}:00+08:00`) <= new Date()) return;
  s.fixed_roster = true;
  const rows = S.t.attendance ||= [], usedSeats = () => rows.filter(a => a.session_id === s.id && ['booked', 'present', 'late'].includes(a.status)).length;
  for (const id of enrolled(c).sort()) {
    if (usedSeats() >= (s.cap ?? c.capacity ?? 0)) break;
    const st = byId('students', id);
    if (!st || st.status !== 'active' || st.archived_at || st.merged_into || rows.some(a => a.session_id === s.id && a.student_id === id)) continue;
    const pkg = T('student_packages').filter(p => p.student_id === id && p.programme_id === c.programme_id &&
      p.status === 'active' && p.schedule_mode !== 'flexible' && p.unit !== 'jam' && (!p.starts_on || p.starts_on <= s.session_date) && (!p.expires_on || p.expires_on >= s.session_date) &&
      Number(p.sessions_total) - Number(p.sessions_used) > rows.filter(a => a.student_package_id === p.id && a.status === 'booked').length)
      .sort((a, b) => (a.expires_on || '9999').localeCompare(b.expires_on || '9999') || (a.created_at || '').localeCompare(b.created_at || ''))[0];
    if (pkg) rows.push({ id: crypto.randomUUID(), session_id: s.id, student_id: id, session_date: s.session_date,
      status: 'booked', student_package_id: pkg.id, fixed_slot_booking: true });
  }
}
export function demoRow(s) {
  const c = byId('classes', s.class_id) || {}, roster = demoRoster(s), cap = s.cap ?? c.capacity ?? 6, r = ruleOf(c.programme_id);
  const co = s.coach_id || c.coach_id, st = byId('staff', co);
  const x = { id: s.id, class_id: s.class_id, date: s.session_date, start: hm(s.start_time || c.start_time), end: hm(s.end_time || c.end_time), programme: progName(c.programme_id), programme_id: c.programme_id,
    venue: venueName(s.venue_id || c.venue_id), venue_id: s.venue_id || c.venue_id, coach: st?.full_name || '', coach_id: co, coach_photo: st?.photo_path, age_band: s.age_band || c.age_band || null,
    cap, min: s.min_students ?? c.min_students ?? r.min, count: roster.length, seats: Math.max(cap - roster.length, 0), state: s.slot_state, kind: s.slot_kind || 'group', note: s.slot_note || c.slot_note || '',
    court: s.court, ext: !!s.parent_session_id, parent_session_id: s.parent_session_id, last_call_at: s.last_call_at, court_at: s.court_at, coach_ok: 'ok',
    waiting: T('slot_waitlist').filter(w => w.session_id === s.id && w.status === 'waiting').length,
    kids: roster.map(k => ({ i: initials(k.full_name), t: k.avatar_thumb || null })),
    students: roster.map(k => ({ id: k.id, name: k.full_name, age: age(k.birth_date, s.session_date) })),
    waitlist: T('slot_waitlist').filter(w => w.session_id === s.id && w.status === 'waiting').map(w => ({ id: w.id, student_id: w.student_id, name: byId('students', w.student_id)?.full_name || '' })),
    ask: T('slot_asks').find(a => a.session_id === s.id) || null };
  x.close_at = closeAt(x).toISOString();
  return x;
}
export const demoSlots = (from, to, states) => T('class_sessions').filter(s => s.slot_state && (!states || states.includes(s.slot_state)) && s.status === 'scheduled' && s.session_date >= from && s.session_date <= to)
  .map(demoRow).sort((a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start));

/** Senarai slot untuk ibu bapa (RPC parent_slots, atau demo). */
export async function loadParentSlots(kids, from = todayISO(), to = addDays(todayISO(), 42)) {
  if (S.mode === 'supabase') return await rpc('parent_slots', { p_from: from, p_to: to }) || [];
  return demoSlots(from, to, ['open', 'closed', 'confirmed']).map(x => ({ ...x, mine: kids.map(k => {
    const a = T('attendance').find(y => y.session_id === x.id && y.student_id === k.id && ['booked', 'present', 'late'].includes(y.status));
    const st = a ? a.status : !byId('class_sessions', x.id)?.fixed_roster && T('class_enrolments').some(e => e.class_id === x.class_id && e.student_id === k.id) ? 'enrolled'
      : T('slot_waitlist').some(w => w.session_id === x.id && w.student_id === k.id && w.status === 'waiting') ? 'waiting'
      : T('booking_requests').some(b => b.session_id === x.id && b.student_id === k.id && b.status === 'new') ? 'pending' : null;
    return { student_id: k.id, status: st, attendance_id: a?.id || null, age: ageCheck(k.birth_date, x.age_band, x.date) }; }) }));
}
