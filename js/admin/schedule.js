// Jadual Kelas (templat mingguan) dan Kehadiran (sesi bertarikh).
import { VIEWS, ACTIONS, INPUTS } from '../registry.js';
import { S, insert, update, remove } from '../data.js';
import { ic, esc, F, num, val, badge, avatar, UI, app, toast, openModal, closeModal, confirmModal, pageHead, fmtDate, hm, todayISO, addDays, parseISO, iso, fmtShort, monthKey, monthLabel, DAYS, LABEL, barColor, $, waLink } from '../ui.js';
import { T, byId, venueName, progName, staffName, studentName, progColor, enrolledIn, bookedIn, seatCount, activeEnrolledIds, classLabel, attRate, activeStudents, livePackages, pkgRemaining } from './helpers.js';
import { ageGroups, langWarn, langGap, langName, calItems, sTime, sCoach, sCourt, groupsOf, rosterOf, syncCoCoaches, coachIds, trialsOf, attendanceTrials, trialAttendanceDone, trialAttendanceRows } from './sessions.js';
import { msgTrialCancel } from './messages.js';

const WEEK = [1, 2, 3, 4, 5, 6, 0];

/** Selepas batal sesi: ingatkan admin untuk maklumkan ibu bapa pelajar trial dalam sesi itu. */
function trialCancelNotice(list) {
  openModal({ title: 'Maklumkan ibu bapa trial', cancel: 'Kemudian',
    body: `<p class="hint warn" style="margin-bottom:10px">${ic('alert', 'sm')} Ada <b>${list.length}</b> pelajar trial dalam sesi yang dibatalkan. Sistem tidak menghantar notifikasi — sila maklumkan ibu bapa melalui WhatsApp dan tukar slot trial.</p>
      <ul class="list">${list.map(t => { const l = byId('leads', t.lead_id) || {};
        const m = msgTrialCancel({ guardian: l.guardian_name, child: t.child_name || l.child_name, date: fmtDate(t.trial_date), time: t.trial_time ? hm(t.trial_time) : '', venue: venueName(t.venue_id) });
        return `<li class="list-item">${avatar(t.child_name || l.child_name || 'Trial')}<div class="li-main"><div class="li-title">${esc(t.child_name || l.child_name || 'Pelajar trial')}</div><div class="li-sub">${esc(l.guardian_name || '')}${t.status === 'requested' ? ' · belum disahkan' : ''}</div></div>
          ${l.phone ? `<a class="btn sm accent" href="${waLink(l.phone, m)}" target="_blank" rel="noopener">${ic('msg', 'sm')} WhatsApp</a>` : '<span class="muted" style="font-size:12px">tiada no. telefon</span>'}
          <button type="button" class="btn sm" data-action="trial-notified" data-id="${t.id}">Sudah dimaklumkan</button></li>`; }).join('')}</ul>
      <p class="muted" style="font-size:12.5px;margin-top:8px">Peringatan ini kekal dalam dashboard & halaman Kelas Percubaan sehingga ditanda "Sudah dimaklumkan".</p>` });
}

/* =====================================================================
   JADUAL KELAS
   ===================================================================== */
