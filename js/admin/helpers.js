// Pembantu data & pengiraan khusus akademi (membaca daripada cache S.t).
import { S, setting } from '../data.js';
import { todayISO, addDays, sum, hm, parseISO, DAYS, PROG_COLORS, RM, fmtShort, badge } from '../ui.js';

export const T = n => S.t[n] || [];
export const byId = (t, id) => (id ? T(t).find(x => x.id === id) : undefined);
export const venueName = id => byId('venues', id)?.name || '—';
export const progName = id => byId('programmes', id)?.name || '—';
export const staffName = id => byId('staff', id)?.full_name || '—';
export const studentName = id => byId('students', id)?.full_name || '—';
export const activeStudents = () => T('students').filter(s => s.status === 'active');
export const progColor = id => { const i = T('programmes').findIndex(p => p.id === id); return PROG_COLORS[(i < 0 ? 0 : i) % PROG_COLORS.length]; };
export const academy = () => setting('academy', { name: 'Maxxima Badminton Academy', whatsapp: '' });
export const billing = () => setting('billing', { due_days: 7 });

/* ---- Pakej ---- */
export const CONSUMING = ['present', 'late', 'absent', 'late_cancel'];
export const pkgRemaining = sp => Math.max(Number(sp.sessions_total) - Number(sp.sessions_used || 0), 0);
/** Pakej 2025 (sejarah) tidak dipaparkan — kecuali pakej besar (≥40 sesi) yang masih ada baki. */
export const isOldPkg = sp => { const d = sp.starts_on || sp.expires_on || ''; return !!d && d < '2026-01-01' && !(Number(sp.sessions_total) >= 40 && pkgRemaining(sp) > 0); };
export const studentPackages = id => T('student_packages').filter(p => p.student_id === id);
/** Pakej aktif pelajar (yang paling awal tamat dahulu). */
/* Harga pakej ikut pelajar: harga dia sebelum ini (pakej sama) > harga pelajar lama > harga baharu */
export const pkgPriceFor = (sid, pkg) => {
  if (!pkg) return { def: '', opts: [] };
  const mine = sid ? studentPackages(sid).filter(p => p.status !== 'cancelled' && Number(p.price) > 0) : [];
  const own = mine.filter(p => p.programme_id === pkg.programme_id && Number(p.sessions_total) === Number(pkg.sessions)).sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')))[0];
  const isOld = mine.length > 0, opts = [];
  const push = (v, label, why) => { v = Number(v); if (v > 0 && !opts.some(o => o.v === v)) opts.push({ v, label, why }); };
  if (own) push(own.price, 'Harga dia sebelum ini', own.name);
  if (pkg.price_existing != null) push(pkg.price_existing, 'Pelajar lama');
  push(pkg.price, 'Pelajar baru');
  const def = own ? Number(own.price) : isOld && pkg.price_existing != null ? Number(pkg.price_existing) : Number(pkg.price);
  return { def, opts, isOld };
};
/* Susunan pakej yang sama di semua skrin: belum bayar → aktif → sejarah (terbaru di atas) */
export const pkgWhen = p => p.starts_on || p.expires_on || String(p.created_at || '').slice(0, 10);
const PK_RANK = { pending: 0, active: 1 };
export const pkgSort = (a, b) => (PK_RANK[a.status] ?? 2) - (PK_RANK[b.status] ?? 2) || String(pkgWhen(b)).localeCompare(String(pkgWhen(a)));
export const pkgIsCurrent = p => p.status === 'pending' || p.status === 'active';
/* Status pakej dalam ayat ringkas (sama dengan Profil pelajar) */
export const pkgStateParts = p => {
  const used = Number(p.sessions_used || 0), tot = Number(p.sessions_total || 0), left = pkgRemaining(p), ex = p.expires_on ? ['tamat ' + fmtShort(p.expires_on)] : [];
  if (p.status === 'pending') return ['Belum aktif', 'aktif selepas bayaran disahkan'];
  if (p.status === 'active') return [`${left} sesi berbaki (${used}/${tot})`, ...ex];
  if (p.status === 'completed') return [`Semua sesi digunakan (${used}/${tot})`, ...ex];
  if (p.status === 'expired') return [...(ex.length ? ex : ['Tamat tempoh']), ...(left > 0 ? [`${left} sesi hangus`] : [])];
  return [`${used}/${tot}`];
};
export const pkgStateText = p => pkgStateParts(p).join(' · ');
/* Setiap bahagian dalam span sendiri supaya terjemahan BM→EN/中文 tepat */
export const pkgStateHtml = p => pkgStateParts(p).map(x => `<span>${x}</span>`).join(' · ');
export const pkgBadge = p => p.status === 'pending' ? badge('pending', 'Menunggu bayaran') : p.status === 'completed' ? badge('completed', 'Sesi habis') : badge(p.status);
/* Tajuk kelas untuk paparan: slot tambahan/draf dipaparkan ikut program (+ kumpulan umur) */
export const clsTitle = (c, s) => {
  if (!c) return '';
  if (c.title && !/^slot tambahan$/i.test(c.title.trim())) return c.title;
  const band = s?.age_band || c.age_band; return progName(c.programme_id) + (band ? ` · ${band} thn` : '');
};
export const livePackages = id => studentPackages(id).filter(p => p.status === 'active').sort((a, b) => (a.expires_on || '9999').localeCompare(b.expires_on || '9999'));
export const daysLeft = sp => (sp.expires_on ? Math.round((parseISO(sp.expires_on) - parseISO(todayISO())) / 86400000) : null);
export const pkgLabel = sp => `${sp.name}${sp.schedule_mode === 'flexible' ? ' (fleksibel)' : ''}`;
export const catalogFor = programmeId => T('packages').filter(p => p.active && p.programme_id === programmeId).sort((a, b) => a.sort - b.sort || a.sessions - b.sessions);
export const pendingPayments = () => T('payments').filter(p => p.status === 'pending');
/** Kehadiran yang menolak sesi tetapi belum dipadankan dengan pakej mana-mana. */
export const unallocated = () => T('attendance').filter(a => !a.student_package_id && CONSUMING.includes(a.status));
export const lowPackages = () => T('student_packages').filter(p => p.status === 'active' && pkgRemaining(p) <= 1);
export const expiringPackages = (days = 7) => T('student_packages').filter(p => p.status === 'active' && p.expires_on && daysLeft(p) <= days);

