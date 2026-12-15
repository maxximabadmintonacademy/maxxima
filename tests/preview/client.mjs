// Browser-local synthetic implementation of the app's data-client interface.
// It never performs a network request or accepts real credentials.
const KEY='mx-private-fixture-v4', AUTH=KEY+'-session';
const now=()=>new Date().toISOString();
const myt=(plus=0)=>new Date(Date.now()+(8+24*plus)*3_600_000).toISOString().slice(0,10);
const accounts=['parent','parent-new','coach','coach-new','admin'];
function seed(){
 const date=myt(1), open=myt(4), weekday=d=>new Date(d+'T12:00:00Z').getUTCDay();
 const classFor=(id,d,time='09:00:00')=>({id,active:true,weekday:weekday(d),start_time:time,end_time:'12:00:00',programme_id:'foundation',venue_id:'demo-venue',coach_id:'coach1',capacity:6,categories:['U12']});
 const profiles=accounts.map(id=>({id,role:id.split('-')[0],active:true,email:id+'@demo.invalid',full_name:id.startsWith('parent')?'Penjaga Contoh':id.startsWith('coach')?'Coach Contoh':'Admin Ujian',lang:'ms', ...(id.endsWith('-new')?{}:{onboard_v:1,onboard_step:'done',onboard_done_at:now(),tc_accepted_at:now(),policy_at:now(),policy_v:1})}));
 const staff=[{id:'coach1',profile_id:'coach',full_name:'Coach Contoh',active:true,employment_type:'full_time',sop_ack_version:99,languages:['ms','en','zh'],qualifications:'Sijil contoh',photo_path:'assets/logo.png'},
  {id:'coach2',profile_id:'coach-new',full_name:'Coach Baharu',active:true,employment_type:'full_time',sop_ack_version:0,languages:['ms','en','zh'],qualifications:'Sijil contoh',photo_path:'assets/logo.png'}];
 const students=[{id:'child1',guardian_id:'parent',full_name:'Pemain Contoh A',status:'active',birth_date:(Number(date.slice(0,4))-10)+'-01-02',programme_id:'foundation'},{id:'child2',guardian_id:'parent-new',full_name:'Pemain Contoh B',status:'active',birth_date:(Number(date.slice(0,4))-10)+'-02-03',programme_id:'foundation'}];
 return {profiles,staff, students, classes:[classFor('fixed',date),classFor('group',open)], class_enrolments:[{id:'enr',class_id:'fixed',student_id:'child1'}],
 class_sessions:[{id:'session1',class_id:'fixed',session_date:date,start_time:'10:00:00',end_time:'12:00:00',venue_id:'demo-venue',status:'scheduled',court:'RC7'},
 {id:'session-previous',class_id:'fixed',session_date:myt(-6),start_time:'09:00:00',end_time:'12:00:00',venue_id:'demo-venue',status:'held'},
 {id:'session2',class_id:'group',session_date:open,start_time:'09:00:00',end_time:'12:00:00',venue_id:'demo-venue',status:'scheduled'}],
 venues:[{id:'demo-venue',name:'Forum SBA · Ujian',active:true}],
 programmes:[{id:'foundation',name:'Foundation',kind:'group',active:true},{id:'personal',name:'Personal 1-to-1',kind:'personal',active:true}],
 student_packages:[{id:'pack1',student_id:'child1',name:'Foundation 4',status:'active',schedule_mode:'fixed',mode_set_at:now(),sessions_total:4,sessions_used:1,programme_id:'foundation',starts_on:myt(-6),expires_on:myt(30)}],
 invoices:[{id:'invoice1',student_id:'child1',status:'issued',amount:180,number:'TEST-01',issued_on:myt(-7),due_date:myt(10)}],
 payments:[{id:'pay1',invoice_id:'invoice1',status:'confirmed',paid_on:myt(-6),amount:180}],
 attendance:[{id:'sample-attendance-1',student_id:'child1',student_package_id:'pack1',session_id:'session-previous',session_date:myt(-6),status:'present',parent_confirmed:true,category:'U12'}], notifications:[], booking_requests:[], waitlist:[], settings:[{key:'age_groups',value:[{code:'U8',min:5,max:8},{code:'U12',min:9,max:12},{code:'U17',min:13,max:17}]}], progress_records:[] };
}
export function createClient(){
 let state; try{state=JSON.parse(localStorage.getItem(KEY)||'null')}catch{}
 if(!state){state=seed();localStorage.setItem(KEY,JSON.stringify(state));}
 const sync=()=>{state=JSON.parse(localStorage.getItem(KEY));return state;};
 const id=()=>sessionStorage.getItem(AUTH), profile=()=>state.profiles.find(p=>p.id===id()), person=()=>state.staff.find(s=>s.profile_id===id());
 const session=()=>profile()?{user:{id:id()}}:null;
 const events=[], authEvents=[];
 const bc='BroadcastChannel' in globalThis?new BroadcastChannel(KEY):null;
 const emit=(table,eventType,newRow,old)=>{for(const e of events)if(e.table===table&&(e.event==='*'||e.event===eventType))e.cb({eventType,new:newRow,old});};
 if(bc)bc.onmessage=({data})=>{sync();emit(data.table,data.type,data.newRow,data.old);};
 function persist(table,type,newRow,old){
  localStorage.setItem(KEY,JSON.stringify(state));
  bc?.postMessage({table,type,newRow,old});
  queueMicrotask(()=>emit(table,type,newRow,old));
 }
 function scope(table){
  const p=profile();
  if(!p) return [];
  if(table==='profiles')return p.role==='admin'?state.profiles:[p];
  if(table==='staff_directory')return state.staff.map(({id,full_name,photo_path,qualifications,languages})=>({id,full_name,photo_path,qualifications,languages}));
  let rows=state[table]||[];
  if(p.role==='admin')return rows;
  if(table==='notifications')return rows.filter(r=>r.user_id===p.id);
  if(p.role==='parent'){
   const children=new Set(state.students.filter(x=>x.guardian_id===p.id).map(x=>x.id));
   if(table==='students')return rows.filter(x=>children.has(x.id));
   if(table==='payments'||table==='invoice_items'||table==='credit_notes')return rows.filter(r=>state.invoices.some(i=>i.id===r.invoice_id&&children.has(i.student_id)));
   if(['student_packages','invoices','attendance','class_enrolments','booking_requests','progress_records','waitlist'].includes(table))return rows.filter(r=>children.has(r.student_id));
   if(table==='staff'||table==='staff_private')return [];
  } else {
   if(['invoices','payments','invoice_items','credit_notes','student_packages','booking_requests'].includes(table))return [];
   const coachId=person()?.id, ownClasses=new Set(state.classes.filter(x=>x.coach_id===coachId).map(x=>x.id));
   const ownSessions=new Set(state.class_sessions.filter(x=>ownClasses.has(x.class_id)).map(x=>x.id));
   if(table==='classes')return rows.filter(r=>ownClasses.has(r.id));
   if(table==='class_sessions')return rows.filter(r=>ownSessions.has(r.id));
   if(table==='class_enrolments')return rows.filter(r=>ownClasses.has(r.class_id));
   if(table==='attendance')return rows.filter(r=>ownSessions.has(r.session_id));
   if(table==='students')return rows.filter(r=>state.class_enrolments.some(e=>e.student_id===r.id&&ownClasses.has(e.class_id)));
   if(table==='staff')return rows.filter(r=>r.id===coachId);
  }
  return rows;
 }
 const fail=message=>({error:new Error(message)});
 function from(table){
  let filters=[],mode='read',changes=null,order=null,lo=0,hi=Infinity;
  const run=async(single=false)=>{
   sync(); const includes=r=>filters.every(fn=>fn(r));
   let rows=scope(table).filter(includes);
   if(mode!=='read'){
    const p=profile(), all=state[table]||[];
    const supported=p?.role==='admin'?['class_sessions','booking_requests','attendance','session_assignments'].includes(table):
     p?.role==='parent'?['booking_requests','waitlist'].includes(table):p?.role==='coach'&&['attendance','progress_records'].includes(table);
    if(table==='profiles' && mode==='update' && p && Object.keys(changes).length===1 && ['ms','en','zh'].includes(changes.lang) && rows.length===1 && rows[0].id===p.id) { p.lang=changes.lang; persist(table,'UPDATE',p,{}); return {data:[structuredClone(p)]}; }
    if(!supported)return fail('Not enabled in the synthetic preview');
    state[table]=all;
    if(mode==='insert'){
     const batch=Array.isArray(changes)?changes:[changes];
     if(p.role==='parent'&&batch.some(r=>!state.students.some(s=>s.id===r.student_id&&s.guardian_id===p.id)))return fail('Synthetic record outside account scope');
     rows=batch.map(r=>({...r,id:crypto.randomUUID(),created_at:now()}));
     for(const r of rows){all.push(r);persist(table,'INSERT',r,{});}
    }else if(mode==='delete'){
     state[table]=all.filter(r=>!rows.includes(r));
     for(const r of rows)persist(table,'DELETE',{},r);
    }else {
     for(const r of rows){const old={...r};Object.assign(r,changes);persist(table,'UPDATE',r,old);}
    }
   }
   if(order)rows=rows.sort((a,b)=>String(a[order]??'').localeCompare(String(b[order]??'')));
   return {data:structuredClone(single?rows[0]??null:rows.slice(lo,hi+1))};
  };
  const q={select:()=>q,eq:(k,v)=>(filters.push(r=>r[k]===v),q),in:(k,v)=>(filters.push(r=>v.includes(r[k])),q),gte:(k,v)=>(filters.push(r=>r[k]>=v),q),lt:(k,v)=>(filters.push(r=>r[k]<v),q),order:k=>(order=k,q),range:(a,b)=>(lo=a,hi=b,run()),maybeSingle:()=>run(true),single:()=>run(true),
   insert:r=>(mode='insert',changes=r,q),update:r=>(mode='update',changes=r,q),delete:()=>(mode='delete',q),then:(yes,no)=>run().then(yes,no)};
  return q;
 }
 return {
  from,channel:()=>{const ch={on:(_,f,cb)=>(events.push({...f,cb}),ch),subscribe:cb=>(cb?.('SUBSCRIBED'),ch)};return ch;},
  auth:{getSession:async()=>({data:{session:session()}}),onAuthStateChange:cb=>authEvents.push(cb),
    signInWithPassword:async({email,password})=>{const p=state.profiles.find(p=>p.email===email);if(!p||password!=='synthetic-only')return fail('Use a synthetic role');sessionStorage.setItem(AUTH,p.id);return {data:{session:session()}};},
    signOut:async()=>{sessionStorage.removeItem(AUTH);authEvents.forEach(cb=>cb('SIGNED_OUT',null));return {};}},
  rpc:async(method,a={})=>{
   sync();const p=profile();if(!p)return fail('Synthetic sign-in required');
   if(method==='onboard_save'){
    if(a.p_policy){p.policy_v=a.p_policy;p.policy_at=now();}
    if(a.p_step)p.onboard_step=a.p_step;
    if(a.p_done){p.onboard_v=a.p_version;p.onboard_done_at=now();}
    if(a.p_installed!=null)p.installed=a.p_installed;
    if(a.p_notif!=null)p.notif_enabled=a.p_notif;
    persist('profiles','UPDATE',p,{});return {data:true};
   }
   if(method==='parent_onboard'){p.tc_accepted_at=now();persist('profiles','UPDATE',p,{});return {data:true};}
   if(method==='parent_update_child'){
    const k=scope('students').find(x=>x.id===a.p_student);if(!k||p.role!=='parent')return fail('Synthetic child not accessible');
    Object.assign(k,{birth_date:a.p_birth,gender:a.p_gender,medical_notes:a.p_medical,emergency_contact:a.p_emergency});persist('students','UPDATE',k,{});return {data:true};
   }
   if(method==='coach_ack_sop'||method==='coach_update_self'||method==='coach_set_bio'||method==='coach_set_availability'){
    const staff=person();if(!staff||p.role!=='coach')return fail('Synthetic coach not accessible');
    if(method==='coach_ack_sop')Object.assign(staff,{sop_ack_version:a.p_version,sop_ack_at:now()});
    if(method==='coach_update_self')Object.assign(staff,{languages:a.p_langs,qualifications:a.p_quals});
    if(method==='coach_set_bio')Object.assign(staff,{bio:a.p_bio,specialty:a.p_specialty});
    if(method==='coach_set_availability')Object.assign(staff,{availability:a.p_slots||[]});
    persist('staff','UPDATE',staff,{});return {data:true};
   }
   if(method==='parent_open_sessions')return {data:state.class_sessions.filter(x=>x.class_id==='group'&&x.status==='scheduled').map(x=>({...x,session_id:x.id,programme:'Foundation',programme_id:'foundation',categories:['U12'],capacity:6,booking_flow:'timed',booked:4,min_players:4,coach_id:'coach1',venue:'Forum SBA · Ujian'}))};
   if(method==='parent_coaches')return {data:scope('staff_directory')};
   if(method==='session_seats')return {data:2};
   return {data:[]};
  },
 };
}
