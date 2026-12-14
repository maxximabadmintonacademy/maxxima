// Aliran slot & tempahan berperingkat berasaskan pelan operasi Maxxima (12 Dis 2026).
// Tiada mesej dihantar kepada ibu bapa atau coach dari modul ini. Rekod status sahaja;
// integrasi notifikasi/portal coach memerlukan aliran kelulusan berasingan.
import { VIEWS, ACTIONS } from '../registry.js';
import { S, insert, update } from '../data.js';
import { ic, esc, F, val, app, toast, openModal, confirmModal, pageHead, hm, todayISO, addDays, fmtDate } from '../ui.js';
import { T, byId, venueName, progName, staffName, activeEnrolledIds } from './helpers.js';

const RULES = {
  foundation: { cap: 6, min: 4, trigger: 5, max: 6, label: 'Foundation' },
  performance: { cap: 4, min: 4, trigger: 3, max: 5, label: 'Performance' },
  elite: { cap: 3, min: 3, trigger: 2, max: 4, label: 'Elite' },
};
const AGE = [['5-8','5–8 tahun'],['9-12','9–12 tahun'],['13-17','13–17 tahun'],['adult','Dewasa']];
const STATE = { legacy:['Sedia ada','b-muted'], draft:['Draf','b-warn'], open:['Dibuka','b-ok'], closed:['Ditutup T−48','b-info'], confirmed:['Court ditempah','b-ok'] };
const ASK = { asked:['Menunggu jawapan','b-warn'], accepted:['Coach setuju','b-ok'], declined:['Coach tidak dapat','b-bad'], opened:['Sesi dibuka','b-info'], dismissed:['Ditutup','b-muted'] };
const TAB = [['slots','Slot & tindakan'],['asks','Jawapan coach'],['courts','Court perlu ditempah'],['conflicts','Konflik jadual'],['attendance','Kehadiran & check-in'],['waitlist','Waitlist'],['availability','Availability coach'],['notifications','Notifikasi'],['rules','Polisi']];
// Read-only reconciliation window: previous 7 days through next 21 days; never auto-mark absent.
// Unconfirmed booking requests are intentionally excluded from expected attendance.
const attendanceAuditItems=()=>T('class_sessions').filter(s=>s.status!=='cancelled'&&s.session_date>=addDays(todayISO(),-7)&&s.session_date<=addDays(todayISO(),21)).map(s=>({s,c:sessionClass(s)})).filter(x=>x.c&&byId('programmes',x.c.programme_id)?.kind!=='personal').sort((a,b)=>(a.s.session_date+' '+timeOf(a.s,a.c)[0]).localeCompare(b.s.session_date+' '+timeOf(b.s,b.c)[0]));
function attendanceAudit(s,c){
  const due=Date.now()>=stamp(s).getTime()+10*60*1000;
  const studentSet=new Set(activeEnrolledIds(c.id));
  T('attendance').filter(a=>a.session_id===s.id&&a.status==='booked'&&byId('students',a.student_id)?.status==='active').forEach(a=>studentSet.add(a.student_id));
  T('booking_requests').filter(b=>b.session_id===s.id&&b.status==='accepted'&&byId('students',b.student_id)?.status==='active').forEach(b=>studentSet.add(b.student_id));
  const students=[...studentSet],records=T('attendance').filter(a=>a.session_id===s.id);
  const missingStudents=due?students.filter(id=>!records.some(a=>a.student_id===id&&a.status!=='booked')):[];
  const coaches=new Set([coachOf(s,c),...(c.extra_coach_ids||[]),...T('session_groups').filter(g=>g.session_id===s.id&&g.coach_id).map(g=>g.coach_id),...T('session_assignments').filter(a=>a.session_id===s.id&&a.status==='accepted').map(a=>a.staff_id)].filter(Boolean));
  const checkins=T('coach_checkins').filter(x=>(x.session_id===s.id||(!x.session_id&&x.class_id===c.id&&x.session_date===s.session_date))&&x.kind==='in');
  const missingCoaches=due?[...coaches].filter(id=>!checkins.some(x=>x.staff_id===id)):[];
  return {due,students,records,missingStudents,coaches:[...coaches],checkins,missingCoaches};
}
function showAttendanceAudit(s,c){
  const a=attendanceAudit(s,c),names=ids=>ids.map(id=>esc(byId('students',id)?.full_name||'Pelajar tidak ditemui')).join(', ')||'Tiada';
  const coaches=ids=>ids.map(id=>esc(staffName(id))).join(', ')||'Tiada';
  const body=!a.due?'<div class="hint">Sesi belum mencapai masa semakan. Check-in coach dijangka sebelum/ketika sesi mengikut SOP.</div>':
    '<div class="grid g-2"><div class="card card-pad"><b>'+a.records.filter(x=>x.status!=='booked').length+'/'+a.students.length+'</b><div class="muted">Rekod pelajar selesai</div></div><div class="card card-pad"><b>'+a.checkins.length+'/'+a.coaches.length+'</b><div class="muted">Check-in coach</div></div></div>'+
    '<h4>Pelajar belum direkod ('+a.missingStudents.length+')</h4><p>'+names(a.missingStudents)+'</p><h4>Coach belum check-in ('+a.missingCoaches.length+')</h4><p>'+coaches(a.missingCoaches)+'</p><p class="hint">Status booked ialah tempahan, bukan bukti kehadiran. Sistem tidak menukar rekod kepada absent secara automatik.</p>';
  openModal({title:'Semakan sesi · '+fmtDate(s.session_date),cancel:'Tutup',body:'<p><b>'+esc(progName(c.programme_id))+'</b> · '+hm(timeOf(s,c)[0])+'–'+hm(timeOf(s,c)[1])+' · '+esc(venueName(venueOf(s,c)))+'</p>'+body});
}
const attendanceRows=items=>items.map(({s,c})=>{const a=attendanceAudit(s,c),missing=a.missingStudents.length+a.missingCoaches.length,label=!a.due?'Belum perlu semak':missing?'Tindakan diperlukan':'Lengkap';return '<div class="list-item"><div class="li-main"><b>'+esc(progName(c.programme_id))+' · '+fmtDate(s.session_date)+'</b><div class="li-sub">'+hm(timeOf(s,c)[0])+'–'+hm(timeOf(s,c)[1])+' · '+esc(venueName(venueOf(s,c)))+' · '+a.missingStudents.length+' pelajar belum direkod · '+a.missingCoaches.length+' coach belum check-in</div></div><span class="badge '+(missing?'b-warn':a.due?'b-ok':'b-muted')+'">'+label+'</span><button class="btn sm" data-action="sb-attendance-check" data-id="'+s.id+'">Semak</button></div>';}).join('')||'<div class="card empty">Tiada sesi dalam julat audit 7 hari lepas hingga 21 hari akan datang.</div>';