export const creditOf = inv => sum(T('credit_notes').filter(c => c.invoice_id === inv.id), c => c.amount);
export const paidOf = inv => sum(T('payments').filter(p => p.invoice_id === inv.id && p.status === 'confirmed'), p => p.amount);
/** Baki sebenar = amaun − nota kredit − bayaran disahkan. */
export const dueOf = inv => Math.max(Math.round((Number(inv.amount) - creditOf(inv) - paidOf(inv)) * 100) / 100, 0);
/** Lebihan bayaran yang perlu dipulangkan (bayaran + kredit melebihi amaun). */
export const refundOf = inv => Math.max(Math.round((paidOf(inv) + creditOf(inv) - Number(inv.amount)) * 100) / 100, 0);
/** Status paparan: invois "issued" yang bakinya 0 (dilunaskan oleh kredit/bayaran) dianggap Dibayar / Dibatalkan walaupun pelayan belum dikemas kini. */
export const invStatus = inv => {
  if (inv.status === 'issued' && Number(inv.amount) > 0 && dueOf(inv) <= 0) return paidOf(inv) > 0 ? 'paid' : 'void';
  if (inv.status === 'paid' && Number(inv.amount) > 0 && paidOf(inv) === 0 && creditOf(inv) >= Number(inv.amount)) return 'void';   // ditanda dibayar tanpa rekod bayaran, kemudian dikreditkan penuh
  return inv.status === 'issued' && inv.due_date < todayISO() ? 'overdue' : inv.status;
};

