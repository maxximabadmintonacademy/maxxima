const assert = require('node:assert/strict');
const {readFileSync}=require('node:fs');
const vm=require('node:vm');
const tables={classes:[{id:'c1',title:'Small Group',programme_id:'g',venue_id:'v',start_time:'13:00',end_time:'15:00'}],class_sessions:[{id:'s1',class_id:'c1',session_date:'2026-12-20',status:'scheduled',coach_id:'coach1',court:'C5'}],programmes:[{id:'g',name:'Small Group',kind:'group',active:true}],staff:[{id:'coach1',profile_id:'p',full_name:'Coach'}],students:[{id:'regular',full_name:'Regular Player'}],attendance:[{session_id:'s1',student_id:'regular',status:'present'}],trials:[
{id:'trial1',class_id:'c1',trial_date:'2026-12-20',status:'scheduled',child_name:'Trial Alpha',coach_id:'coach1'},
{id:'trial2',class_id:'c1',trial_date:'2026-12-20',status:'done',child_name:'Trial Beta <safe>',coach_id:'coach1'},
{id:'requested',class_id:'c1',trial_date:'2026-12-20',status:'requested',child_name:'Unconfirmed'},
{id:'cancelled',class_id:'c1',trial_date:'2026-12-20',status:'cancelled',child_name:'Cancelled trial'},
{id:'wrong-class',class_id:'c2',trial_date:'2026-12-20',status:'scheduled',child_name:'Wrong class'},
{id:'wrong-date',class_id:'c1',trial_date:'2026-12-21',status:'scheduled',child_name:'Wrong date'}
]};
const s=tables.class_sessions[0], c=tables.classes[0];
const writes=[];let modal,refreshes=0;
const T=t=>tables[t]||[], byId=(t,id)=>T(t).find(x=>x.id===id);
const esc=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const ctx={T,byId,esc,console,setTimeout,setInterval:()=>0,URLSearchParams,Date,
 ACTIONS:{},INPUTS:{},VIEWS:{},CV26:{},EXTRA_TASKS:[],UI:{attDate:s.session_date},STATE:{},BANDS:[],
 S:{mode:'supabase',profile:{id:'p',role:'admin'},aSlots:[{...s,programme:'Small Group',venue:'Test Venue',coach:'Coach',date:s.session_date,start:'13:00',end:'15:00',students:[{id:'regular',name:'Regular Player'}],cap:4,waitlist:[]}]},
 venueName:()=> 'Test Venue',clsTitle:()=> 'Small Group',progName:()=> 'Small Group',progColor:()=> '#aaa',staffName:()=> 'Coach',
 enrolledIn:()=>[],livePackages:()=>[],activeStudents:()=>[],attRate:()=>null,setting:(_,f)=>f,
 dayLbl:d=>d,hm:x=>String(x??'').slice(0,5),todayISO:()=>s.session_date,parseISO:d=>new Date(d+'T00:00:00'),
 fmtDate:d=>d,fmtShort:d=>d, addDays:(d,n)=>new Date(Date.parse(d)+n*86400000).toISOString().slice(0,10), DAYS:['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'],
 toast:()=>{},app:{render(){}},openModal:x=>{modal=x},document:{querySelector:()=>null,addEventListener(){}},pageHead:()=>'', ic:()=>'', badge:()=>'',avatar:()=>'',photoAvatar:()=>'',LABEL:{},checkStrip:()=> '',F:()=>'',bandLbl:()=>'',render(){},
 update:async(t,id,data)=>{writes.push({t,id,...data});Object.assign(byId(t,id),data);},
 rpc:async(fn,data)=>{writes.push({fn,...data});Object.assign(byId('trials',data.p_trial),{status:data.p_status});},
 refresh:async()=>{refreshes++}
};
const prep=path=>readFileSync(path,'utf8').replace(/^import .*$/gm,'').replace(/^export /gm,'');
function module(path, suffix='',extra={}){return vm.runInNewContext(prep(path)+'\n'+suffix,{...ctx,...extra},{filename:path})}
const helpers=module('js/admin/sessions.js','({ attendanceTrials, trialAttendanceDone, trialAttendanceRows, trialName, openSession, rosterOf, calItems, coachIds, sTime, sCourt, sVenue, isPersonal, groupsOf })');
Object.assign(ctx,helpers);
assert.deepEqual(Array.from(ctx.attendanceTrials(s,c),t=>t.id),['trial1','trial2']);
assert.equal(ctx.trialAttendanceDone(ctx.attendanceTrials(s,c)),1);
assert.equal(ctx.attendanceTrials({...s,status:'cancelled'},c).length,0);
module('js/admin/schedule.js');module('js/admin/slots.js');
const admin=ctx.VIEWS.kehadiran();
assert.match(admin,/Regular Player/);assert.match(admin,/Trial Alpha/);assert.match(admin,/Trial Beta &lt;safe&gt;/);
assert.match(admin,/2\/3 direkod/);assert.doesNotMatch(admin,/Wrong class|Wrong date|Cancelled trial|Unconfirmed/);
ctx.S.profile.role='coach';
ctx.openSession(s.id); const coach=modal.body;
assert.match(coach,/Regular Player/);assert.match(coach,/Trial Alpha/);assert.match(coach,/Trial Beta &lt;safe&gt;/);
assert.match(coach,/data-id="trial1\|done"/);
const progress=module('js/coach/portal.js','({attendanceProgress,isDone})');
assert.equal(progress.attendanceProgress(s,c).total,3);assert.equal(progress.attendanceProgress(s,c).done,2);assert.equal(progress.isDone({s,c}),false);
ctx.ACTIONS['asl-wa'](s.id);assert.match(modal.body,/2\. Trial Alpha \(Trial\)/);assert.match(modal.body,/3\. Trial Beta &lt;safe&gt; \(Trial\)/);assert.doesNotMatch(modal.body,/5\. /);
(async()=>{await ctx.ACTIONS['sp-trial']('trial1|done');assert.equal(refreshes,1);assert.deepEqual(writes,[{fn:'coach_trial_mark',p_trial:'trial1',p_status:'done'}]);assert.equal(progress.isDone({s,c}),true);
ctx.S.profile.role='admin';
await ctx.ACTIONS['sp-trial']('trial1|no_show');assert.deepEqual(writes[1],{t:'trials',id:'trial1',status:'no_show'});assert.equal(tables.attendance.length,1);
console.log('PASS: role views, progress, clipboard, eligibility, and isolated trial writes');})().catch(err=>{console.error(err);process.exitCode=1});