async function checkScheduleConflicts(id,court=null){
  if(S.mode!=='supabase')return [];
  const {rpc}=await import('../data.js');
  const result=await rpc('admin_check_session_conflicts',{p_session_id:id,p_court:court});
  return Array.isArray(result)?result:[];
}
async function requireConflictFree(id){
  const rows=await checkScheduleConflicts(id);
  if(rows.length){showConflictReport(rows);return false;}
  return true;
}
function showConflictReport(rows){
  const blocks=rows.filter(x=>x.severity==='block'),warnings=rows.filter(x=>x.severity!=='block');
  const item=x=>'<div class="list-item"><div class="li-main"><b>'+esc(x.issue_type==='court_overlap'?'Pertindihan court':x.issue_type==='coach_overlap'?'Pertindihan coach':'Buffer perjalanan tidak mencukupi')+'</b><div class="li-sub">'+esc(x.message)+' '+esc(x.venue_name||'Venue belum dikenal pasti')+' · '+esc(x.start_time||'')+'–'+esc(x.end_time||'')+(x.court?' · Court '+esc(x.court):'')+(x.coach_names?' · '+esc(x.coach_names):'')+'</div></div><span class="badge '+(x.severity==='block'?'b-danger':'b-warn')+'">'+(x.severity==='block'?'Sekat':'Amaran')+'</span></div>';
  openModal({title:'Konflik jadual dikesan',cancel:'Tutup',body:'<div class="hint '+(blocks.length?'warn':'')+'">'+blocks.length+' konflik yang menyekat · '+warnings.length+' amaran perjalanan. '+(blocks.length?'Selesaikan konflik sebelum slot boleh dibuka atau court disahkan.':'Semak buffer perjalanan sebelum meluluskan jadual.')+'</div>'+rows.map(item).join('')});
}
const conflictRows=items=>items.map(({s,c})=>'<div class="list-item"><div class="li-main"><b>'+esc(progName(c?.programme_id))+' · '+fmtDate(s.session_date)+'</b><div class="li-sub">'+hm(timeOf(s,c)[0])+'–'+hm(timeOf(s,c)[1])+' · '+esc(venueName(venueOf(s,c)))+' · Coach: '+esc(staffName(coachOf(s,c)))+'</div></div><button class="btn sm" data-action="sb-conflict-check" data-id="'+s.id+'">Semak</button></div>').join('')||'<div class="card empty">Tiada sesi untuk disemak.</div>';

const progKey = c => {
  const n = progName(c?.programme_id).toLowerCase();
  return n.includes('foundation') ? 'foundation' : n.includes('performance') ? 'performance' : /elite|competitive/.test(n) ? 'elite' : null;
};
const ruleFor = c => RULES[progKey(c)] || { cap:Number(c?.capacity)||6, min:Number(c?.min_students)||1, trigger:null, max:Number(c?.capacity)||6, label:progName(c?.programme_id) };
const sessionClass = s => byId('classes', s?.class_id);
const timeOf = (s,c) => [hm(s?.start_time || c?.start_time),hm(s?.end_time || c?.end_time)];
const coachOf = (s,c) => s?.coach_id || c?.coach_id || null;
const venueOf = (s,c) => s?.venue_id || c?.venue_id || null;
const stateOf = s => s?.slot_state || 'legacy';
const stamp = s => {
  const [a] = timeOf(s,sessionClass(s));
  return new Date((s.session_date || todayISO())+'T'+(a || '00:00')+':00');
};
const hoursTo = s => (stamp(s).getTime()-Date.now())/3600000;
const fmtHours = h => h < 0 ? 'Sesi telah bermula' : h < 1 ? 'Kurang 1 jam' : Math.floor(h)+' jam lagi';
const bookedIds = (s,c) => {
  const ids = new Set(activeEnrolledIds(c.id));
  T('attendance').filter(a=>a.session_id===s.id && a.status==='booked').forEach(a=>{
    if (byId('students',a.student_id)?.status==='active') ids.add(a.student_id);
  });
  T('booking_requests').filter(b=>b.session_id===s.id && ['new','accepted'].includes(b.status)).forEach(b=>{
    if (byId('students',b.student_id)?.status==='active') ids.add(b.student_id);
  });
  return [...ids];
};
const counts = (s,c) => ({
  booked:bookedIds(s,c).length,
  waiting:T('slot_waitlist').filter(w=>w.session_id===s.id && w.status==='waiting').length,
  ask:T('slot_asks').find(a=>a.session_id===s.id) || null,
});
const eligibleSessions = () => T('class_sessions')
  .filter(s=>s.status!=='cancelled' && s.session_date>=todayISO() && s.session_date<=addDays(todayISO(),21))
  .map(s=>({s,c:sessionClass(s)}))
  .filter(x=>x.c && byId('programmes',x.c.programme_id)?.kind!=='personal')
  .sort((a,b)=>(a.s.session_date+' '+timeOf(a.s,a.c)[0]).localeCompare(b.s.session_date+' '+timeOf(b.s,b.c)[0]));
