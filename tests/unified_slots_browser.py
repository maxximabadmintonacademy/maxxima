"""Run on the original app served locally, with zero external requests.
MAXXIMA_TEST_URL=http://127.0.0.1:8348 python3 tests/unified_slots_browser.py
"""
import os
from playwright.sync_api import sync_playwright, expect

BASE = os.environ.get("MAXXIMA_TEST_URL", "http://127.0.0.1:8348")
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.environ.get("CHROMIUM", "/usr/bin/chromium"),
                                args=["--no-sandbox"])
    ctx = browser.new_context(viewport={"width": 393, "height": 852}, timezone_id="Asia/Kuala_Lumpur",
                              service_workers="block")
    ctx.route("**/*", lambda r: r.continue_() if r.request.url.startswith(BASE + "/") else r.abort())
    ctx.route("**/js/config.js", lambda r: r.fulfill(content_type="text/javascript", body="export const CONFIG={};"))
    p = ctx.new_page()
    p.goto(BASE + "/")
    p.locator('[data-action="demo-login"][data-id="admin"]').click()
    expect(p.locator("#view")).to_be_visible()
    p.evaluate("""async () => {
      const { S } = await import('/js/data.js'), { todayISO, addDays, parseISO } = await import('/js/ui.js');
      const d = todayISO(), wed = addDays(d, ((3-parseISO(d).getDay()+7)%7)+7);
      const c = {id:'w-test', programme_id:'found-test', venue_id:'forum-test', coach_id:'coach-test',
                 weekday:3,start_time:'20:00',end_time:'22:00',active:true,capacity:5};
      S.t.programmes.push({id:'found-test',name:'Foundation QA',kind:'group',active:true});
      S.t.venues.push({id:'forum-test',name:'Forum SBA QA',active:true});
      const staff = S.t.staff.find(s => s.profile_id === 'demo-coach') || S.t.staff.find(s => s.active);
      if (staff) c.coach_id = staff.id;
      S.t.classes.push(c);
      S.t.students.push(
        {id:'fixed-test',full_name:'Fixed Learner',guardian_id:'demo-parent',status:'active',programme_id:'found-test',venue_id:'forum-test'},
        {id:'full-test',full_name:'Exhausted Learner',guardian_id:'demo-parent',status:'active',programme_id:'found-test',venue_id:'forum-test'});
      S.t.class_enrolments.push(...['fixed-test','full-test'].map(student_id=>({class_id:c.id,student_id})));
      S.t.student_packages.push(...['fixed-test','full-test'].map((student_id,i)=>({id:'p-'+i,student_id,status:'active',
        programme_id:'found-test',schedule_mode:'fixed',mode_set_at:d, sessions_total:1,sessions_used:i,name:'Foundation QA'})));
      S.t.class_sessions.push(...[wed,addDays(wed,7)].map((session_date,i)=>({id:'w-'+i,class_id:c.id,
        session_date,status:'scheduled',slot_state:'draft',court:'RC7',court_at:d,cap:5,min_students:2})),
        {id:'w-history',class_id:c.id,session_date:addDays(d,-1),status:'held'});
      S.t.attendance.push({id:'w-history-a',session_id:'w-history',student_id:'fixed-test',session_date:addDays(d,-1),status:'present'});
      S.t.class_offers.push({id:'offer-test',title:'Old class offer',status:'open',otype:'group'});
      location.hash='slot';
    }""")
    p.locator('[data-action="asl-set"][data-id="w-0|open"]').click()
    p.get_by_role("button", name="Buka & maklumkan").click()
    expect(p.locator(".asl-row").filter(has_text="Fixed Learner").filter(has_text="Foundation QA")).to_have_count(1)
    assert p.locator(".asl-row").filter(has_text="Exhausted Learner").count() == 0
    p.evaluate("""async () => {
      const {S,demoLogin} = await import('/js/data.js');
      const seed = S.demo;
      demoLogin('parent'); S.demo=seed; S.t=seed; location.hash='jadual';
      const {enterParent} = await import('/js/parent/portal.js'); await enterParent();
    }""")
    p.locator('[data-action="p-kid"][data-id="fixed-test"]').click()
    expect(p.locator("#view")).to_contain_text("RC7")
    expect(p.locator("#view")).to_contain_text("Slot tetap")
    assert p.locator("#view").get_by_text("Foundation QA · Forum SBA QA", exact=False).count() <= 2
    assert p.locator('[data-action="p-confirm"]').count() == 0
    p.locator('[data-action="p-kid"][data-id="full-test"]').click()
    expect(p.locator("#view")).not_to_contain_text("RC7")
    p.locator('.bottomnav [href="#tempah"]').click()
    expect(p.locator("#view")).to_contain_text("Slot latihan")
    expect(p.locator("#view")).not_to_contain_text("Old class offer")
    assert p.locator('[data-action="p-bk"][data-id="group"],[data-action="p-bk"][data-id="offers"]').count() == 0
    for lang, tab in [("en","Training slots"),("zh","训练时段")]:
        p.evaluate("""async (lang) => {
          const {setLang} = await import('/js/i18n.js'), {app} = await import('/js/ui.js');
          setLang(lang); app.relang();
        }""",lang)
        expect(p.locator("#view")).to_contain_text(tab)
    p.locator('.bottomnav [href="#utama"]').click()
    assert "awaiting your confirmation" not in p.locator("#view").inner_text()
    print("PASS admin opens RC7; fixed student booked, exhausted student excluded; mobile Parent Schedule, single booking path and BM/EN/中文")
    browser.close()
