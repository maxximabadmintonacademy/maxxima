// v25: Portal coach — hari & masa tersedia, maklumat peribadi (bank, kecemasan), amaran akaun belum dipautkan.
import { ACTIONS } from '../registry.js';
import { S, rpc } from '../data.js';
import { esc, app, toast, openModal, fmtShort, todayISO } from '../ui.js';
import { T } from '../admin/helpers.js';
import { availForm, availFromForm, slotsText, savePrivate, privateForm, privatePatch } from '../staffpriv.js';

const me = () => T('staff').find(s => s.profile_id === S.profile.id) || (S.mode === 'demo' ? (T('staff').find(s => /alvi/i.test(s.full_name)) || T('staff')[0]) : null);

function slotAskCard(st) {
  const pending=T('slot_asks').filter(a=>a.coach_id===st.id && a.status==='asked' && a.session_id && T('class_sessions').some(s=>s.id===a.session_id && s.session_date>=todayISO())).sort((a,b)=>(a.created_at||'').localeCompare(b.created_at||''));
  if(!pending.length)return '';
  return `<div class="card card-pad mb" style="border-color:var(--warn)">
    <div style="display:flex;justify-content:space-between;gap:8px;align-items:center"><b>📩 Permintaan pengesahan slot</b><span class="badge b-warn">${pending.length} menunggu</span></div>
    <p class="muted" style="font-size:12.5px;margin:6px 0 10px">Sila jawab dalam 12 jam seperti pelan operasi Maxxima. Jawapan anda direkodkan kepada admin.</p>
    ${pending.map(a=>{
      const s=T('class_sessions').find(x=>x.id===a.session_id),c=s&&T('classes').find(x=>x.id===s.class_id),p=c&&T('programmes').find(x=>x.id===c.programme_id),v=T('venues').find(x=>x.id===(s?.venue_id||c?.venue_id));
      const dt=s?.session_date?new Date(s.session_date+'T12:00:00').toLocaleDateString('ms-MY',{weekday:'short',day:'numeric',month:'short'}):'Tarikh belum ditetapkan';
      return `<div style="border-top:1px solid var(--line);padding-top:10px;margin-top:10px">
        <b>${esc(p?.name||'Slot Maxxima')}</b><div class="muted" style="font-size:12px;margin-top:3px">${dt} · ${esc(a.start_time?.slice(0,5)||'')}–${esc(a.end_time?.slice(0,5)||'')} · ${esc(v?.name||'Venue belum ditetapkan')}</div>
        ${a.note?'<div class="muted" style="font-size:12px;margin-top:3px">'+esc(a.note)+'</div>':''}
        <div class="actions" style="margin-top:9px"><button class="btn sm primary" data-action="c-slot-ask" data-id="${a.id}|accepted">Saya boleh</button><button class="btn sm danger-o" data-action="c-slot-ask" data-id="${a.id}|declined">Tidak dapat</button></div>
      </div>`;
    }).join('')}
  </div>`;
}
export function coachExtraCards(st) {
  if (!st) return `<div class="card card-pad mb" style="border-color:var(--warn);background:var(--warn-soft,#fff8e6)"><b>Akaun belum dipautkan kepada rekod coach</b>
    <p style="font-size:13px;margin-top:6px">Jadual, pelajar dan kehadiran akan muncul selepas admin memautkan akaun ini (Admin → Tetapan → Pengguna → Edit → "Rekod staf dipautkan") dan menetapkan anda sebagai coach kelas/sesi.</p></div>`;
  const pv = T('staff_private').find(x => x.staff_id === st.id), av = st.availability || [], part = st.employment_type === 'part_time';
  const todo = [!av.length && 'hari & masa tersedia', !pv?.bank_account && 'akaun bank', !pv?.emergency_phone && 'kenalan kecemasan'].filter(Boolean);
  return `${slotAskCard(st)}${todo.length ? `<div class="hint mb" style="border-color:var(--warn)">📝 Sila lengkapkan: <b>${todo.join(', ')}</b>${part ? ' — penting untuk coach sambilan (jadual & gaji).' : '.'}</div>` : ''}
  <div class="grid g-2 mb"><div class="card card-pad"><div style="display:flex;justify-content:space-between;gap:10px;align-items:flex-start"><div><b>🗓️ Hari & masa tersedia</b>
      <div class="muted" style="font-size:12.5px;margin-top:4px">${av.length ? esc(slotsText(av)) : 'Belum diisi'}${st.max_hours_week ? ` · maks ${st.max_hours_week} jam/minggu` : ''}${st.avail_note ? '<br>' + esc(st.avail_note) : ''}${st.avail_updated_at ? `<br>Dikemas kini ${fmtShort(st.avail_updated_at.slice(0, 10))}` : ''}</div></div>
      <button class="btn sm ${av.length ? '' : 'primary'}" data-action="c-avail">${av.length ? 'Kemas kini' : 'Isi'}</button></div></div>
    <div class="card card-pad"><div style="display:flex;justify-content:space-between;gap:10px;align-items:flex-start"><div><b>🔒 Maklumat peribadi</b>
      <div class="muted" style="font-size:12.5px;margin-top:4px">${pv?.bank_account ? `${esc(pv.bank_name || 'Bank')} ····${esc(String(pv.bank_account).slice(-4))}` : 'Akaun bank belum diisi'}<br>${pv?.emergency_phone ? 'Kecemasan: ' + esc(pv.emergency_name || '') : 'Kenalan kecemasan belum diisi'}</div>
      <div class="muted" style="font-size:11.5px;margin-top:4px">Hanya anda & admin boleh lihat.</div></div>
      <button class="btn sm ${pv?.bank_account ? '' : 'primary'}" data-action="c-private">${pv ? 'Kemas kini' : 'Isi'}</button></div></div></div>`;
}

Object.assign(ACTIONS, {
  'c-slot-ask': async key => {
    const [id,status]=key.split('|');
    if(!['accepted','declined'].includes(status))return;
    const a=T('slot_asks').find(x=>x.id===id);
    if(!a||a.status!=='asked'||a.coach_id!==me()?.id)return toast('Permintaan ini sudah dijawab atau bukan milik akaun anda.',true);
    if(S.mode==='demo') { Object.assign(a,{status,responded_at:new Date().toISOString()}); }
    else await rpc('coach_respond_slot_ask',{p_ask:id,p_status:status});
    toast(status==='accepted'?'Availability disahkan. Admin akan menyemak slot.':'Anda menandakan tidak dapat. Admin akan menyemak coach alternatif.');
    app.render();
  },
  'c-avail': () => { const st = me(); if (!st) return;
    openModal({ title: 'Hari & masa tersedia', wide: true, submit: 'Simpan', body: availForm(st), onSubmit: async d => {
      const slots = availFromForm(d), max = d.max === '' ? null : Number(d.max);
      if (S.mode === 'supabase') await rpc('coach_set_availability', { p_slots: slots, p_note: d.note || '', p_max: max });
      Object.assign(st, { availability: slots, avail_note: d.note || null, max_hours_week: max, avail_updated_at: new Date().toISOString() });
      toast('Ketersediaan disimpan — admin dimaklumkan'); app.render(); } }); },
  'c-private': () => { const st = me(); if (!st) return; const pv = T('staff_private').find(x => x.staff_id === st.id);
    openModal({ title: 'Maklumat peribadi', submit: 'Simpan', body: privateForm(pv), onSubmit: async d => { await savePrivate(st.id, privatePatch(d)); toast('Disimpan'); app.render(); } }); },
});
