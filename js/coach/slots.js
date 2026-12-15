// v129: Portal coach — jawab permintaan sesi sambungan, laporan selepas sesi (fokus + nota & media setiap pelajar),
// cuti / masa tambahan ikut tarikh, dan purata penilaian ibu bapa.
import { ACTIONS } from '../registry.js';
import { S, rpc, insert, remove, refresh } from '../data.js';
import { esc, F, app, toast, openModal, confirmModal, hm, todayISO, addDays } from '../ui.js';
import { T, byId, progName, venueName } from '../admin/helpers.js';
import { uploadMedia } from '../media.js';
import { dayLbl } from '../slots-core.js';

const render = () => app.render();
const meStaff = () => T('staff').find(s => s.profile_id === S.profile?.id) || (S.mode === 'demo' ? (T('staff').find(s => /alvi/i.test(s.full_name)) || T('staff')[0]) : null);
const sLbl = sid => { const s = byId('class_sessions', sid), c = s && byId('classes', s.class_id); if (!s || !c) return '';
  return `${dayLbl(s.session_date)} · ${hm(s.start_time || c.start_time)}–${hm(s.end_time || c.end_time)} · ${progName(c.programme_id)} · ${venueName(s.venue_id || c.venue_id)}`; };

/* ---------- Permintaan sesi sambungan ---------- */
export function askCard() {
  const me = meStaff(); if (!me) return '';
  const L = T('slot_asks').filter(a => a.coach_id === me.id && a.status === 'asked'), P = T('slot_asks').filter(a => a.coach_id === me.id && a.status === 'accepted');
  if (!L.length && !P.length) return '';
  if (!L.length) return `<div class="card card-pad mb"><b>Sesi sambungan</b>${P.map(a => `<div class="li-sub" style="margin-top:6px">${esc(sLbl(a.session_id))} → ${hm(a.start_time)}–${hm(a.end_time)} · <span class="badge b-warn">Jawapan dihantar — belum disahkan admin</span></div>`).join('')}</div>`;
  return `<div class="card mb sl-ask"><div class="card-head"><div><h3><span aria-hidden="true">🏸</span> <span>Slot hampir penuh — boleh sambung?</span></h3><div class="sub">Ibu bapa masih mahu tempat. Jika anda boleh ajar sesi sambungan, admin akan tempah court & buka slot.</div></div></div>
    ${L.map(a => `<div class="card-pad" style="border-top:1px solid var(--line)"><div style="font-size:13.5px">${esc(sLbl(a.session_id))}</div>
      <div style="margin:6px 0 10px"><b><span>Sesi sambungan</span>: ${hm(a.start_time)}–${hm(a.end_time)}</b></div>
      <div class="actions"><button class="btn sm primary" data-action="c-ask" data-id="${a.id}|1">✓ Boleh</button><button class="btn sm" data-action="c-ask" data-id="${a.id}|0">Tak boleh</button></div></div>`).join('')}</div>`;
}
ACTIONS['c-ask'] = key => { const [id, yes] = key.split('|');
  openModal({ title: yes === '1' ? 'Sahkan boleh ajar sesi sambungan' : 'Tidak dapat sambung', submit: 'Hantar', body: F('Catatan untuk admin (pilihan)', 'note', { type: 'textarea', full: true, ph: yes === '1' ? 'cth. boleh sampai 1pm sahaja' : 'cth. ada kelas lain' }),
    onSubmit: async d => {
      if (S.mode === 'supabase') { await rpc('coach_slot_ask_reply', { p_ask: id, p_yes: yes === '1', p_note: d.note || null }); await refresh(['slot_asks']); }
      else { const a = byId('slot_asks', id); if (a) { a.status = yes === '1' ? 'accepted' : 'declined'; a.note = d.note || null; } }
      toast(yes === '1' ? 'Jawapan dihantar. Sesi belum disahkan oleh admin — anda akan dimaklumkan bila court ditempah.' : 'Jawapan dihantar kepada admin.'); render(); } }); };