VIEWS.jadual = () => {
  const vf = UI.schedVenue || '', today = new Date().getDay();
  const t0 = todayISO(), t14 = addDays(t0, 14);
  const persNames = c => { const ids = new Set(enrolledIn(c.id).map(e => e.student_id)); T('class_sessions').filter(s => s.class_id === c.id && s.session_date >= t0 && s.session_date <= t14).forEach(s => T('attendance').filter(a => a.session_id === s.id).forEach(a => ids.add(a.student_id))); return [...ids].map(studentName); };
  const persActive = c => !c.active && byId('programmes', c.programme_id)?.kind === 'personal' && T('class_sessions').some(s => s.class_id === c.id && s.status !== 'cancelled' && s.session_date >= t0 && s.session_date <= t14);
  const classes = T('classes').filter(c => c.active && (!vf || c.venue_id === vf));
  const nextOn = wd => addDays(t0, (wd - today + 7) % 7);
  const seats = classes.reduce((t, c) => t + seatCount(c.id, nextOn(c.weekday)), 0), cap = classes.reduce((t, c) => t + c.capacity, 0);
  return `
  ${pageHead('Jadual Kelas Mingguan', `Templat kelas mingguan & slot tetap pelajar · ${classes.length} kelas seminggu. Buka sesi bertarikh untuk ibu bapa di Slot & Tempahan (had slot ikut program).`, `<a class="btn" href="#kalendar">${ic('calendar', 'sm')} Kalendar Sesi</a><button class="btn primary" data-action="class-add">${ic('plus', 'sm')} Tambah Kelas</button>`)}
  <div class="toolbar card" style="margin-bottom:14px;border-radius:var(--radius)">
    <label class="field">${ic('pin', 'sm')}<select data-on-change="sched-venue"><option value="">Semua lokasi</option>${T('venues').filter(v => v.active).map(v => `<option value="${v.id}" ${vf === v.id ? 'selected' : ''}>${esc(v.name)} — ${esc(v.area || '')}</option>`).join('')}</select></label>
    <button class="chip ${UI.showPers !== false ? 'on' : ''}" style="cursor:pointer" data-action="sched-pers">Slot personal (14 hari)</button>
    ${T('programmes').filter(p => p.active).map(p => `<span class="chip"><span style="width:10px;height:10px;border-radius:3px;background:${progColor(p.id)}"></span>${esc(p.name)}</span>`).join('')}
  </div>
  <div class="week">${WEEK.map(d => {
    // Kelas tetap ikut templat; slot personal ikut SESI SEBENAR 14 hari (hari/masa/coach selepas dipinda) — sama seperti Kalendar
    const pers = UI.showPers === false ? [] : calItems(t0, t14, { type: 'personal', ...(vf ? { venue: vf } : {}) }).filter(x => x.s && x.s.status !== 'cancelled' && !x.c.active && parseISO(x.date).getDay() === d);
    const pSeen = new Set(), pSlots = pers.filter(x => { const k = x.c.id + '|' + sTime(x.s, x.c).join('-'); if (pSeen.has(k)) return false; pSeen.add(k); return true; });
    const cs = classes.filter(c => c.active && c.weekday === d).sort((a, b) => a.start_time.localeCompare(b.start_time));
    return `<div class="day-col ${d === today ? 'today' : ''}">
      <div class="day-head"><b>${DAYS[d]}</b>${d === today ? '<span class="tag">Hari ini</span>' : `<span class="muted" style="font-size:11.5px">${cs.length} kelas</span>`}</div>
      <div class="day-body">${[...cs.map(c => ({ c, t: hm(c.start_time) })), ...pSlots.map(x => ({ c: x.c, x, t: sTime(x.s, x.c)[0] }))].sort((a, b) => a.t.localeCompare(b.t)).map(({ c, x }) => { const nd = nextOn(c.weekday), nb = bookedIn(c.id, nd).length, n = activeEnrolledIds(c.id).length + nb; if (x) { const [a, b] = sTime(x.s, x.c), dates = pers.filter(y => y.c.id === c.id && sTime(y.s, y.c).join('-') === [a, b].join('-')).map(y => fmtShort(y.date)); return `
        <button class="slot" data-action="sess-open" data-id="${x.s.id}" style="border-left-color:${progColor(c.programme_id)};border-left-style:dashed">
          <b>${a}–${b}</b>
          <div style="font-weight:600">${esc(c.title || persNames(c).join(', ') || progName(c.programme_id))}</div>
          <div class="meta">${esc(progName(c.programme_id))} · ${esc([sCoach(x.s, c), ...groupsOf(x.s.id).map(g => g.coach_id)].filter((v, i, A) => v && A.indexOf(v) === i).map(staffName).join(', ') || 'tiada coach')}</div>
          <div class="meta">${vf ? '' : esc(venueName(c.venue_id)) + ' · '}${dates.join(', ')}</div>
        </button>`; } return `
        <button class="slot" data-action="class-view" data-id="${c.id}" style="border-left-color:${progColor(c.programme_id)}">
          <b>${hm(c.start_time)}–${hm(c.end_time)}</b>
          <div style="font-weight:600">${esc(c.title || progName(c.programme_id))}</div>
          <div class="meta">${c.title ? esc(progName(c.programme_id)) + ' · ' : ''}${esc([c.coach_id, ...(c.extra_coach_ids || [])].filter(Boolean).map(staffName).join(', ') || 'tiada coach')}</div>
          ${(c.categories || []).length ? `<div class="meta">${c.categories.map(esc).join(' · ')}</div>` : ''}
          ${!c.coach_id || !c.court ? `<div class="warnline">${ic('alert', 'sm')} ${[!c.coach_id && 'tiada coach', !c.court && 'tiada court'].filter(Boolean).join(' · ')}</div>` : langGap(c.coach_id, c.venue_id).length ? `<div class="warnline">${ic('alert', 'sm')} bahasa coach</div>` : ''}
          <div class="meta">${vf ? '' : esc(venueName(c.venue_id)) + '<br>'}${esc(c.court || '')} · <span style="color:${n >= c.capacity ? 'var(--warn)' : 'inherit'};font-weight:600">${n}/${c.capacity}</span>${nb ? ` <span class="muted">(${nb} tempahan ${fmtShort(nd)})</span>` : ''}</div>
        </button>`; }).join('') || '<div class="muted" style="font-size:12px;padding:6px">Tiada kelas</div>'}</div>
    </div>`; }).join('')}</div>`;
};
INPUTS['sched-venue'] = v => { UI.schedVenue = v; app.render(); };
ACTIONS['sched-pers'] = () => { UI.showPers = UI.showPers === false; app.render(); };