const slotRow = ({s,c}) => {
  const r=ruleFor(c), n=counts(s,c), state=stateOf(s), [a,b]=timeOf(s,c), coach=coachOf(s,c), hrs=hoursTo(s);
  const trigger=r.trigger!=null && n.booked>=r.trigger && n.booked<r.cap;
  const closeDue=hrs>=0 && hrs<=48;
  const ask=n.ask;
  const status=STATE[state]||STATE.legacy;
  const actions=[];
  if(state==='legacy') actions.push(`<button class="btn sm" data-action="sb-start" data-id="${s.id}">Mula flow baharu</button>`);
  if(state==='draft' && ask?.status==='accepted') actions.push(`<button class="btn sm primary" data-action="sb-open" data-id="${s.id}">Lulus & buka slot</button>`);
  if(state==='draft' && (!ask || ask.status==='declined')) actions.push(`<button class="btn sm" data-action="sb-ask" data-id="${s.id}">Minta pengesahan coach</button>`);
  if(state==='open' && closeDue && n.booked>=r.min) actions.push(`<button class="btn sm primary" data-action="sb-close" data-id="${s.id}">Tutup tempahan T−48</button>`);
  if(state==='open' && closeDue && n.booked<r.min) actions.push(`<button class="btn sm" data-action="sb-min-review" data-id="${s.id}">Semak minimum</button>`);
  if(state==='closed') actions.push(`<button class="btn sm primary" data-action="sb-court" data-id="${s.id}">${s.court?'Kemas kini court':'Sahkan court'}</button>`);
  if(state==='open' && n.booked>0) actions.push(`<button class="btn sm" data-action="sb-notif-draft" data-id="${s.id}">Draf notifikasi</button>`);
  if(n.booked>=r.cap) actions.push(`<button class="btn sm" data-action="sb-wait-add" data-id="${s.id}">Tambah waitlist</button>`);
  if(trigger && state==='open' && ask?.status==='opened') actions.push(`<button class="btn sm" data-action="sb-extension-ask" data-id="${s.id}">Minta sesi sambungan</button>`);
  return `<article class="card card-pad mb">
    <div style="display:flex;justify-content:space-between;gap:8px;align-items:flex-start;flex-wrap:wrap">
      <div><div style="display:flex;gap:6px;flex-wrap:wrap"><span class="badge ${status[1]}">${status[0]}</span>${trigger?'<span class="badge b-warn">Hampir penuh</span>':''}${n.booked>r.cap?'<span class="badge b-bad">Melebihi had biasa</span>':''}</div>
      <b style="display:block;margin-top:7px">${esc(progName(c.programme_id))} · ${esc(s.age_band ? (AGE.find(x=>x[0]===s.age_band)?.[1]||s.age_band) : (c.age_band||'Umur belum ditetapkan'))}</b>
      <div class="muted" style="font-size:12.5px;margin-top:3px">${fmtDate(s.session_date)} · ${a}–${b} · ${esc(venueName(venueOf(s,c)))}</div>
      <div class="muted" style="font-size:12.5px">Coach: ${esc(staffName(coach))} · ${fmtHours(hrs)}</div></div>
      <div style="text-align:right"><b style="font-size:20px">${n.booked}/${r.cap}</b><div class="muted" style="font-size:11px">minimum ${r.min}</div></div>
    </div>
    <div style="height:7px;background:var(--line);border-radius:9px;margin:12px 0 8px;overflow:hidden"><div style="height:100%;width:${Math.min(100,n.booked/r.cap*100)}%;background:var(--brand);border-radius:9px"></div></div>
    <div class="muted" style="font-size:12px">${n.waiting} dalam waitlist · ${ask ? 'Permintaan coach: '+(ASK[ask.status]?.[0]||ask.status) : 'Belum ada permintaan coach'} · ${s.court?'Court '+esc(s.court):'Court belum direkodkan'}</div>
    ${state==='open' && !closeDue ? '<div class="hint" style="margin-top:6px">Last call: '+(hrs<=72?'T−72 sudah tiba — semak keperluan notifikasi.':fmtHours(hrs-72)+' sebelum last call.')+'</div>':''}${state==='open' && closeDue && n.booked<r.min ? '<div class="hint warn" style="margin-top:6px">Belum cukup minimum ('+n.booked+'/'+r.min+'). Owner perlu pilih batal atau gabung sebelum court ditempah.</div>':''}
    <div class="actions" style="margin-top:11px;flex-wrap:wrap">${actions.join('')||'<span class="muted" style="font-size:12px">Tiada tindakan owner diperlukan sekarang.</span>'}</div>
  </article>`;
};
const askRows = () => T('slot_asks').slice().sort((a,b)=>(b.created_at||'').localeCompare(a.created_at||'')).map(a=>{
  const s=byId('class_sessions',a.session_id), c=sessionClass(s), st=STATE[stateOf(s)]||STATE.legacy, ageHours=a.created_at?(Date.now()-new Date(a.created_at).getTime())/3600000:0, overdue=a.status==='asked'&&ageHours>=12;
  return `<div class="card card-pad mb"><div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap"><b>${esc(progName(c?.programme_id))} · ${s?fmtDate(s.session_date):'Sesi tiada'}</b><span class="badge ${overdue?'b-bad':ASK[a.status]?.[1]||'b-muted'}">${overdue?'Lewat 12 jam':ASK[a.status]?.[0]||a.status}</span></div>
  <div class="muted" style="font-size:12.5px;margin:5px 0">Coach: ${esc(staffName(a.coach_id))} · ${hm(a.start_time)}–${hm(a.end_time)} · ${esc(a.note||'')}</div>
  ${a.status==='asked'?(overdue?'<div class="hint warn">Melebihi sasaran 12 jam. Buat satu peringatan kepada coach, kemudian maklumkan owner jika masih tiada jawapan.</div>':'<div class="hint">Menunggu coach menjawab melalui Portal Coach. Sasaran jawapan: 12 jam.</div>'):''}
  ${a.status==='declined' && s?'<div class="actions" style="margin-top:9px"><button class="btn sm" data-action="sb-reassign" data-id="'+a.id+'">Pilih coach lain</button></div>':''}${a.status==='accepted' && s && stateOf(s)==='draft'?'<div class="hint">Jawapan direkod. Slot menunggu kelulusan owner.</div>':''}${a.status==='accepted' && s && stateOf(s)==='open'?'<div class="actions" style="margin-top:9px"><button class="btn sm primary" data-action="sb-extension" data-id="'+a.id+'">Cipta draf sesi sambungan</button></div>':''}</div>`;
}).join('')||'<div class="card empty">Belum ada permintaan sesi sambungan atau pengesahan coach.</div>';
function reassignCoachForm(a){
  const s=byId('class_sessions',a.session_id),c=sessionClass(s);
  return '<div class="form-grid">'+F('Coach baharu','coach_id',{value:a.coach_id||coachOf(s,c),opts:T('staff').filter(x=>x.active).map(x=>[x.id,x.full_name+(x.specialty?' · '+x.specialty:'')]),req:true,full:true})+F('Nota kepada coach','note',{value:'Mohon sahkan availability untuk sesi ini dalam masa 12 jam.',full:true})+'</div><p class="hint">Pilih coach yang layak untuk kumpulan umur dan tahap sesi. Permintaan akan muncul dalam Portal Coach yang dipilih.</p>';
}
const notificationRows = () => T('slot_notification_queue').slice().sort((a,b)=>(b.created_at||'').localeCompare(a.created_at||'')).map(n=>{
  const s=byId('class_sessions',n.session_id),c=sessionClass(s),status=n.status;
  return '<article class="card card-pad mb"><div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap"><b>'+esc(n.title)+'</b><span class="badge '+(status==='sent'?'b-ok':status==='cancelled'?'b-muted':'b-warn')+'">'+(status==='sent'?'Dihantar':status==='cancelled'?'Dibatalkan':'Draf menunggu kelulusan')+'</span></div><div class="muted" style="font-size:12px;margin:5px 0">'+(s?fmtDate(s.session_date)+' · '+esc(progName(c?.programme_id))+' · '+esc(venueName(venueOf(s,c))):'Sesi tiada')+' · '+(n.student_ids||[]).length+' pelajar dipilih</div><p style="white-space:pre-wrap">'+esc(n.body)+'</p>'+(status==='draft'?'<div class="hint warn">Semak kandungan dan penerima. Tindakan seterusnya akan menghantar notifikasi dalam aplikasi.</div><div class="actions"><button class="btn sm primary" data-action="sb-notif-send" data-id="'+n.id+'">Lulus & hantar</button><button class="btn sm danger-o" data-action="sb-notif-cancel" data-id="'+n.id+'">Batalkan draf</button></div>':'<div class="muted" style="font-size:12px;margin-top:8px">'+(n.recipient_count??'—')+' akaun ibu bapa menerima notifikasi</div>')+'</article>';
}).join('')||'<div class="card empty">Belum ada draf notifikasi slot.</div>';
const waitRows = () => {
  const rows=T('slot_waitlist').filter(w=>['waiting','promoted'].includes(w.status)).slice().sort((a,b)=>(a.created_at||'').localeCompare(b.created_at||''));
  return rows.map(w=>{const s=byId('class_sessions',w.session_id),st=byId('students',w.student_id),c=sessionClass(s),promoted=w.status==='promoted',canOffer=!promoted&&s&&stateOf(s)==='open'&&counts(s,c).booked<ruleFor(c).cap;
    return `<div class="list-item"><div class="li-main"><b>${esc(st?.full_name||'Pelajar tidak ditemui')}</b><div class="li-sub">${esc(progName(c?.programme_id))} · ${s?fmtDate(s.session_date):'—'} · ${esc(venueName(venueOf(s,c)))}</div></div><div class="actions">${promoted?'<span class="badge b-info">Tawaran dihantar</span>':canOffer?`<button class="btn sm primary" data-action="sb-wait-promote" data-id="${w.id}">Tawarkan tempat</button>`:''}${!promoted?`<button class="btn sm danger-o" data-action="sb-wait-leave" data-id="${w.id}">Keluarkan</button>`:''}</div></div>`;
  }).join('')||'<div class="empty">Tiada waitlist aktif dalam slot.</div>';
};
const availabilityView = () => {
  const staff=T('staff').filter(x=>x.active).slice().sort((a,b)=>a.full_name.localeCompare(b.full_name));
  return `<div class="card card-pad mb"><p class="muted" style="margin-top:0">Paparan ini membaca availability mingguan pada profil coach dan pengecualian tarikh. Pengesahan coach sebenar masih perlu direkodkan selepas coach menjawab.</p>
  ${staff.map(st=>{
    const dates=T('staff_avail_dates').filter(x=>x.staff_id===st.id && x.on_date>=todayISO() && x.on_date<=addDays(todayISO(),30)).sort((a,b)=>a.on_date.localeCompare(b.on_date));
    const weekly=Array.isArray(st.availability)?st.availability:[];
    return `<div style="padding:12px 0;border-top:1px solid var(--line)"><div style="display:flex;justify-content:space-between;gap:8px;align-items:center"><b>${esc(st.full_name)}</b><button class="btn sm" data-action="sb-avail-add" data-id="${st.id}">Tambah pengecualian</button></div>
      <div class="muted" style="font-size:12px;margin-top:4px">Jadual mingguan: ${weekly.length?esc(weekly.map(x=>{if(typeof x==='string')return x;return [x.day??x.weekday,x.from||x.start_time,x.to||x.end_time].filter(v=>v!=null).join(' ')}).join(' · ')):'Belum direkodkan'}</div>
      ${dates.map(d=>`<div class="li-sub" style="margin-top:5px">${fmtDate(d.on_date)} · ${d.kind==='off'?'Cuti':'Masa tambahan'} ${hm(d.from_time)}–${hm(d.to_time)} ${esc(d.note||'')} <button class="btn sm ghost" data-action="sb-avail-del" data-id="${d.id}">Padam</button></div>`).join('')||'<div class="li-sub">Tiada pengecualian 30 hari akan datang.</div>'}
    </div>`;
  }).join('')}</div>`;
};
const rulesView = () => `<div class="card card-pad mb"><h3 style="margin-top:0">Had slot mengikut pelan operasi</h3><div class="table-wrap"><table><thead><tr><th>Program</th><th>Had biasa</th><th>Had maks.</th><th>Minimum jalan</th><th>Trigger sambungan</th></tr></thead><tbody>
  ${Object.values(RULES).map(r=>`<tr><td><b>${r.label}</b></td><td>${r.cap}</td><td>${r.max}</td><td>${r.min}</td><td>${r.trigger}/${r.cap}</td></tr>`).join('')}</tbody></table></div>
  <p class="muted" style="font-size:12px">Nilai ini mengikut PDF 12 Dis 2026. Performance minimum 4 dan Elite minimum 3 ditandakan dalam PDF sebagai perkara untuk keputusan owner; nilai asal dikekalkan sehingga keputusan dibuat.</p>
  <h3>Garis masa</h3><ul><li>Slot dibuka 2–3 minggu awal selepas coach sahkan dan owner lulus.</li><li>Last call pada T−72 jam.</li><li>Tempahan ditutup T−48 jam.</li><li>Court ditempah selepas T−48 jam.</li></ul></div>`;
