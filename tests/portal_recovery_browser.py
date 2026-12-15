"""Real app shell and JavaScript in Chromium; all API data synthetic, no network."""
import mimetypes
from pathlib import Path
import os
import re
from urllib.parse import urlsplit
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
BASE = 'http://127.0.0.1:4303/'
TODAY = datetime.now(ZoneInfo('Asia/Kuala_Lumpur')).date()
NEXT = str(TODAY + timedelta(days=1))
profile = {'id':'guardian','role':'parent','active':True,'email':'parent@demo.invalid','full_name':'Example Guardian','lang':'en','onboard_v':1,'tc_accepted_at':'2026-01-01','onboard_done_at':'2026-01-01','policy_v':999}
tables = {
 'students':[{'id':'kid','full_name':'Sample Player','guardian_id':'guardian','status':'active'}],
 'classes':[{'id':'class1','active':True,'weekday':(TODAY.weekday()+2)%7,'start_time':'09:00:00','end_time':'11:00:00','programme_id':'foundation','venue_id':'old','coach_id':'coach1'}],
 'class_enrolments':[{'id':'enr1','class_id':'class1','student_id':'kid'}],
 'class_sessions':[{'id':'session1','class_id':'class1','session_date':NEXT,'start_time':'10:00:00','end_time':'12:00:00','venue_id':'new','status':'scheduled','court':'RC7'}],
 'venues':[{'id':'old','name':'Original Court','active':True},{'id':'new','name':'Updated Court','active':True}],
 'programmes':[{'id':'foundation','name':'Foundation','kind':'group'}],
 'student_packages':[{'id':'package1','student_id':'kid','name':'Foundation 4','status':'active','schedule_mode':'fixed','sessions_total':4,'sessions_used':1,'programme_id':'foundation'}],
 'invoices':[{'id':'invoice1','student_id':'kid','status':'issued','amount':180,'number':'TEST-01','issued_on':str(TODAY),'due_date':NEXT}],
 'payments':[{'id':'payment1','invoice_id':'invoice1','status':'confirmed','amount':180}],
 'attendance':[],
 'staff':[{'id':'coach1','profile_id':'coach-user','full_name':'Sample Coach','active':True,'sop_ack_version':999}],
}
fake = """
export const createClient=()=> {
 const callbacks={};
 window.fixtureEmit=(table)=>callbacks[table]?.({eventType:'UPDATE',new:{id:'changed'}});
 const session=()=>sessionStorage.getItem('auth')?{user:{id:sessionStorage.getItem('auth')}}:null;
 function from(name){const query={select:()=>query,eq:()=>query,maybeSingle:async()=>({data:await fetch('/fixture/profile').then(x=>x.json())}),gte:()=>query,order:()=>query,range:async()=>({data:await fetch('/fixture/'+name).then(x=>x.json())})};return query;}
 return {from,rpc:async()=>({data:[]}),channel:()=>{const c={on:(_,f,cb)=>{callbacks[f.table]=cb;return c},subscribe:cb=>{cb?.('SUBSCRIBED');return c}};return c;},auth:{
 getSession:async()=>({data:{session:session()}}),onAuthStateChange:()=>{},signInWithPassword:async({email,password})=>{
   if(password!=='password-example')return {error:new Error('Invalid login credentials')};
   sessionStorage.setItem('auth',email.startsWith('coach')?'coach-user':'guardian');
   return {data:{session:session()}};
 }}};
};
"""
def run_case(p, role):
    ctx=p.new_context(viewport={'width':360,'height':800}, is_mobile=True, has_touch=True, timezone_id='Asia/Kuala_Lumpur', service_workers='block')
    delivered=[]
    def route(r):
        url=urlsplit(r.request.url)
        if 'cdn.jsdelivr.net' in url.netloc and '/@supabase/' in url.path: return r.fulfill(content_type='application/javascript',body=fake)
        if url.netloc != '127.0.0.1:4303': return r.abort()
        if url.path.startswith('/fixture/'):
            table=url.path.rsplit('/',1)[-1]; delivered.append(table)
            if table=='profile':
                record=dict(profile)
                if role=='coach': record.update(id='coach-user',role='coach',full_name='Sample Coach',email='coach@demo.invalid',sop_acked_at='2026-12-15',onboard_v=1)
                if role=='inactive': record.update(active=False)
                return r.fulfill(json=record)
            return r.fulfill(json=tables.get(table,[]))
        src=ROOT/(url.path.lstrip('/') or 'index.html')
        if not src.is_file(): return r.fulfill(status=404,body='not found')
        body=src.read_bytes()
        if url.path == '/js/config.js': body=b"export const CONFIG={SUPABASE_URL:'https://fixture.invalid',SUPABASE_ANON_KEY:'fixture',PREVIEW_READ_ONLY:true};"
        r.fulfill(body=body,content_type=mimetypes.guess_type(src.name)[0] or 'application/octet-stream')
    ctx.route('**/*',route)
    page=ctx.new_page()
    crashes=[];page.on('pageerror',lambda e: crashes.append(str(e)))
    page.goto(BASE+'?portal='+('coach' if role=='coach' else 'parent'))
    expect(page.locator('#loginForm')).to_be_visible()
    page.locator('[name=email]').fill(('coach' if role=='coach' else 'parent')+'@demo.invalid')
    page.locator('[name=password]').fill('wrong')
    page.locator('#loginForm [type=submit]').click()
    expect(page.locator('#authErr')).not_to_be_empty()
    page.locator('[name=password]').fill('password-example')
    page.locator('#loginForm [type=submit]').click()
    if role=='inactive':
        expect(page.locator('.auth h1')).to_have_text('Akaun dinyahaktifkan'); assert 'students' not in delivered; ctx.close(); return
    expect(page.locator('.bottomnav a').first).to_be_visible()
    assert page.evaluate('document.documentElement.scrollWidth === innerWidth')
    page.evaluate("location.hash='%E0%A4%A'");expect(page.locator('.bottomnav a.active')).to_be_visible()
    if role=='parent':
        page.locator('.bottomnav [href="#jadual"]').click()
        expect(page.locator('#view')).to_contain_text('Updated Court')
        expect(page.locator('#view')).to_contain_text('10:00–12:00')
        assert 'booking_requests' in delivered and 'student_packages' in delivered and 'attendance' in delivered
        page.locator('.bottomnav [href="#yuran"]').click()
        expect(page.locator('#view')).to_contain_text('TEST-01')
        expect(page.locator('#view')).to_contain_text('Paid')
        expect(page.locator('.card').filter(has=page.get_by_role('heading',name='History'))).to_contain_text('TEST-01')
        expect(page.locator('.card').filter(has=page.get_by_role('heading',name='Outstanding'))).not_to_contain_text('TEST-01')
        assert 'payments' in delivered
        page.locator('.bottomnav [href="#jadual"]').click()
        original=tables['class_sessions'][0].copy()
        tables['class_sessions'][0].update(start_time='13:00:00',end_time='15:00:00',status='cancelled')
        page.evaluate("fixtureEmit('class_sessions')")
        expect(page.locator('#view')).to_contain_text('13:00–15:00')
        tables['class_sessions'][0]=original
    else:
        page.locator('.bottomnav [href="#minggu"]').click()
        page.locator('#view').get_by_role('button',name=re.compile(r'^[A-Za-z]+ '+str((TODAY+timedelta(days=1)).day)+r'$')).click()
        expect(page.locator('#view')).to_contain_text('Updated Court')
        assert 'session_assignments' in delivered and 'coach_checkins' in delivered
        assert 'invoices' not in delivered and 'payments' not in delivered
    assert not crashes, crashes
    ctx.close()
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM', '/usr/bin/chromium'),args=['--no-sandbox'])
    for role in ('inactive','parent','coach'):
        run_case(browser,role)
        print(role+' mobile browser flow passed',flush=True)
    browser.close()