const classForm = c => `<div class="form-grid">
  ${F('Lokasi', 'venue_id', { value: c?.venue_id || UI.schedVenue, req: true, opts: [['', '— Pilih —'], ...T('venues').filter(v => v.active).map(v => [v.id, v.name])] })}
  ${F('Program', 'programme_id', { value: c?.programme_id, req: true, opts: [['', '— Pilih —'], ...T('programmes').filter(p => p.active).map(p => [p.id, p.name])] })}
  ${F('Hari', 'weekday', { value: c?.weekday ?? 1, opts: WEEK.map(d => [d, DAYS[d]]) })}
  ${F('Gelanggang', 'court', { value: c?.court, ph: 'cth. Gelanggang 1' })}
  ${F('Mula', 'start_time', { type: 'time', value: hm(c?.start_time) || '16:30', req: true })}
  ${F('Tamat', 'end_time', { type: 'time', value: hm(c?.end_time) || '18:30', req: true })}
  ${F('Coach', 'coach_id', { value: c?.coach_id, opts: [['', '— Tentukan kemudian —'], ...T('staff').filter(s => s.active).map(s => [s.id, s.full_name])] })}
  <div class="f full">Coach tambahan setiap minggu <span class="muted" style="font-weight:500">(pilihan — cth. School Group 2 court, 2 coach; setiap coach dikira gaji & check in)</span><div class="langchk">${T('staff').filter(x => x.active).map(x => `<label><input type="checkbox" name="extra_coach_ids" value="${x.id}" ${(c?.extra_coach_ids || []).includes(x.id) ? 'checked' : ''}> ${esc(x.full_name)}</label>`).join('')}</div></div>
  ${F('Kapasiti', 'capacity', { type: 'number', value: c?.capacity ?? 12, min: 1, req: true })}
  <div class="f full">Kategori umur dalam sesi ini (kosong = satu kumpulan)<div class="langchk">${ageGroups().map(g => `<label><input type="checkbox" name="categories" value="${esc(g.code)}" ${(c?.categories || []).includes(g.code) ? 'checked' : ''}> ${esc(g.code)} <span class="muted">(${g.min}–${g.max})</span></label>`).join('')}</div><span class="hint">Pelajar diletakkan automatik ikut umur. Coach & court setiap kategori ditetapkan pada sesi (Kalendar Sesi).</span></div>
  ${F('Cara bil pelajar tanpa pakej', 'billing', { value: c?.billing || 'package', opts: [['package', 'Pakej (lalai)'], ['walkin', 'Walk-in setiap sesi'], ['monthly', 'Bil bulanan ikut sesi']] })}
  ${F('Kadar walk-in / coach per jam (RM)', 'rate_coach', { type: 'number', step: '0.01', min: 0, value: c?.rate_coach ?? '' })}
  ${F('Kadar court per jam (RM, personal)', 'rate_court', { type: 'number', step: '0.01', min: 0, value: c?.rate_court ?? '' })}
  <div class="full" id="clsWarn">${c?.coach_id ? langWarn(c.coach_id, c.venue_id) : ''}</div>
  ${c ? `<label class="f full" style="flex-direction:row;align-items:center;gap:8px"><input type="checkbox" name="active" value="1" ${c.active ? 'checked' : ''} style="width:auto;height:auto"> Kelas aktif (nyahtanda untuk sembunyikan tanpa padam sejarah)</label>` : ''}
</div>`;
const classPatch = (d, isEdit) => {
  if (d.end_time <= d.start_time) throw new Error('Masa tamat mesti selepas masa mula.');
  return { venue_id: d.venue_id, programme_id: d.programme_id, weekday: Number(d.weekday), start_time: d.start_time, end_time: d.end_time, court: val(d.court), coach_id: val(d.coach_id), extra_coach_ids: [].concat(d.extra_coach_ids || []).filter(x => x && x !== d.coach_id), capacity: Number(d.capacity), categories: [].concat(d.categories || []).filter(Boolean), billing: d.billing || 'package', rate_coach: num(d.rate_coach), rate_court: num(d.rate_court), ...(isEdit ? { active: d.active === '1' } : { active: true }) };
};