function newSlotForm(){
  const classes=T('classes').filter(x=>x.active && byId('programmes',x.programme_id)?.kind!=='personal');
  return `<div class="form-grid">${F('Kelas / program','class_id',{opts:classes.map(x=>[x.id,progName(x.programme_id)+' · '+venueName(x.venue_id)+' · '+hm(x.start_time)+'–'+hm(x.end_time)]),req:true,full:true})}
  ${F('Tarikh','date',{type:'date',value:addDays(todayISO(),7),req:true})}
  ${F('Coach','coach_id',{opts:T('staff').filter(x=>x.active).map(x=>[x.id,x.full_name]),req:true})}
  ${F('Masa mula','start',{type:'time',req:true})}${F('Masa tamat','end',{type:'time',req:true})}
  ${F('Venue','venue_id',{opts:T('venues').filter(x=>x.active).map(x=>[x.id,x.name]),req:true})}
  ${F('Kumpulan umur','age_band',{opts:AGE,req:true})}</div>
  <p class="hint">Slot akan disimpan sebagai draf dan menunggu pengesahan coach. Ia tidak dipaparkan kepada ibu bapa sehingga owner meluluskannya.</p>`;
}
async function createSlotDraft(d){
  const c=byId('classes',d.class_id);
  if(!c)throw new Error('Kelas tidak ditemui.');
  if(!d.date||!d.start||!d.end||d.end<=d.start)throw new Error('Sila semak tarikh dan masa.');
  if(T('class_sessions').some(s=>s.class_id===c.id&&s.session_date===d.date))throw new Error('Sesi untuk kelas dan tarikh ini sudah wujud.');
  const coach=val(d.coach_id),venue=val(d.venue_id);
  if(!coach||!venue)throw new Error('Coach dan venue wajib dipilih.');
  const rule=ruleFor(c);
  const s=await insert('class_sessions',{class_id:c.id,session_date:d.date,status:'scheduled',coach_id:coach,court:null,start_time:d.start,end_time:d.end,venue_id:venue,slot_state:'draft',age_band:d.age_band,cap:rule.cap,min_students:rule.min,slot_kind:'group',slot_note:'Slot baharu — menunggu pengesahan coach dan kelulusan owner.'});
  const conflicts=await checkScheduleConflicts(s.id);
  if(conflicts.length){toast('Draf disimpan tetapi terdapat konflik jadual. Semak tab Konflik jadual sebelum meminta pengesahan coach.',true);app.slotBookingTab='conflicts';app.render();return;}
  await insert('slot_asks',{session_id:s.id,coach_id:coach,start_time:d.start,end_time:d.end,status:'asked',note:'Pengesahan availability untuk slot baharu.'});
  toast('Draf slot dicipta. Coach perlu disahkan sebelum owner membuka slot.');app.render();
}
VIEWS.slotbooking = () => {
  const tab=TAB.some(x=>x[0]===app.slotBookingTab)?app.slotBookingTab:'slots';
  const items=eligibleSessions(), draft=items.filter(x=>stateOf(x.s)==='draft').length, due=items.filter(x=>stateOf(x.s)==='closed'&&!x.s.court).length;
  const content=tab==='slots'?items.map(slotRow).join('')||'<div class="card empty">Tiada sesi kumpulan dalam 21 hari akan datang.</div>'
    :tab==='asks'?askRows()
    :tab==='courts'?items.filter(x=>stateOf(x.s)==='closed'&&!x.s.court || stateOf(x.s)==='closed'&&x.s.court).map(slotRow).join('')||'<div class="card empty">Tiada slot menunggu pengesahan court.</div>'
    :tab==='conflicts'?'<div class="card card-pad"><p class="hint">Semakan menggunakan sesi aktif pada tarikh yang sama. Pertindihan court/coach menyekat kelulusan; perbezaan venue memerlukan buffer minimum 15 minit. Buffer ini belum mengira ETA trafik sebenar.</p>'+conflictRows(items)+'</div>'
    :tab==='attendance'?'<div class="card card-pad"><p class="hint">Audit 7 hari lepas hingga 21 hari akan datang. Sistem hanya mengesan rekod yang belum lengkap; ia tidak menanda pelajar absent secara automatik.</p>'+attendanceRows(attendanceAuditItems())+'</div>'
    :tab==='waitlist'?'<div class="card card-pad">'+waitRows()+'</div>'
    :tab==='availability'?availabilityView():tab==='notifications'?notificationRows():rulesView();
  return `${pageHead('Slot & Tempahan','Pusat kawalan slot 21 hari, pengesahan coach, penutupan T−48, court dan waitlist.',`<button class="btn" data-action="sb-create">${ic('plus','sm')} Cipta slot draf</button><button class="btn" data-action="sb-refresh">${ic('refresh','sm')} Muat semula</button>`)}
    <div class="grid g-3 mb">
      <div class="card card-pad"><div class="muted" style="font-size:12px">Slot 21 hari</div><b style="font-size:24px">${items.length}</b></div>
      <div class="card card-pad"><div class="muted" style="font-size:12px">Draf menunggu</div><b style="font-size:24px">${draft}</b></div>
      <div class="card card-pad"><div class="muted" style="font-size:12px">Court perlu disahkan</div><b style="font-size:24px">${due}</b></div>
    </div>
    <div class="filters mb">${TAB.map(([k,l])=>`<button class="chip ${tab===k?'on':''}" data-action="sb-tab" data-id="${k}">${l}${k==='asks'&&T('slot_asks').filter(a=>a.status==='asked').length?' · '+T('slot_asks').filter(a=>a.status==='asked').length:''}</button>`).join('')}</div>
    ${content}`;
};