/** Kadar kehadiran (hadir+lewat hadir) / (hadir+lewat+tidak hadir+batal lewat); dimaafkan tidak dikira. */
export function attRate(studentId, days = 60) {
  const since = addDays(todayISO(), -days);
  const rows = T('attendance').filter(a => a.student_id === studentId && a.session_date >= since && a.session_date <= todayISO() && !['excused', 'booked'].includes(a.status));
  if (!rows.length) return null;
  const ok = rows.filter(a => a.status === 'present' || a.status === 'late' || a.status === 'trial').length;
  return Math.round(ok / rows.length * 100);
}

export const classLabel = c => `${DAYS[c.weekday]} ${hm(c.start_time)}–${hm(c.end_time)} · ${progName(c.programme_id)} · ${venueName(c.venue_id)}`;
export const enrolledIn = classId => T('class_enrolments').filter(e => e.class_id === classId);
/* Tempahan fleksibel: pelajar BUKAN tetap yang ditempah/direkod pada tarikh itu (kecuali dimaafkan / batal) */
const NOT_COMING = new Set(['excused', 'late_cancel', 'cancelled']);
export const activeEnrolledIds = classId => enrolledIn(classId).map(e => e.student_id).filter(id => T('students').find(x => x.id === id)?.status === 'active');
export function bookedIn(classId, date) {
  const enr = new Set(enrolledIn(classId).map(e => e.student_id));
  const sids = new Set(T('class_sessions').filter(x => x.class_id === classId && x.session_date === date && x.status !== 'cancelled').map(x => x.id));
  return [...new Set(T('attendance').filter(a => sids.has(a.session_id) && !enr.has(a.student_id) && !NOT_COMING.has(a.status)).map(a => a.student_id))];
}
/** Bilangan pelajar sebenar untuk satu sesi (sama seperti expected_students di pelayan):
 *  sesi slot bertarikh (fixed_roster) / draf → hanya tempahan sebenar; sesi lama → pelajar tetap (kecuali yang batal) + tempahan. */
export function seatCount(classId, date) {
  const s = T('class_sessions').find(x => x.class_id === classId && x.session_date === date && x.status !== 'cancelled');
  const rows = s ? T('attendance').filter(a => a.session_id === s.id) : [];
  const coming = new Set(rows.filter(a => ['booked', 'present', 'late'].includes(a.status)).map(a => a.student_id));
  if (s && (s.fixed_roster || s.slot_state === 'draft')) return coming.size;
  const off = new Set(rows.filter(a => NOT_COMING.has(a.status)).map(a => a.student_id));
  activeEnrolledIds(classId).forEach(id => { if (!off.has(id)) coming.add(id); });
  return coming.size;
}
/** Had sebenar sesi: had slot (cap) jika ada, jika tidak had kelas. */
export const sessionCap = (classId, date) => T('class_sessions').find(x => x.class_id === classId && x.session_date === date && x.status !== 'cancelled')?.cap ?? byId('classes', classId)?.capacity ?? 0;
/** Cara latihan berkesan bagi pakej: 'fixed' | 'flexible' | 'unset' (belum dipilih).
 *  Nilai lalai 'fixed' yang belum disahkan tidak dikira — guna polisi pakej, pilihan disahkan, atau pilihan pakej sebelum (pembaharuan). */