const bindLang = f => { const chk = () => { f.querySelector('#clsWarn').innerHTML = f.coach_id.value && f.venue_id.value ? langWarn(f.coach_id.value, f.venue_id.value) : ''; }; f.coach_id.addEventListener('change', chk); f.venue_id.addEventListener('change', chk); return f; };
Object.assign(ACTIONS, {
  'class-add': () => { const f = bindLang(openModal({ title: 'Tambah Kelas', submit: 'Tambah ke Jadual', wide: true, body: `<div id="persHint"></div>` + classForm(), onSubmit: async d => { await insert('classes', classPatch(d)); toast('Kelas ditambah · tambah pelajar dari senarai kelas'); app.render(); } }));
    /* Program personal → cadangkan wizard (jadual mingguan / tarikh pilihan + pakej + invois sekali gus) */
    const fm = document.getElementById('mform'), hint = () => { const p = byId('programmes', fm.elements.programme_id.value);
      fm.querySelector('#persHint').innerHTML = p?.kind === 'personal' ? `<div class="hint warn" style="margin-bottom:12px">Untuk kelas personal, guna <b>Sesi Personal</b> — boleh pilih setiap minggu atau tarikh sendiri, pilih pelajar & pakej, dan invois dikeluarkan sekali gus. <button type="button" class="btn sm primary" data-action="class-to-pw" style="margin-left:6px">Buka Sesi Personal</button></div>` : ''; };
    fm?.elements.programme_id.addEventListener('change', hint); return f; },
  'class-to-pw': () => { const fm = document.getElementById('mform'), E = fm?.elements; const pre = E ? { programme_id: E.programme_id.value, venue_id: E.venue_id.value, coach_id: E.coach_id.value, start: E.start_time.value, end: E.end_time.value } : {};
    closeModal(); setTimeout(() => ACTIONS['cal-personal'](pre), 60); },
  'class-edit': id => { const c0 = byId('classes', id);
    bindLang(openModal({ title: 'Edit Kelas', wide: true, body: classForm(c0) + `<p class="muted" style="font-size:12.5px;margin-top:10px">Perubahan masa, lokasi, coach & court terpakai pada semua sesi akan datang. Jika hari ditukar, sesi akan datang yang belum berlangsung dipindahkan ke hari baharu dalam minggu yang sama (rekod kehadiran ikut dipindah). Sesi yang masanya diubah secara khusus kekal dengan masa khusus itu.</p>`,
      onSubmit: async d => { const patch = classPatch(d, true), oldWd = c0.weekday, prev = { ...c0, extra_coach_ids: [...(c0.extra_coach_ids || [])] }; await update('classes', id, patch);
        let moved = 0, synced = 0;
        // Sesi akan datang yang menyalin nilai LAMA kelas (coach/masa/court) → kosongkan supaya ikut kelas (tally dengan Jadual Mingguan)
        for (const s of T('class_sessions').filter(x => x.class_id === id && x.status === 'scheduled' && x.session_date >= todayISO())) {
          const sp = {};
          if (s.coach_id && s.coach_id === prev.coach_id && patch.coach_id !== prev.coach_id) sp.coach_id = null;
          if (s.court && s.court === prev.court && patch.court !== prev.court) sp.court = null;
          if (s.start_time && hm(s.start_time) === hm(prev.start_time) && hm(s.end_time) === hm(prev.end_time) && (hm(patch.start_time) !== hm(prev.start_time) || hm(patch.end_time) !== hm(prev.end_time))) { sp.start_time = null; sp.end_time = null; }
          if (Object.keys(sp).length) { await update('class_sessions', s.id, sp); synced++; }
        }
        if (patch.weekday !== oldWd) {
          const mon = w => (w + 6) % 7, delta = mon(patch.weekday) - mon(oldWd), t0 = todayISO();
          for (const s of T('class_sessions').filter(x => x.class_id === id && x.status === 'scheduled' && x.session_date >= t0 && parseISO(x.session_date).getDay() === oldWd)) {
            const nd = addDays(s.session_date, delta); if (nd < t0 || T('class_sessions').some(x => x.class_id === id && x.session_date === nd)) continue;
            await update('class_sessions', s.id, { session_date: nd });
            for (const a of T('attendance').filter(x => x.session_id === s.id)) await update('attendance', a.id, { session_date: nd });
            moved++;
          }
        }
        if (JSON.stringify(prev.extra_coach_ids || []) !== JSON.stringify(patch.extra_coach_ids) || prev.coach_id !== patch.coach_id)
          await syncCoCoaches(T('class_sessions').filter(x => x.class_id === id && x.status === 'scheduled' && x.session_date >= todayISO()).map(x => x.id));
        toast('Kelas dikemas kini' + (moved ? ` · ${moved} sesi akan datang dipindah ke ${DAYS[patch.weekday]}` : '') + (synced ? ` · ${synced} sesi diselaraskan` : '')); app.render(); } })); },
  'class-del': id => confirmModal({ title: 'Padam kelas?', message: 'Semua sesi dan rekod kehadiran kelas ini akan turut dipadam. Pertimbangkan menyahaktifkan kelas (Edit) untuk menyimpan sejarah.', ok: 'Padam Kelas', danger: true, onOk: async () => { await remove('classes', id); toast('Kelas dipadam'); app.render(); } }),

  'class-view': id => {
    const c = byId('classes', id), roster = enrolledIn(id), ids = new Set(roster.map(e => e.student_id));
    const addable = activeStudents().filter(s => !ids.has(s.id)).sort((a, b) => a.full_name.localeCompare(b.full_name));
    /* Pelajar berkaitan kelas: lokasi kelas + program kelas (profil, program tambahan atau pakej) */
    const sv = s => new Set([s.venue_id, ...T('student_programmes').filter(x => x.student_id === s.id).map(x => x.venue_id)].filter(Boolean));
    const sp = s => new Set([s.programme_id, ...T('student_programmes').filter(x => x.student_id === s.id).map(x => x.programme_id), ...T('student_packages').filter(x => x.student_id === s.id && x.status !== 'cancelled').map(x => x.programme_id)].filter(Boolean));
    const rel = addable.filter(s => sv(s).has(c.venue_id) && sp(s).has(c.programme_id));
    setTimeout(() => { const q = document.getElementById('enrolQ'), all = document.getElementById('enrolAll'), sel = document.getElementById('enrolSel'); if (!q || !sel) return;
      const fill = () => { const t = q.value.trim().toLowerCase(), L = (all.checked ? addable : rel).filter(s => !t || s.full_name.toLowerCase().includes(t));
        sel.innerHTML = `<option value="">+ Pilih pelajar (${L.length})…</option>` + L.map(s => `<option value="${s.id}">${esc(s.full_name)}${all.checked && !rel.includes(s) ? ' · ' + esc(venueName(s.venue_id)) : ''}</option>`).join(''); if (L.length === 1 && t) sel.value = L[0].id; };
      if (!rel.length) all.checked = true; q.addEventListener('input', fill); q.addEventListener('keydown', e => { if (e.key === 'Enter') e.preventDefault(); }); all.addEventListener('change', fill); fill(); }, 30);
    openModal({
      title: esc(progName(c.programme_id)), cancel: 'Tutup', wide: true,
      body: `<div class="muted" style="margin-bottom:14px">${esc(classLabel(c))}<br>${esc(staffName(c.coach_id))}${c.court ? ' · ' + esc(c.court) : ''}</div>
      <h4 style="font-size:13.5px;margin-bottom:6px">Pelajar (${roster.length}/${c.capacity})</h4>
      <ul class="list" style="margin:0 -20px">${roster.map(e => { const s = byId('students', e.student_id); return s ? `<li class="list-item" style="padding:9px 20px">${avatar(s.full_name)}<div class="li-main"><div class="li-title">${esc(s.full_name)}</div><div class="li-sub">${esc(s.guardian_name || '')}${hasPkgFor(s.id, c) ? '' : ' <span class="badge b-warn">tiada pakej</span>'}</div></div>${hasPkgFor(s.id, c) ? '' : `<button type="button" class="btn sm" data-action="class-sell" data-id="${s.id}|${id}" title="Jual pakej & keluarkan invois">Jual pakej</button>`}<button type="button" class="btn sm" data-action="class-unenrol" data-id="${e.id}|${id}" title="Keluarkan daripada kelas">${ic('x', 'sm')}</button></li>` : ''; }).join('') || '<li class="empty">Belum ada pelajar.</li>'}</ul>
      ${(() => { const t0 = todayISO(), rows = [];
        for (let k = 0; k <= 14; k++) { const d = addDays(t0, k); if (parseISO(d).getDay() !== c.weekday) continue; const b = bookedIn(c.id, d); rows.push(`<li class="list-item" style="padding:8px 20px;align-items:flex-start"><div class="time-pill" style="min-width:64px">${fmtShort(d)}</div><div class="li-main"><div class="li-title">${b.length ? b.map(studentName).map(esc).join(', ') : '<span class="muted">Tiada tempahan</span>'}</div><div class="li-sub">${(() => { const ss = T('class_sessions').find(x => x.class_id === c.id && x.session_date === d && x.status !== 'cancelled'); return ss && (ss.fixed_roster || ss.slot_state === 'draft') ? `Slot bertarikh · ${seatCount(c.id, d)}/${ss.cap ?? c.capacity} ditempah (tetap ditempah automatik)` : `${activeEnrolledIds(c.id).length} tetap + ${b.length} tempahan = ${seatCount(c.id, d)}/${c.capacity}`; })()}</div></div></li>`); }
        return `<h4 style="font-size:13.5px;margin:16px 0 6px">Tempahan ibu bapa (14 hari)</h4><ul class="list" style="margin:0 -20px">${rows.join('') || '<li class="empty">Tiada sesi dalam 14 hari.</li>'}</ul>`; })()}
      ${roster.length < c.capacity ? `<div style="margin-top:12px"><div class="muted" style="font-size:12.5px;margin-bottom:6px">Tambah pelajar · ${rel.length} pelajar ${esc(progName(c.programme_id))} di ${esc(venueName(c.venue_id))}</div><div style="display:flex;gap:8px;flex-wrap:wrap"><input id="enrolQ" type="search" placeholder="Taip nama…" autocomplete="off" style="flex:1;min-width:140px"><label class="field grow" style="flex:2;min-width:200px"><select id="enrolSel"></select></label><button type="button" class="btn primary" data-action="class-enrol" data-id="${id}">Tambah</button></div><label class="check-row" style="margin-top:6px"><input type="checkbox" id="enrolAll"><span>Tunjuk semua pelajar aktif (${addable.length})</span></label></div>` : '<div class="badge b-warn" style="margin-top:12px">Kelas penuh</div>'}
      <div class="actions" style="margin-top:18px"><button type="button" class="btn" data-action="class-edit" data-id="${id}">${ic('edit', 'sm')} Edit kelas</button><button type="button" class="btn danger-o" data-action="class-del" data-id="${id}">${ic('trash', 'sm')} Padam</button></div>`,
    });
  },
  'class-enrol': async id => {
    const sid = $('#enrolSel')?.value; if (!sid) return toast('Pilih pelajar dahulu', true);
    const c = byId('classes', id); if (enrolledIn(id).length >= c.capacity) return toast('Kelas sudah penuh', true);
    await insert('class_enrolments', { class_id: id, student_id: sid }); toast('Pelajar ditambah'); ACTIONS['class-view'](id); app.render();
    if (!hasPkgFor(sid, c)) setTimeout(() => askPkg(sid, c), 60);
  },
  /* Jual pakej terus dari senarai pelajar kelas — program kelas dipilih automatik */
  'class-sell': key => { const [sid, cid] = key.split('|'); sellFor(sid, byId('classes', cid)); },
  'class-unenrol': async key => { const [eid, cid] = key.split('|'); await remove('class_enrolments', eid); toast('Pelajar dikeluarkan'); ACTIONS['class-view'](cid); app.render(); },
});