/* ---------- Laporan sesi: setiap coach (utama / kumpulan) isi laporan untuk pelajar kumpulan sendiri ---------- */
const presentOf = sid => T('attendance').filter(a => a.session_id === sid && ['present', 'late'].includes(a.status));
const mainCoach = s => { const c = byId('classes', s.class_id); return s.coach_id || c?.coach_id; };
const involved = (s, me) => mainCoach(s) === me.id || T('session_groups').some(g => g.session_id === s.id && g.coach_id === me.id);
/** Pelajar hadir dalam kumpulan coach ini. Coach utama juga ambil kumpulan tanpa coach & pelajar tanpa kumpulan. */
function myPresent(s, me) {
  const gs = T('session_groups').filter(g => g.session_id === s.id), all = presentOf(s.id);
  if (!gs.length) return mainCoach(s) === me.id ? all : [];
  const mine = new Set(gs.filter(g => g.coach_id === me.id || (!g.coach_id && mainCoach(s) === me.id)).map(g => g.category)), known = new Set(gs.map(g => g.category));
  return all.filter(a => mine.has(a.category) || (mainCoach(s) === me.id && (!a.category || !known.has(a.category))));
}
const myReport = (sid, me) => T('session_reports').find(r => r.session_id === sid && r.staff_id === me.id);
export function reportTodo() {
  const me = meStaff(); if (!me) return '';
  const from = addDays(todayISO(), -7), today = todayISO(), now = new Date();
  const L = T('class_sessions').filter(s => { if (s.session_date < from || s.session_date > today || s.status === 'cancelled') return false;
      const c = byId('classes', s.class_id); if (!c || !involved(s, me)) return false;
      if (s.session_date === today && new Date(`${s.session_date}T${hm(s.end_time || c.end_time)}:00`) > now) return false;
      return myPresent(s, me).length && !myReport(s.id, me); })
    .sort((a, b) => b.session_date.localeCompare(a.session_date));
  if (!L.length) return '';
  return `<div class="card mb"><div class="card-head"><div><h3><span aria-hidden="true">📝</span> <span>Laporan sesi belum diisi</span></h3><div class="sub">Isi dalam 24 jam: fokus latihan, nota ringkas setiap pelajar, gambar/video jika ada. Ibu bapa akan menerimanya.</div></div></div>
    <ul class="list">${L.map(s => `<li class="list-item"><div class="li-main"><div class="li-title">${esc(sLbl(s.id))}</div><div class="li-sub">${myPresent(s, me).length} pelajar hadir</div></div><button class="btn sm primary" data-action="c-report" data-id="${s.id}">Isi laporan</button></li>`).join('')}</ul></div>`;
}
ACTIONS['c-report'] = sid => {
  const me = meStaff(), s = byId('class_sessions', sid); if (!me || !s) return;
  const rep = myReport(sid, me), studs = myPresent(s, me).map(a => byId('students', a.student_id)).filter(Boolean);
  const noteOf = id => T('session_notes').find(n => n.session_id === sid && n.student_id === id);
  openModal({ title: 'Laporan sesi', submit: 'Simpan & hantar', wide: true, body: `<p class="muted" style="font-size:13px;margin-bottom:10px">${esc(sLbl(sid))}</p>
    ${F('Fokus latihan hari ini', 'focus', { type: 'textarea', req: true, full: true, value: rep?.focus || '', ph: 'cth. Footwork 6 penjuru, pukulan clear, permainan beregu' })}
    <div class="rep-list">${studs.map(k => `<div class="rep-k"><b>${esc(k.full_name)}</b>
      <textarea name="n_${k.id}" placeholder="Nota ringkas: apa yang bagus, apa perlu baiki">${esc(noteOf(k.id)?.note || '')}</textarea>
      <label class="btn sm" style="cursor:pointer">📷 Gambar / video<input type="file" name="m_${k.id}" accept="image/*,video/*" multiple style="display:none" onchange="this.parentNode.querySelector('i').textContent=this.files.length?' ('+this.files.length+')':''"><i></i></label></div>`).join('') || '<div class="muted">Tiada pelajar ditanda hadir.</div>'}</div>`,
    onSubmit: async (d, f) => {
      const now = new Date().toISOString();
      const repRow = { session_id: sid, staff_id: me.id, focus: d.focus, updated_at: now };
      const notes = [];
      for (const k of studs) {
        const files = [...(f.querySelector(`[name="m_${k.id}"]`)?.files || [])], media = [...(noteOf(k.id)?.media || [])];
        for (const file of files) { const path = await uploadMedia('progress-media', k.id, file, { maxMB: 50 }); if (path) media.push({ path, type: file.type }); }
        const note = (d['n_' + k.id] || '').trim();
        if (note || media.length) notes.push({ session_id: sid, student_id: k.id, staff_id: me.id, note: note || null, media, updated_at: now });
      }
      if (S.mode === 'supabase') {
        // satu transaksi: fokus + semua nota disimpan bersama, atau tiada langsung (borang kekal terbuka jika gagal)
        await rpc('coach_save_report', { p_session: sid, p_focus: d.focus, p_notes: notes.map(n => ({ student_id: n.student_id, note: n.note, media: n.media })) });
        await refresh(['session_reports', 'session_notes']);
      } else {
        const L = (S.t.session_reports ||= []), i = L.findIndex(x => x.session_id === sid && x.staff_id === me.id); if (i >= 0) Object.assign(L[i], repRow); else L.push({ id: crypto.randomUUID(), ...repRow });
        const N = (S.t.session_notes ||= []); notes.forEach(n => { const j = N.findIndex(x => x.session_id === sid && x.student_id === n.student_id); if (j >= 0) Object.assign(N[j], n); else N.push({ id: crypto.randomUUID(), ...n }); });
      }
      toast(notes.length ? 'Laporan lengkap disimpan — ibu bapa dimaklumkan.' : 'Laporan disimpan (tiada nota pelajar).'); render();
    } });
};