export function pkgMode(p) {
  const pol = T('packages').find(x => x.id === p.package_id)?.mode_policy;
  if (pol === 'fixed' || pol === 'flexible') return pol;
  if (p.mode_set_at) return p.schedule_mode || 'unset';
  const prev = T('student_packages').filter(x => x.id !== p.id && x.student_id === p.student_id && x.programme_id === p.programme_id && x.mode_set_at)
    .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')))[0];
  return prev?.schedule_mode || 'unset';
}
/** Label cara latihan berkesan: Jadual Tetap / Fleksibel / Belum pilih. */
export const modeLabel = p => ({ fixed: 'Jadual Tetap', flexible: 'Fleksibel', unset: 'Belum pilih (tetap / fleksibel)' })[pkgMode(p)];
export const classHours = c => { const [a, b] = [c.start_time, c.end_time].map(t => { const [h, m] = String(t).split(':'); return +h + (+m || 0) / 60; }); return b - a; };
export function ageOf(birth) {
  if (!birth) return null;
  const b = parseISO(birth), n = new Date();
  let a = n.getFullYear() - b.getFullYear();
  if (n.getMonth() < b.getMonth() || (n.getMonth() === b.getMonth() && n.getDate() < b.getDate())) a--;
  return a;
}
export function entryLabel(e) {
  if (!e) return '—';
  const a = e.student_id ? studentName(e.student_id) : (e.player_name || '—'), p = e.partner_id ? studentName(e.partner_id) : (e.partner_name || null);
  return p ? `${a} / ${p}` : a;
}

/** Rantaian persediaan: Lokasi + Coach -> Kelas -> Pakej -> Pelajar. Setiap langkah mengira apa yang masih kurang. */
export function setupChain() {
  const venues = T('venues').filter(v => v.active), coaches = T('staff').filter(s => s.active && /jurulatih|coach/i.test(s.position || ''));
  const progs = T('programmes').filter(p => p.active), classes = T('classes').filter(c => c.active);
  const noCoach = classes.filter(c => !c.coach_id), empty = classes.filter(c => !enrolledIn(c.id).length);
  const progNoPkg = progs.filter(p => classes.some(c => c.programme_id === p.id) && !catalogFor(p.id).length);
  const progNoClass = progs.filter(p => catalogFor(p.id).length && !classes.some(c => c.programme_id === p.id));
  const studs = T('students').filter(s => s.status === 'active');
  const noPkg = studs.filter(s => !livePackages(s.id).length);
  return [
    { id: 'venue', n: 1, title: 'Lokasi', count: venues.length, unit: 'lokasi', href: 'tetapan', ok: venues.length > 0, issues: [], hint: 'Tempat latihan (gelanggang).' },
    { id: 'coach', n: 2, title: 'Coach', count: coaches.length, unit: 'coach', href: 'coach', ok: coaches.length > 0, issues: [], hint: 'Jurulatih yang akan ditetapkan pada kelas.' },
    { id: 'prog', n: 3, title: 'Program', count: progs.length, unit: 'program', href: 'tetapan', ok: progs.length > 0, issues: [], hint: 'Foundation, Performance, Elite… menyambungkan kelas dengan pakej.' },
    { id: 'class', n: 4, title: 'Kelas (lokasi + coach + hari/masa + program)', count: classes.length, unit: 'kelas', href: 'jadual', ok: classes.length > 0 && !noCoach.length, issues: [...noCoach.map(c => `Kelas ${classLabel(c)} belum ada coach`)], hint: 'Setiap kelas memilih lokasi, coach, hari, masa dan program sekali sahaja.' },
    { id: 'pkg', n: 5, title: 'Pakej (ikut program)', count: T('packages').filter(p => p.active).length, unit: 'pakej', href: 'pakej', ok: T('packages').some(p => p.active) && !progNoPkg.length, issues: [...progNoPkg.map(p => `Program ${p.name} ada kelas tetapi belum ada pakej`), ...progNoClass.map(p => `Program ${p.name} ada pakej tetapi belum ada kelas`)], hint: 'Bilangan sesi, harga dan tempoh sah. Terpakai pada semua kelas program yang sama.' },
    { id: 'student', n: 6, title: 'Pelajar → pakej → invois automatik', count: studs.length, unit: 'pelajar aktif', href: 'kemasukan', ok: studs.length > 0 && !noPkg.length, issues: noPkg.length ? [`${noPkg.length} pelajar aktif tiada pakej aktif`] : [], hint: 'Pilih pakej + kelas semasa pendaftaran. Invois pembaharuan keluar sendiri apabila baki tinggal 1 sesi.' },
  ];
}
export const setupGaps = () => setupChain().filter(s => !s.ok || s.issues.length);