/* =====================================================================
   KEHADIRAN
   ===================================================================== */
const ATT_OPTS = ['present', 'late', 'absent', 'excused', 'late_cancel', 'trial'];   // trial = percuma, tidak tolak pakej
/* Baki pakej: kehadiran ini menolak 1 sesi (kecuali "Dimaafkan"). */
const pkgChip = (studentId, a) => {
  const sp = a?.student_package_id ? byId('student_packages', a.student_package_id) : livePackages(studentId)[0];
  if (!sp) return `<div class="li-sub" style="color:var(--bad)">tiada pakej aktif — sesi tidak dapat ditolak</div>`;
  const rem = pkgRemaining(sp);
  return `<div class="li-sub" style="color:${rem <= 1 ? 'var(--bad)' : ''}">baki ${rem}/${sp.sessions_total} sesi${rem <= 1 ? ' · invois pembaharuan auto' : ''}</div>`;
};

VIEWS.kehadiran = () => {
  const date = UI.attDate || todayISO();
  // Sama sumber dengan Kalendar Sesi: sesi sebenar + sesi jadual mingguan yang belum dijana; masa/coach/court ikut sesi (bukan kelas)
  const sessions = calItems(date, date).filter(x => x.c).sort((a, b) => sTime(a.s, a.c)[0].localeCompare(sTime(b.s, b.c)[0]));
  const weekdayClasses = T('classes').filter(c => c.active && c.weekday === parseISO(date).getDay());
  const dateLabel = `${DAYS[parseISO(date).getDay()]}, ${fmtDate(date)}`;

  const students = activeStudents();
  const rates = students.map(s => ({ s, r: attRate(s.id) })).filter(x => x.r != null);
  const avg = rates.length ? Math.round(rates.reduce((t, x) => t + x.r, 0) / rates.length) : 0;
  const low = rates.filter(x => x.r < 75).sort((a, b) => a.r - b.r);
  const byProg = T('programmes').filter(p => p.active).map(p => { const rs = rates.filter(x => x.s.programme_id === p.id); return [p, rs.length ? Math.round(rs.reduce((t, x) => t + x.r, 0) / rs.length) : null]; });

  return `
  ${pageHead('Kehadiran', 'Rekod kehadiran harian (coach mengisi melalui Portal Coach; admin boleh semak & betulkan).', `<button class="btn" data-action="sess-add">${ic('plus', 'sm')} Tambah Sesi</button><button class="btn primary" data-action="sess-generate">${ic('calendar', 'sm')} Jana Sesi Bulanan</button>`)}
  <div class="grid kpis" style="grid-template-columns:repeat(3,minmax(0,1fr))">
    <div class="card kpi hero"><div class="kpi-top"><span class="kpi-label">Purata Kehadiran (60 hari)</span><span class="kpi-ico">${ic('check')}</span></div><div class="kpi-val">${avg}%</div><div class="kpi-foot">${rates.length} pelajar ada rekod</div></div>
    <div class="card kpi"><div class="kpi-top"><span class="kpi-label">Perlu Susulan</span><span class="kpi-ico t-bad">${ic('alert')}</span></div><div class="kpi-val">${low.length}</div><div class="kpi-foot">pelajar di bawah 75%</div></div>
    <div class="card kpi"><div class="kpi-top"><span class="kpi-label">Sesi ${date === todayISO() ? 'Hari Ini' : 'Dipilih'}</span><span class="kpi-ico t-info">${ic('calendar')}</span></div><div class="kpi-val">${sessions.length}</div><div class="kpi-foot">${esc(dateLabel)}</div></div>
  </div>

  <div class="date-nav card card-pad mb">
    <button class="btn sm" data-action="att-day" data-id="-1">${ic('back', 'sm')}</button>
    <input type="date" value="${date}" data-on-change="att-date" class="date-input">
    <button class="btn sm" data-action="att-day" data-id="1">${ic('arrow', 'sm')}</button>
    ${date !== todayISO() ? `<button class="btn sm" data-action="att-today">Hari ini</button>` : ''}
    <span class="muted" style="margin-left:auto;font-size:13px">${esc(dateLabel)}</span>
  </div>

  ${sessions.length ? sessions.map(({ s, c }) => {
    const [t1, t2] = sTime(s, c), court = sCourt(s, c);
    const coaches = coachIds(s, c).map(staffName).join(', ') || 'tiada coach';
    const head = `<div><h3>${t1}–${t2} · ${esc(c.title || progName(c.programme_id))}</h3><div class="sub">${c.title ? esc(progName(c.programme_id)) + ' · ' : ''}${esc(venueName(c.venue_id))}${court ? ' · ' + esc(court) : ''} · ${esc(coaches)}</div></div>`;
    if (!s) return `<div class="card mb" style="border-style:dashed"><div class="card-head" style="flex-wrap:wrap">${head}
        <div class="actions"><span class="badge b-muted">belum dijana</span><button class="btn sm primary" data-action="sess-open-v" data-id="${c.id}|${date}">${ic('users', 'sm')} Buka & rekod kehadiran</button></div></div>
        <div class="att-summary muted">${enrolledIn(c.id).length} pelajar tetap · sesi dijana automatik bila dibuka</div></div>`;
    const marked = T('attendance').filter(a => a.session_id === s.id), trials = attendanceTrials(s, c);
    const roster = rosterOf(s, c).filter(Boolean).sort((a, b) => a.full_name.localeCompare(b.full_name));   // sama seperti panel sesi
    return `<div class="card mb">
      <div class="card-head" style="flex-wrap:wrap">
        ${head}
        <div class="actions">${badge(s.status === 'scheduled' ? 'scheduled' : s.status)}<button class="btn sm" data-action="sess-open" data-id="${s.id}">${ic('users', 'sm')} Panel sesi</button>
          ${s.status !== 'cancelled' ? `<button class="btn sm" data-action="att-all" data-id="${s.id}">Semua hadir</button>` : ''}
          ${s.status === 'scheduled' ? `<button class="btn sm" data-action="sess-held" data-id="${s.id}">Tandakan selesai</button>` : ''}
          ${s.status !== 'cancelled' ? `<button class="btn sm" data-action="sess-cancel" data-id="${s.id}">Batal sesi</button>` : `<button class="btn sm" data-action="sess-reopen" data-id="${s.id}">Buka semula</button>`}
        </div>
      </div>
      ${s.status === 'cancelled' ? `<div class="empty" style="padding:18px">Sesi dibatalkan${s.cancel_reason ? ': ' + esc(s.cancel_reason) : ''}.</div>` : `
      <div class="att-summary muted">${roster.filter(st => marked.some(a => a.student_id === st.id && a.status !== 'booked')).length + trialAttendanceDone(trials)}/${roster.length + trials.length} direkod${s.lesson_plan ? ' · <b style="color:var(--ink)">Pelan kelas:</b> ' + esc(s.lesson_plan) : ''}</div>
      <ul class="list">${roster.map(st => { const a = marked.find(x => x.student_id === st.id); return `<li class="list-item" style="padding:9px 20px">${avatar(st.full_name)}<div class="li-main"><div class="li-title">${esc(st.full_name)}${a?.status === 'booked' ? ' <span class="badge b-info">ditempah</span>' : ''}</div>${pkgChip(st.id, a)}${a?.parent_confirmed ? `<div class="li-sub" style="color:var(--ok)">${ic('tick', 'sm')} disahkan ibu bapa</div>` : ''}</div>
        <select class="att-select ${a ? 'a-' + a.status : ''}" data-on-change="att-set" data-key="${s.id}|${st.id}"><option value="">${a?.status === 'booked' ? 'ditempah — belum direkod' : '— belum direkod —'}</option>${ATT_OPTS.map(o => `<option value="${o}" ${a?.status === o ? 'selected' : ''}>${LABEL[o]}</option>`).join('')}</select></li>`; }).join('')}${trialAttendanceRows(trials)}${!roster.length && !trials.length ? '<li class="empty">Tiada pelajar dalam kelas ini.</li>' : ''}</ul>`}
    </div>`; }).join('') : `<div class="card empty mb">${weekdayClasses.length ? `Ada ${weekdayClasses.length} kelas dijadualkan pada hari ini tetapi sesi belum dijana.<br><button class="btn primary" style="margin-top:10px" data-action="sess-generate">Jana sesi bulan ini</button>` : 'Tiada kelas pada hari ini.'}</div>`}

  <div class="grid g-even">
    <div class="card card-pad"><h3 style="font-size:14.5px;margin-bottom:12px">Kehadiran Mengikut Program</h3>
      ${byProg.map(([p, v]) => `<div class="funnel-row"><span class="lbl">${esc(p.name)}</span><div class="track"><div class="fill" style="width:${v ?? 0}%;background:${progColor(p.id)}"></div></div><span class="v num">${v == null ? '—' : v + '%'}</span></div>`).join('')}</div>
    <div class="card"><div class="card-head"><h3>Pelajar Perlu Susulan</h3><span class="sub">Kehadiran &lt; 75%</span></div>
      <ul class="list">${low.map(({ s, r }) => `<li class="list-item">${avatar(s.full_name)}<div class="li-main"><div class="li-title">${esc(s.full_name)}</div><div class="li-sub">${esc(progName(s.programme_id))} · ${esc(s.guardian_name || '')}</div></div><b style="color:var(--bad)">${r}%</b>${s.guardian_phone ? `<a class="btn sm" target="_blank" rel="noopener" href="https://wa.me/${(s.guardian_phone || '').replace(/\D/g, '').replace(/^0/, '60')}">${ic('msg', 'sm')}</a>` : ''}</li>`).join('') || '<li class="empty">Semua pelajar melepasi 75%. 🎉</li>'}</ul></div>
  </div>`;
};

