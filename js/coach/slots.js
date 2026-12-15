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
  const L = T('slot_asks').filter(a => a.coach_id === me.id && a.status === 'asked');
  if (!L.length) return '';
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
      toast(yes === '1' ? 'Terima kasih! Admin akan tempah court & buka slot.' : 'Admin dimaklumkan.'); render(); } }); };

/* ---------- Laporan sesi ---------- */
const presentOf = sid => T('attendance').filter(a => a.session_id === sid && ['present', 'late'].includes(a.status));
export function reportTodo() {
  const me = meStaff(); if (!me) return '';
  const from = addDays(todayISO(), -7), today = todayISO(), now = new Date();
  const L = T('class_sessions').filter(s => { if (s.session_date < from || s.session_date > today || s.status === 'cancelled') return false;
      const c = byId('classes', s.class_id); if (!c || (s.coach_id || c.coach_id) !== me.id) return false;
      if (s.session_date === today && new Date(`${s.session_date}T${hm(s.end_time || c.end_time)}:00`) > now) return false;
      return presentOf(s.id).length && !T('session_reports').some(r => r.session_id === s.id); })
    .sort((a, b) => b.session_date.localeCompare(a.session_date));
  if (!L.length) return '';
  return `<div class="card mb"><div class="card-head"><div><h3><span aria-hidden="true">📝</span> <span>Laporan sesi belum diisi</span></h3><div class="sub">Isi dalam 24 jam: fokus latihan, nota ringkas setiap pelajar, gambar/video jika ada. Ibu bapa akan menerimanya.</div></div></div>
    <ul class="list">${L.map(s => `<li class="list-item"><div class="li-main"><div class="li-title">${esc(sLbl(s.id))}</div><div class="li-sub">${presentOf(s.id).length} pelajar hadir</div></div><button class="btn sm primary" data-action="c-report" data-id="${s.id}">Isi laporan</button></li>`).join('')}</ul></div>`;
}
ACTIONS['c-report'] = sid => {
  const me = meStaff(), rep = T('session_reports').find(r => r.session_id === sid), studs = presentOf(sid).map(a => byId('students', a.student_id)).filter(Boolean);
  const noteOf = id => T('session_notes').find(n => n.session_id === sid && n.student_id === id);
  openModal({ title: 'Laporan sesi', submit: 'Simpan & hantar', wide: true, body: `<p class="muted" style="font-size:13px;margin-bottom:10px">${esc(sLbl(sid))}</p>
    ${F('Fokus latihan hari ini', 'focus', { type: 'textarea', req: true, full: true, value: rep?.focus || '', ph: 'cth. Footwork 6 penjuru, pukulan clear, permainan beregu' })}
    <div class="rep-list">${studs.map(k => `<div class="rep-k"><b>${esc(k.full_name)}</b>
      <textarea name="n_${k.id}" placeholder="Nota ringkas: apa yang bagus, apa perlu baiki">${esc(noteOf(k.id)?.note || '')}</textarea>
      <label class="btn sm" style="cursor:pointer">📷 Gambar / video<input type="file" name="m_${k.id}" accept="image/*,video/*" multiple style="display:none" onchange="this.parentNode.querySelector('i').textContent=this.files.length?' ('+this.files.length+')':''"><i></i></label></div>`).join('') || '<div class="muted">Tiada pelajar ditanda hadir.</div>'}</div>`,
    onSubmit: async (d, f) => {
      const now = new Date().toISOString();
      const repRow = { session_id: sid, staff_id: me?.id || null, focus: d.focus, updated_at: now };
      const notes = [];
      for (const k of studs) {
        const files = [...(f.querySelector(`[name="m_${k.id}"]`)?.files || [])], media = [...(noteOf(k.id)?.media || [])];
        for (const file of files) { const path = await uploadMedia('progress-media', k.id, file, { maxMB: 50 }); if (path) media.push({ path, type: file.type }); }
        const note = (d['n_' + k.id] || '').trim();
        if (note || media.length) notes.push({ session_id: sid, student_id: k.id, staff_id: me?.id || null, note: note || null, media, updated_at: now });
      }
      if (S.mode === 'supabase') {
        const r1 = await S.client.from('session_reports').upsert(repRow, { onConflict: 'session_id' }); if (r1.error) throw r1.error;
        if (notes.length) { const r2 = await S.client.from('session_notes').upsert(notes, { onConflict: 'session_id,student_id' }); if (r2.error) throw r2.error; }
        await refresh(['session_reports', 'session_notes']);
      } else {
        const L = (S.t.session_reports ||= []), i = L.findIndex(x => x.session_id === sid); if (i >= 0) Object.assign(L[i], repRow); else L.push({ id: crypto.randomUUID(), ...repRow });
        const N = (S.t.session_notes ||= []); notes.forEach(n => { const j = N.findIndex(x => x.session_id === sid && x.student_id === n.student_id); if (j >= 0) Object.assign(N[j], n); else N.push({ id: crypto.randomUUID(), ...n }); });
      }
      toast('Laporan disimpan — ibu bapa dimaklumkan.'); render();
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
      toast('Disimpan'); render(); } }); };
ACTIONS['c-avd-del'] = id => confirmModal({ title: 'Padam tarikh ini?', message: 'Tarikh khas ini akan dipadam.', ok: 'Padam', danger: true, onOk: async () => { await remove('staff_avail_dates', id); render(); } });

/* ---------- Purata penilaian ---------- */
export function ratingLine() {
  const me = meStaff(); if (!me) return '';
  if (S.cRating === undefined) { S.cRating = null; (S.mode === 'supabase' ? rpc('coach_ratings') : Promise.resolve([])).then(r => { S.cRating = (r || []).find(x => x.coach_id === me.id) || { rating: null, n: 0 }; render(); }).catch(() => { S.cRating = { rating: null, n: 0 }; }); }
  const r = S.cRating; if (!r || !r.n) return '';
  return `<div class="card card-pad mb" style="display:flex;justify-content:space-between;align-items:center;gap:10px"><div><b>Penilaian ibu bapa</b><div class="muted" style="font-size:12.5px">Purata daripada ibu bapa yang anaknya hadir. Komen dipaparkan selepas disemak admin.</div></div><b style="font-size:22px;color:#f5b301">★ ${Number(r.rating).toFixed(1)}<small class="muted" style="font-size:12px"> (${r.n})</small></b></div>`;
}
