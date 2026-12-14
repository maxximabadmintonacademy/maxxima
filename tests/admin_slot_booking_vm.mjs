import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import vm from 'node:vm';

const source=readFileSync(new URL('../js/admin/slot-booking.js',import.meta.url),'utf8').replace(/^import .*;\n/gm,'');
const today=()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');};
const add=(n)=>{const d=new Date(today()+'T12:00:00');d.setDate(d.getDate()+n);return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');};
const future=new Date(Date.now()+24*3600000);
const date=[future.getFullYear(),String(future.getMonth()+1).padStart(2,'0'),String(future.getDate()).padStart(2,'0')].join('-');
const time=String(future.getHours()).padStart(2,'0')+':'+String(future.getMinutes()).padStart(2,'0');
const endTime=String((future.getHours()+1)%24).padStart(2,'0')+':'+String(future.getMinutes()).padStart(2,'0');
const staff=[{id:'coach-1',full_name:'Coach One',active:true},{id:'coach-2',full_name:'Coach Two',active:true}];
const students=Array.from({length:6},(_,i)=>({id:'student-'+(i+1),full_name:'Player '+(i+1),status:'active'}));
const tables={
  classes:[{id:'class-1',programme_id:'prog-f',venue_id:'venue-1',coach_id:'coach-1',capacity:6,min_students:4,active:true,start_time:time,end_time:endTime,weekday:new Date(date+'T12:00:00').getDay()},{id:'class-2',programme_id:'prog-f',venue_id:'venue-1',coach_id:'coach-1',capacity:6,min_students:4,active:true,start_time:time,end_time:endTime,weekday:new Date(date+'T12:00:00').getDay()}],
  programmes:[{id:'prog-f',name:'Foundation',kind:'group'}],
  venues:[{id:'venue-1',name:'GoTeam'}],
  staff,students,
  class_sessions:[
    {id:'session-under',class_id:'class-1',session_date:date,status:'scheduled',coach_id:'coach-1',venue_id:'venue-1',start_time:time,end_time:endTime,slot_state:'open',age_band:'5-8'},
    {id:'session-ok',class_id:'class-2',session_date:date,status:'scheduled',coach_id:'coach-1',venue_id:'venue-1',start_time:time,end_time:endTime,slot_state:'open',age_band:'5-8'}
  ],
  class_enrolments:[1,2,3].map(i=>({id:'enr-'+i,class_id:'class-1',student_id:'student-'+i})),
  attendance:[],slot_asks:[
    {id:'ask-under',session_id:'session-under',coach_id:'coach-1',start_time:time,end_time:endTime,status:'opened',created_at:new Date().toISOString()},
    {id:'ask-ok',session_id:'session-ok',coach_id:'coach-1',start_time:time,end_time:endTime,status:'opened',created_at:new Date().toISOString()}
  ],
  slot_waitlist:[],staff_avail_dates:[]
};
tables.class_enrolments.push({id:'enr-4',class_id:'class-2',student_id:'student-1'});
tables.class_enrolments.push({id:'enr-5',class_id:'class-2',student_id:'student-2'});
tables.class_enrolments.push({id:'enr-6',class_id:'class-2',student_id:'student-3'});
tables.class_enrolments.push({id:'enr-7',class_id:'class-2',student_id:'student-4'});
const S={mode:'demo',t:tables};
const VIEWS={},ACTIONS={};
const events={toasts:[],modal:null,confirm:null};
const byId=(t,id)=>tables[t]?.find(x=>x.id===id);
const T=n=>tables[n]||[];
const ctx={
  S,VIEWS,ACTIONS,T,byId,
  insert:async(t,row)=>{const x={id:t+'-'+(tables[t].length+1),...row};tables[t].push(x);return x;},
  update:async(t,id,patch)=>{const x=byId(t,id);Object.assign(x,patch);return x;},
  ic:()=>'',esc:x=>String(x??''),F:(l,n,o={})=>'<label>'+l+'<input name="'+n+'"></label>',val:x=>x||null,
  app:{render(){}},toast:(m,b=false)=>events.toasts.push({m,b}),
  openModal:x=>{events.modal=x;},confirmModal:x=>{events.confirm=x;},
  pageHead:(a,b,c)=>'<header>'+a+b+c+'</header>',hm:x=>String(x||'').slice(0,5),
  todayISO:today,addDays:(s,n)=>{const d=new Date(s+'T12:00:00');d.setDate(d.getDate()+n);return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');},
  fmtDate:x=>x,venueName:id=>byId('venues',id)?.name||'—',progName:id=>byId('programmes',id)?.name||'—',staffName:id=>byId('staff',id)?.full_name||'—',
  activeEnrolledIds:id=>T('class_enrolments').filter(e=>e.class_id===id&&byId('students',e.student_id)?.status==='active').map(e=>e.student_id),
  Date
};
vm.runInNewContext(source,ctx);
const html=VIEWS.slotbooking();
assert.match(html,/Slot & Tempahan/);
assert.match(html,/3\/6/); // three fixed-enrolment students are counted for the under-minimum session
assert.match(html,/Belum cukup minimum/); // under-minimum slot is gated at T-48
ACTIONS['sb-min-review']('session-under');
assert.match(events.modal.body,/membatalkan slot atau menggabungkan/);
ACTIONS['sb-close']('session-under');
assert.match(events.toasts.at(-1).m,/Belum cukup minimum/);
ACTIONS['sb-court']('session-under');
assert.match(events.toasts.at(-1).m,/minimum pelajar/);
ACTIONS['sb-close']('session-ok');
assert.ok(events.confirm,'a session meeting the minimum can proceed to owner confirmation');
await events.confirm.onOk();
assert.equal(byId('class_sessions','session-ok').slot_state,'closed');
console.log('PASS: slot dashboard, minimum threshold, court booking guard and T-48 owner confirmation');