Object.assign(INPUTS, {
  'att-date': v => { if (v) { UI.attDate = v; app.render(); } },
  'att-set': async (v, el) => {
    const [sid, stid] = el.dataset.key.split('|');
    const rec = T('attendance').find(a => a.session_id === sid && a.student_id === stid);
    if (!v) { if (rec && rec.status !== 'booked') await remove('attendance', rec.id); }
    else if (rec) await update('attendance', rec.id, { status: v, marked_by: markedBy() });
    else await insert('attendance', { session_id: sid, student_id: stid, status: v, marked_by: markedBy() });
    app.render();
  },
});
const markedBy = () => (S.mode === 'demo' ? null : S.profile.id);

Object.assign(ACTIONS, {
  'att-day': n => { UI.attDate = addDays(UI.attDate || todayISO(), Number(n)); app.render(); },
  'att-today': () => { UI.attDate = todayISO(); app.render(); },
  'att-all': async sid => {
    const s = byId('class_sessions', sid);
    const ids = new Set([...enrolledIn(s.class_id).map(e => e.student_id), ...T('attendance').filter(a => a.session_id === sid && a.status === 'booked').map(a => a.student_id)]);
    for (const stid of ids) {
      const rec = T('attendance').find(a => a.session_id === sid && a.student_id === stid);
      if (!rec) await insert('attendance', { session_id: sid, student_id: stid, status: 'present', marked_by: markedBy() });
      else if (rec.status === 'booked') await update('attendance', rec.id, { status: 'present', marked_by: markedBy() });
    }
    toast('Semua pelajar yang belum direkod ditandakan hadir'); app.render();
  },
  'sess-held': async id => { await update('class_sessions', id, { status: 'held' }); toast('Sesi ditandakan selesai'); app.render(); },
  'sess-reopen': async id => { await update('class_sessions', id, { status: 'scheduled', cancel_reason: null }); app.render(); },
  'sess-cancel': id => openModal({
    title: 'Batalkan Sesi', submit: 'Batalkan Sesi',
    body: F('Sebab (cth. cuaca, gelanggang tidak tersedia)', 'reason', { full: true }),
    onSubmit: async d => {
      await update('class_sessions', id, { status: 'cancelled', cancel_reason: val(d.reason) }); toast('Sesi dibatalkan'); app.render();
      const ss = byId('class_sessions', id), c = ss && byId('classes', ss.class_id);
      const list = trialsOf(ss, c).filter(t => ['requested', 'scheduled'].includes(t.status));
      if (list.length) setTimeout(() => trialCancelNotice(list), 50);
    },
  }),
  'sess-add': () => {
    const cls = T('classes').filter(c => c.active).sort((a, b) => a.weekday - b.weekday || String(a.start_time).localeCompare(String(b.start_time)));
    openModal({ title: 'Tambah Sesi', submit: 'Tambah', body: `<div class="form-grid">
      ${F('Kelas', 'class_id', { req: true, full: true, opts: [['', '— Pilih kelas —'], ...cls.map(c => [c.id, `${DAYS[c.weekday]} ${hm(c.start_time)} · ${progName(c.programme_id)} · ${venueName(c.venue_id)}`])] })}
      ${F('Tarikh', 'session_date', { type: 'date', value: todayISO(), req: true, full: true })}
    </div><p class="muted" style="margin-top:10px;font-size:12.5px">Untuk sesi tambahan atau ganti di luar jadual biasa. Tarikh boleh pada mana-mana hari.</p>`,
      onSubmit: async d => { if (T('class_sessions').some(s => s.class_id === d.class_id && s.session_date === d.session_date)) throw new Error('Sesi untuk kelas dan tarikh ini sudah wujud.'); { const ns = await insert('class_sessions', { class_id: d.class_id, session_date: d.session_date, status: 'scheduled' }); await syncCoCoaches(ns?.id); } toast('Sesi ditambah'); app.render(); } });
  },
  'sess-generate': () => openModal({
    title: 'Jana Sesi Bulanan', submit: 'Jana Sesi',
    body: `<p class="muted" style="margin-bottom:12px">Sesi bertarikh dijana daripada jadual mingguan untuk semua kelas aktif. Sesi sedia ada tidak diganti.</p>${F('Bulan', 'month', { type: 'month', value: todayISO().slice(0, 7), req: true })}`,
    onSubmit: async d => {
      const first = parseISO(d.month + '-01'), y = first.getFullYear(), m = first.getMonth();
      const have = new Set(T('class_sessions').map(s => s.class_id + '|' + s.session_date));
      const rows = [];
      for (let day = 1; day <= new Date(y, m + 1, 0).getDate(); day++) {
        const dt = new Date(y, m, day), date = iso(dt);
        for (const c of T('classes').filter(c => c.active && c.weekday === dt.getDay())) if (!have.has(c.id + '|' + date)) rows.push({ class_id: c.id, session_date: date, status: 'scheduled' });
      }
      if (rows.length) { const made = await insert('class_sessions', rows); await syncCoCoaches([].concat(made || []).filter(x => (byId('classes', x.class_id)?.extra_coach_ids || []).length).map(x => x.id)); }
      toast(rows.length ? `${rows.length} sesi dijana untuk ${monthLabel(d.month + '-01')}` : 'Semua sesi bulan ini sudah wujud'); app.render();
    },
  }),
});