function beginFlow(id){
  const s=byId('class_sessions',id),c=sessionClass(s),coach=coachOf(s,c);
  if(!s||!c)return toast('Sesi tidak ditemui',true);
  if(!coach)return toast('Tetapkan coach dahulu sebelum minta pengesahan.',true);
  if(stateOf(s)==='legacy'){
    confirmModal({title:'Mulakan aliran tempahan?',message:'Sesi ini akan ditandakan sebagai draf. Rekod permintaan pengesahan coach akan dibuat; tiada notifikasi dihantar.',ok:'Teruskan',onOk:async()=>{
      if(!await requireConflictFree(id))return;
      await update('class_sessions',id,{slot_state:'draft'});
      const [start,end]=timeOf(s,c);
      const existing=T('slot_asks').find(a=>a.session_id===id);
      if(existing) await update('slot_asks',existing.id,{coach_id:coach,start_time:start,end_time:end,status:'asked',responded_at:null});
      else await insert('slot_asks',{session_id:id,coach_id:coach,start_time:start,end_time:end,status:'asked',note:'Pengesahan availability sebelum slot dibuka.'});
      app.render();
    }});
  } else requestCoach(id);
}
async function requestCoach(id){
  const s=byId('class_sessions',id),c=sessionClass(s),coach=coachOf(s,c),[start,end]=timeOf(s,c);
  if(!coach)return toast('Tetapkan coach dahulu.',true);
  if(!await requireConflictFree(id))return;
  const old=T('slot_asks').find(a=>a.session_id===id);
  if(old) await update('slot_asks',old.id,{coach_id:coach,start_time:start,end_time:end,status:'asked',responded_at:null});
  else await insert('slot_asks',{session_id:id,coach_id:coach,start_time:start,end_time:end,status:'asked',note:'Pengesahan availability sebelum slot dibuka.'});
  toast('Permintaan direkodkan. Coach belum menerima notifikasi daripada modul ini.');app.render();
}
function courtForm(s){
  return `<div class="form-grid">${F('Nombor court','court',{value:s.court||'',req:true,ph:'cth. 2 / Court B'})}${F('Nota tempahan','note',{value:s.slot_note||'',full:true,ph:'Rujukan atau nota tempahan'})}</div>`;
}
function extensionForm(s,c,a){
  const [oldStart,oldEnd]=timeOf(s,c);
  return `<div class="form-grid">${F('Tarikh sesi sambungan','date',{type:'date',value:s.session_date,req:true})}
  ${F('Masa mula','start',{type:'time',value:hm(a.start_time)||oldStart,req:true})}${F('Masa tamat','end',{type:'time',value:hm(a.end_time)||oldEnd,req:true})}
  ${F('Coach','coach_id',{value:a.coach_id||coachOf(s,c),opts:T('staff').filter(x=>x.active).map(x=>[x.id,x.full_name])})}
  ${F('Venue','venue_id',{value:venueOf(s,c),opts:T('venues').filter(x=>x.active).map(x=>[x.id,x.name])})}
  ${F('Kumpulan umur','age_band',{value:s.age_band||c.age_band||'5-8',opts:AGE})}</div>
  <p class="hint">Sistem akan cipta kelas satu kali (template tidak aktif) dan sesi draf. Coach perlu disahkan dan owner perlu meluluskan sebelum slot dibuka.</p>`;
}
async function createExtension(id){
  const a=byId('slot_asks',id),s=byId('class_sessions',a?.session_id),c=sessionClass(s);
  if(!a||a.status!=='accepted'||!s||!c)return toast('Sesi sambungan memerlukan jawapan coach yang telah direkod sebagai setuju.',true);
  openModal({title:'Cipta draf sesi sambungan',submit:'Cipta draf',wide:true,body:extensionForm(s,c,a),onSubmit:async d=>{
    if(!d.date||!d.start||!d.end||d.end<=d.start)throw new Error('Sila semak tarikh dan masa sesi.');
    const coach=val(d.coach_id),venue=val(d.venue_id);
    if(!coach||!venue)throw new Error('Coach dan venue wajib dipilih.');
    const weekday=new Date(d.date+'T12:00:00').getDay(),rule=ruleFor(c);
    const template=await insert('classes',{venue_id:venue,programme_id:c.programme_id,weekday,start_time:d.start,end_time:d.end,court:null,coach_id:coach,capacity:rule.cap,active:false,categories:c.categories||[],billing:c.billing||'package',rate_coach:c.rate_coach??null,rate_court:c.rate_court??null,title:(c.title||progName(c.programme_id))+' · sesi sambungan',age_band:d.age_band,min_students:rule.min,slot_note:'Template sekali guna untuk sesi sambungan.'});
    const ns=await insert('class_sessions',{class_id:template.id,session_date:d.date,status:'scheduled',coach_id:coach,court:null,start_time:d.start,end_time:d.end,venue_id:venue,slot_state:'draft',age_band:d.age_band,cap:rule.cap,min_students:rule.min,slot_kind:'group',parent_session_id:s.id,slot_note:'Sesi sambungan — menunggu kelulusan owner.'});
    const conflicts=await checkScheduleConflicts(ns.id);
    if(conflicts.length){app.slotBookingTab='conflicts';showConflictReport(conflicts);return;}
    await insert('slot_asks',{session_id:ns.id,coach_id:coach,start_time:d.start,end_time:d.end,status:'accepted',responded_at:new Date().toISOString(),note:'Coach telah mengesahkan masa sesi sambungan. Menunggu kelulusan owner.'});
    await update('slot_asks',id,{new_session_id:ns.id,status:'opened'});
    toast('Draf sesi sambungan dicipta. Belum dibuka kepada ibu bapa.');app.render();
  }});
}
Object.assign(ACTIONS,{
 'sb-tab':k=>{app.slotBookingTab=k;app.render();},
 'sb-attendance-check':id=>{const s=byId('class_sessions',id),c=sessionClass(s);if(!s||!c)return toast('Sesi tidak ditemui.',true);showAttendanceAudit(s,c);},
 'sb-conflict-check':async id=>{try{const rows=await checkScheduleConflicts(id);if(!rows.length)return toast('Tiada konflik court, coach atau buffer perjalanan dikesan.');showConflictReport(rows);}catch(e){toast(e.message||'Semakan konflik gagal.',true);}},
 'sb-create':()=>openModal({title:'Cipta slot draf',submit:'Cipta draf',wide:true,body:newSlotForm(),onSubmit:createSlotDraft}),
 'sb-refresh':async()=>{try{if(S.mode==='supabase'){const {refresh}=await import('../data.js');await refresh(['class_sessions','attendance','booking_requests','slot_asks','slot_waitlist','slot_notification_queue','staff_avail_dates','staff','classes','waitlist','coach_checkins','session_groups','session_assignments','class_enrolments']);}toast('Data slot dikemas kini');app.render();}catch(e){toast(e.message||'Gagal muat semula',true);}},
 'sb-start':beginFlow,
 'sb-ask':requestCoach,
 'sb-reassign':id=>{const a=byId('slot_asks',id),s=byId('class_sessions',a?.session_id);if(!a||a.status!=='declined'||!s)return toast('Permintaan tidak boleh ditugaskan semula.',true);const c=sessionClass(s);openModal({title:'Tugaskan coach lain',submit:'Hantar permintaan',body:reassignCoachForm(a),onSubmit:async d=>{const coach=val(d.coach_id);if(!coach)throw new Error('Pilih coach.');const [start,end]=timeOf(s,c),oldCoach=s.coach_id;await update('class_sessions',s.id,{coach_id:coach});const conflicts=await checkScheduleConflicts(s.id);if(conflicts.length){await update('class_sessions',s.id,{coach_id:oldCoach});showConflictReport(conflicts);return;}await update('slot_asks',id,{coach_id:coach,start_time:start,end_time:end,status:'asked',responded_at:null,note:val(d.note)});toast('Permintaan dihantar ke Portal Coach.');app.render();}});},

 'sb-open':id=>{const a=T('slot_asks').find(x=>x.session_id===id);if(!a||a.status!=='accepted')return toast('Slot hanya boleh dibuka selepas coach disahkan.',true);confirmModal({title:'Luluskan dan buka slot?',message:'Selepas dibuka, slot boleh dipaparkan untuk tempahan. Pastikan program, kumpulan umur, coach, venue dan had pelajar betul.',ok:'Lulus & buka',onOk:async()=>{if(!await requireConflictFree(id))return;await update('class_sessions',id,{slot_state:'open',opened_at:new Date().toISOString()});await update('slot_asks',a.id,{status:'opened'});toast('Slot diluluskan dan dibuka.');app.render();}});},
'sb-min-review':id=>{const s=byId('class_sessions',id),c=sessionClass(s),r=ruleFor(c),n=counts(s,c);openModal({title:'Minimum pelajar belum cukup',cancel:'Tutup',body:'<div class="hint warn">Slot ini mempunyai '+n.booked+'/'+r.min+' pelajar. Mengikut pelan Maxxima, owner perlu pilih sama ada membatalkan slot atau menggabungkan pelajar dengan slot lain. Tempahan court belum boleh dibuat.</div><p>Fungsi pembatalan dan gabungan automatik belum disediakan. Sila urus keputusan ini melalui Kalendar Sesi buat masa ini.</p><a class="btn" href="#kalendar" data-action="close-modal">Buka Kalendar Sesi</a>'});},
 'sb-close':id=>{const s=byId('class_sessions',id),c=sessionClass(s),h=hoursTo(s),r=ruleFor(c);if(h<0||h>48)return toast('Slot hanya boleh ditutup dalam tetingkap T−48 jam.',true);if(counts(s,c).booked<r.min)return toast('Belum cukup minimum. Sila semak pilihan batal atau gabung dahulu.',true);confirmModal({title:'Tutup tempahan?',message:'Tempahan akan ditutup. Semak bilangan pelajar dan teruskan ke pengesahan court.',ok:'Tutup tempahan',onOk:async()=>{await update('class_sessions',id,{slot_state:'closed',closed_at:new Date().toISOString()});app.render();}});},
 'sb-court':id=>{const s=byId('class_sessions',id),c=sessionClass(s),r=ruleFor(c);if(counts(s,c).booked<r.min)return toast('Court tidak boleh disahkan sebelum minimum pelajar dipenuhi atau keputusan owner dibuat.',true);openModal({title:'Pengesahan tempahan court',submit:'Sahkan court',body:courtForm(s),onSubmit:async d=>{const conflicts=await checkScheduleConflicts(id,d.court);if(conflicts.some(x=>x.severity==='block')){showConflictReport(conflicts);throw new Error('Court tidak boleh disahkan sehingga konflik court/coach diselesaikan.');}await update('class_sessions',id,{court:d.court.trim(),slot_note:val(d.note),slot_state:'confirmed',court_at:new Date().toISOString()});toast('Court direkod dan disahkan.');app.render();}});},
 'sb-extension-ask':id=>{const s=byId('class_sessions',id),c=sessionClass(s),r=ruleFor(c),n=counts(s,c);if(!r.trigger||n.booked<r.trigger)return toast('Belum mencapai trigger sesi sambungan.',true);requestCoach(id);},
 'sb-extension':createExtension,
 'sb-ask-create-extension':createExtension,
  'sb-notif-draft':id=>{const s=byId('class_sessions',id),c=sessionClass(s);if(!s||!c)return toast('Sesi tidak ditemui.',true);const students=bookedIds(s,c);if(!students.length)return toast('Tiada pelajar berdaftar untuk notifikasi.',true);const times=timeOf(s,c);openModal({title:'Draf notifikasi ibu bapa',submit:'Simpan draf',wide:true,body:'<p class="hint">Penerima: '+students.length+' pelajar. Draf ini belum dihantar.</p><div class="form-grid">'+F('Tajuk','title',{value:'Makluman sesi Maxxima · '+fmtDate(s.session_date),req:true,full:true})+F('Mesej','body',{type:'textarea',value:'Makluman latihan '+progName(c.programme_id)+' pada '+fmtDate(s.session_date)+', '+times[0]+'–'+times[1]+' di '+venueName(venueOf(s,c))+'. Sila semak jadual anak anda dalam aplikasi Maxxima.',req:true,full:true})+'</div>',onSubmit:async d=>{if(!val(d.title)||!val(d.body))throw new Error('Tajuk dan mesej wajib diisi.');await insert('slot_notification_queue',{session_id:id,title:val(d.title),body:val(d.body),student_ids:students,status:'draft'});app.slotBookingTab='notifications';toast('Draf notifikasi disimpan. Belum dihantar.');app.render();}});},
 'sb-notif-send':id=>{const n=byId('slot_notification_queue',id);if(!n||n.status!=='draft')return toast('Draf sudah diproses.',true);confirmModal({title:'Lulus & hantar notifikasi?',message:'Notifikasi dalam aplikasi akan dihantar kepada ibu bapa bagi '+(n.student_ids||[]).length+' pelajar. Tindakan ini tidak boleh ditarik balik.',ok:'Lulus & hantar',onOk:async()=>{const sent=await (await import('../data.js')).rpc('admin_send_slot_notification',{p_id:id});await (await import('../data.js')).refresh(['slot_notification_queue']);toast('Notifikasi dihantar kepada '+sent+' akaun ibu bapa.');app.render();}});},
 'sb-notif-cancel':id=>confirmModal({title:'Batalkan draf notifikasi?',message:'Draf tidak akan dihantar.',ok:'Batalkan draf',danger:true,onOk:async()=>{await update('slot_notification_queue',id,{status:'cancelled'});app.render();}}),
'sb-wait-add':id=>{const s=byId('class_sessions',id),c=sessionClass(s),r=ruleFor(c);if(counts(s,c).booked<r.cap)return toast('Slot belum penuh; pelajar boleh ditempah terus.',true);openModal({title:'Tambah pelajar ke waitlist',submit:'Masuk waitlist',body:`<div class="form-grid">${F('Pelajar','student_id',{opts:T('students').filter(x=>x.status==='active').map(x=>[x.id,x.full_name]),req:true,full:true})}${F('Nota','note',{full:true})}</div>`,onSubmit:async d=>{if(T('slot_waitlist').some(w=>w.session_id===id&&w.student_id===d.student_id&&w.status==='waiting'))throw new Error('Pelajar sudah berada dalam waitlist slot ini.');await insert('slot_waitlist',{session_id:id,student_id:d.student_id,status:'waiting',note:val(d.note)});toast('Pelajar ditambah ke waitlist.');app.render();}});},
  'sb-wait-promote':id=>{const w=byId('slot_waitlist',id),s=byId('class_sessions',w?.session_id),st=byId('students',w?.student_id);if(!w||w.status!=='waiting'||!s)return toast('Rekod waitlist tidak lagi aktif.',true);const c=sessionClass(s);if(stateOf(s)!=='open'||counts(s,c).booked>=ruleFor(c).cap)return toast('Slot tiada kapasiti atau sudah ditutup.',true);confirmModal({title:'Tawarkan tempat kepada pelajar?',message:(st?.full_name||'Pelajar')+' akan dikeluarkan daripada senarai menunggu dan menerima notifikasi. Permintaan tempahan akan direkod sebagai menunggu pengesahan admin; attendance belum diwujudkan.',ok:'Tawarkan tempat',onOk:async()=>{const {rpc,refresh}=await import('../data.js');await rpc('admin_promote_slot_waitlist',{p_waitlist_id:id});await refresh(['slot_waitlist','booking_requests','class_sessions']);toast('Tawaran dihantar. Permintaan menunggu pengesahan admin.');app.render();}});},
'sb-wait-leave':id=>confirmModal({title:'Keluarkan daripada waitlist?',message:'Rekod waitlist akan ditandakan keluar. Tiada tempahan dibuat.',ok:'Keluarkan',danger:true,onOk:async()=>{await update('slot_waitlist',id,{status:'left'});app.render();}}),
 'sb-avail-add':id=>{const st=byId('staff',id);openModal({title:'Pengecualian availability · '+st.full_name,submit:'Simpan',body:`<div class="form-grid">${F('Tarikh','on_date',{type:'date',value:todayISO(),req:true})}${F('Jenis','kind',{value:'off',opts:[['off','Cuti / tidak available'],['extra','Masa tambahan']]})}${F('Dari','from_time',{type:'time'})}${F('Hingga','to_time',{type:'time'})}${F('Nota','note',{full:true})}</div>`,onSubmit:async d=>{if(d.kind==='extra'&&(!d.from_time||!d.to_time||d.to_time<=d.from_time))throw new Error('Masa tambahan tidak sah.');await insert('staff_avail_dates',{staff_id:id,on_date:d.on_date,kind:d.kind,from_time:val(d.from_time),to_time:val(d.to_time),note:val(d.note)});app.render();}});},
 'sb-avail-del':id=>confirmModal({title:'Padam pengecualian availability?',message:'Rekod ini akan dipadam.',ok:'Padam',danger:true,onOk:async()=>{const {remove}=await import('../data.js');await remove('staff_avail_dates',id);app.render();}})
});