/** Sesi kelas bagi trial (jika ada) — untuk kesan pembatalan. */
export const trialSession = t => t?.class_id ? T('class_sessions').find(x => x.class_id === t.class_id && x.session_date === t.trial_date) : null;
/** Trial (permintaan / disahkan) yang sesinya dibatalkan dan ibu bapa belum dimaklumkan. */
export const trialsToNotify = () => T('trials').filter(t => ['requested', 'scheduled'].includes(t.status) && !t.cancel_notified_at && t.trial_date >= todayISO() && trialSession(t)?.status === 'cancelled');

/** Senarai tugasan yang memerlukan tindakan admin (dashboard + loceng). */
export const EXTRA_TASKS = [];
export function tasks() {
  const out = [];
  const add = (n, icon, tone, text, href) => { if (n > 0) out.push({ n, icon, tone, text: text.replace('{n}', n), href }); };
  EXTRA_TASKS.forEach(f => { try { f(add); } catch (e) { console.warn(e); } });
  add(T('leads').filter(l => l.status === 'new').length, 'target', 't-info', '{n} lead baharu belum dihubungi', 'leads');
  add(trialsToNotify().length, 'alert', 't-bad', '{n} trial dalam kelas yang dibatalkan — maklumkan ibu bapa', 'trial');
  add(T('trials').filter(t => t.status === 'requested').length, 'flag', 't-warn', '{n} permintaan trial — sahkan & masukkan ke slot', 'trial');
  add(T('trials').filter(t => t.status === 'scheduled' && t.trial_date < todayISO()).length, 'flag', 't-warn', '{n} trial sudah lepas — rekod keputusan', 'trial');
  add(T('students').filter(s => s.status === 'pending').length, 'userplus', 't-warn', '{n} permohonan menunggu semakan', 'kemasukan');
  add(T('students').filter(s => s.status === 'awaiting_payment').length, 'wallet', 't-info', '{n} pelajar menunggu pengesahan bayaran', 'kemasukan');
  add(pendingPayments().length, 'wallet', 't-warn', '{n} bayaran ibu bapa menunggu pengesahan', 'yuran');
  add(T('invoices').filter(i => invStatus(i) === 'overdue').length, 'alert', 't-bad', '{n} invois lewat dibayar', 'yuran');
  add(T('student_packages').filter(sp => sp.status === 'active' && T('invoices').find(i => i.id === sp.invoice_id)?.status === 'issued').length, 'wallet', 't-warn', '{n} pakej aktif dengan bayaran separa (invois keluarga)', 'pakej');
  add(lowPackages().length, 'tag', 't-info', '{n} pakej tinggal 1 sesi atau kurang (invois pembaharuan auto)', 'pakej');
  add(expiringPackages().length, 'clock', 't-warn', '{n} pakej akan tamat tempoh dalam 7 hari', 'pakej');
  add(unallocated().length, 'alert', 't-bad', '{n} kehadiran belum dipadankan dengan pakej', 'pakej');
  add(T('leave_requests').filter(l => l.status === 'pending').length, 'briefcase', 't-purple', '{n} permohonan cuti menunggu kelulusan', 'hr');
  add(T('tournaments').filter(t => t.status === 'open' && t.registration_deadline && t.registration_deadline <= addDays(todayISO(), 7)).length, 'trophy', 't-warn', '{n} kejohanan hampir tutup pendaftaran', 'kejohanan');
  return out;
}

export { RM };