/* ---------- Pakej semasa tambah pelajar ke kelas group ---------- */
const isPersonalCls = c => byId('programmes', c?.programme_id)?.kind === 'personal';
/** Ada pakej aktif / menunggu bayaran untuk program kelas ini? (kelas personal diurus oleh wizard) */
const hasPkgFor = (sid, c) => !c || isPersonalCls(c) || livePackages(sid).some(p => !p.programme_id || p.programme_id === c.programme_id) || byId('students', sid)?.fee_exempt;
function sellFor(sid, c) { ACTIONS.sell(sid, c?.programme_id, c?.id); }
function askPkg(sid, c) {
  const s = byId('students', sid), other = livePackages(sid);
  openModal({
    title: 'Pakej untuk ' + (s?.full_name || 'pelajar'), cancel: 'Nanti',
    body: `<p style="margin-top:0">${esc(s?.full_name || '')} belum ada pakej <b>${esc(progName(c.programme_id))}</b>. Tanpa pakej, kehadiran tidak dapat ditolak dan tiada invois dikeluarkan.</p>
      ${other.length ? `<div class="hint">Pakej lain yang masih aktif: ${other.map(p => `${esc(p.name)} (baki ${pkgRemaining(p)})`).join(', ')}</div>` : ''}
      <div style="display:grid;gap:8px;margin-top:14px">
        <button type="button" class="btn primary" data-action="class-ask-sell" data-id="${sid}|${c.id}">${ic('tag', 'sm')} Jual pakej & keluarkan invois</button>
        <button type="button" class="btn" data-action="class-ask-trial">Sesi percubaan dahulu (percuma)</button>
      </div>
      <p class="muted" style="font-size:12.5px;margin-bottom:0">Trial: tanda kehadiran sebagai <b>Trial</b> — tidak tolak pakej dan tidak dibilkan. Pilih <b>Nanti</b> jika ibu bapa belum buat keputusan; pelajar ditanda "tiada pakej" dalam senarai kelas.</p>`,
  });
}
ACTIONS['class-ask-sell'] = key => { const [sid, cid] = key.split('|'); closeModal(); setTimeout(() => sellFor(sid, byId('classes', cid)), 60); };
ACTIONS['class-ask-trial'] = () => { closeModal(); toast('Baik — tanda kehadiran sebagai "Trial" pada hari sesi. Jual pakej selepas trial dari senarai kelas.'); };
/** Panggil selepas pelajar dimasukkan ke kelas dari tempat lain (cth. senarai menunggu). */
ACTIONS['class-pkg-check'] = key => { const [sid, cid] = String(key).split('|'), c = byId('classes', cid); if (c && !hasPkgFor(sid, c)) setTimeout(() => askPkg(sid, c), 60); };