/* ---------- Cuti / masa tambahan ikut tarikh ---------- */
export function availDatesCard() {
  const me = meStaff(); if (!me) return '';
  const L = T('staff_avail_dates').filter(x => x.staff_id === me.id && x.on_date >= todayISO()).sort((a, b) => a.on_date.localeCompare(b.on_date));
  return `<div class="card mb"><div class="card-head"><div><h3>Cuti & masa tambahan (ikut tarikh)</h3><div class="sub">Admin buka slot berdasarkan ketersediaan anda. Tandakan tarikh cuti atau masa tambahan di sini.</div></div><button class="btn sm primary" data-action="c-avd-add">+ Tambah</button></div>
    <ul class="list">${L.map(x => `<li class="list-item"><div class="li-main"><div class="li-title">${dayLbl(x.on_date)} <span class="badge ${x.kind === 'off' ? 'b-bad' : 'b-ok'}">${x.kind === 'off' ? 'Cuti / tidak tersedia' : 'Masa tambahan'}</span></div>
      <div class="li-sub">${x.from_time ? hm(x.from_time) + '–' + hm(x.to_time) : 'Sepanjang hari'}${x.note ? ' · ' + esc(x.note) : ''}</div></div><button class="btn sm danger-o" data-action="c-avd-del" data-id="${x.id}">Padam</button></li>`).join('') || '<li class="empty">Tiada tarikh khas. Ketersediaan mingguan anda digunakan.</li>'}</ul></div>`;
}
ACTIONS['c-avd-add'] = () => { const me = meStaff(); if (!me) return;
  openModal({ title: 'Tambah tarikh khas', submit: 'Simpan', body: `<div class="form-grid">${F('Tarikh', 'on_date', { type: 'date', req: true, min: todayISO() })}${F('Jenis', 'kind', { opts: [['off', 'Cuti / tidak tersedia'], ['extra', 'Masa tambahan (boleh ajar)']] })}
    ${F('Dari (kosong = sepanjang hari)', 'from_time', { type: 'time' })}${F('Hingga', 'to_time', { type: 'time' })}${F('Catatan', 'note', { full: true, ph: 'cth. balik kampung / boleh ganti' })}</div>`,
    onSubmit: async d => { if ((d.from_time && !d.to_time) || (!d.from_time && d.to_time)) { toast('Isi kedua-dua masa atau biar kosong.', true); return false; }
      if (d.from_time && d.from_time >= d.to_time) { toast('Masa tamat mesti selepas masa mula.', true); return false; }
      if (d.kind === 'extra' && !d.from_time) { toast('Masa tambahan perlu masa mula & tamat.', true); return false; }
      await insert('staff_avail_dates', { staff_id: me.id, on_date: d.on_date, kind: d.kind, from_time: d.from_time || null, to_time: d.to_time || null, note: d.note || null });
      const busy = d.kind === 'off' ? T('class_sessions').filter(s => s.session_date === d.on_date && s.status !== 'cancelled' && involved(s, me)).length : 0;
      if (d.kind === 'off') setTimeout(() => openModal({ title: 'Cuti disimpan', cancel: 'Faham', body: `<p style="font-size:14px">${busy ? `<b>${busy} sesi</b> pada tarikh ini masih ditugaskan kepada anda.` : 'Tarikh cuti disimpan.'} Sesi yang sudah ditugaskan <b>belum berubah</b>. Admin telah dimaklumkan — hubungi admin jika perlu pengganti.</p><p class="muted" style="font-size:13px;margin-top:8px">Slot baharu tidak akan dibuka untuk anda pada masa ini.</p>` }), 60);
      else toast('Masa tambahan disimpan — admin boleh buka slot untuk anda.');
      render(); return true; } }); };
ACTIONS['c-avd-del'] = id => confirmModal({ title: 'Padam tarikh ini?', message: 'Tarikh khas ini akan dipadam.', ok: 'Padam', danger: true, onOk: async () => { await remove('staff_avail_dates', id); render(); } });

/* ---------- Purata penilaian ---------- */
export function ratingLine() {
  const me = meStaff(); if (!me) return '';
  if (S.cRating === undefined) { S.cRating = null; (S.mode === 'supabase' ? rpc('coach_ratings') : Promise.resolve([])).then(r => { S.cRating = (r || []).find(x => x.coach_id === me.id) || { rating: null, n: 0 }; render(); }).catch(() => { S.cRating = { rating: null, n: 0 }; }); }
  const r = S.cRating; if (!r || !r.n) return '';
  return `<div class="card card-pad mb" style="display:flex;justify-content:space-between;align-items:center;gap:10px"><div><b>Penilaian ibu bapa</b><div class="muted" style="font-size:12.5px">Purata daripada ibu bapa yang anaknya hadir. Komen dipaparkan selepas disemak admin.</div></div><b style="font-size:22px;color:#f5b301">★ ${Number(r.rating).toFixed(1)}<small class="muted" style="font-size:12px"> (${r.n})</small></b></div>`;
}
