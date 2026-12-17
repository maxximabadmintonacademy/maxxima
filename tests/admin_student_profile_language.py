"""Exercise the real Student Profile in isolated demo mode, at phone width."""
import os
from playwright.sync_api import sync_playwright, expect

BASE = os.environ.get("MAXXIMA_TEST_URL", "http://127.0.0.1:8348")
PKG = "Performance · 8 sesi (dibayar 9 Nov)"
INV = "PERFORMANCE GROUP TRAINING [Import. Status asal: Dibayar]"
NOTE = "Nota asal: <b>Jangan ubah</b> · Fleksibel"

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.environ.get("CHROMIUM", "/usr/bin/chromium"),
                                 args=["--no-sandbox"])
    ctx = browser.new_context(viewport={"width": 393, "height": 852},
                              timezone_id="Asia/Kuala_Lumpur", service_workers="block")
    ctx.route("**/*", lambda r: r.continue_() if r.request.url.startswith(BASE + "/") else r.abort())
    ctx.route("**/js/config.js", lambda r: r.fulfill(content_type="text/javascript",
                                                   body="export const CONFIG={};"))
    p = ctx.new_page()
    p.goto(BASE + "/")
    p.locator('[data-action="demo-login"][data-id="admin"]').click()
    expect(p.locator("#view")).to_be_visible()
    p.evaluate("""async ([name, description, notes]) => {
      const { S } = await import('/js/data.js');
      S.t.students.push({id:'language-fixture',full_name:'Profile Language QA',status:'active',notes},
                        {id:'language-empty',full_name:'Empty Profile QA',status:'active'});
      S.t.student_packages.push({id:'language-pkg',student_id:'language-fixture',status:'active',
          schedule_mode:'flexible',mode_set_at:'2026-11-09',sessions_total:8,sessions_used:7,
          expires_on:'2027-01-31',name,price:320});
      S.t.student_packages.push({id:'older-language-pkg',student_id:'language-fixture',status:'expired',
          sessions_total:8,sessions_used:7,expires_on:'2026-10-31',name:'Performance · 8 sesi (Okt)',price:320});
      S.t.invoices.push({id:'language-inv',student_id:'language-fixture',status:'paid',
          amount:320,description,number:'QA-001',issued_on:'2026-11-09'});
      location.hash='pelajar';
    }""", [PKG, INV, NOTE])
    modal = p.locator("#modal")
    for lang, title, cls, pkg, balance, inv in [
        ("en", "Student Profile", "Not assigned to a class yet.", "Performance · 8 sessions (paid 9 Nov)",
         "1 session left (7/8)", "PERFORMANCE GROUP TRAINING [Imported. Original status: Paid]"),
        ("zh", "学员资料", "尚未分配班级。", "Performance · 8 节课（已付款：11月9日）",
         "剩余 1 节课 (7/8)", "PERFORMANCE GROUP TRAINING ［已导入。原始状态：已付款］"),
        ("ms", "Profil Pelajar", "Belum ditempatkan dalam kelas.", PKG, "1 sesi berbaki (7/8)", INV),
    ]:
        p.evaluate("""async lang => (await import('/js/registry.js')).ACTIONS['set-lang'](lang)""", lang)
        p.locator('[data-action="student-view"][data-id="language-fixture"]').click()
        expect(modal.locator(".modal-head h3")).to_have_text(title)
        for value in (cls, pkg, balance, inv, NOTE, "QA-001", "RM 320"):
            expect(modal).to_contain_text(value)
        expect(modal.locator("dd b")).to_have_count(0)
        if lang == "en":
            modal.get_by_role("button", name="Package history (1) · 1 session forfeited").click()
            expect(modal).to_contain_text(pkg)
            modal.locator("summary").click()
            expect(modal).to_contain_text("Performance · 8 sessions (Oct)")
        modal.locator(".modal-foot [data-action=close-modal]").click()
    p.evaluate("""async () => (await import('/js/registry.js')).ACTIONS['set-lang']('en')""")
    p.locator('[data-action="student-view"][data-id="language-empty"]').click()
    expect(modal).to_contain_text("No active package.")
    expect(modal).to_contain_text("No invoices yet.")
    assert p.evaluate("""async () => {
      const {profilePackageName,profileInvoiceDescription} = await import('/js/admin/student-profile-language.js');
      return profilePackageName('Custom · 3 sesi (rakan)', 'en') === 'Custom · 3 sesi (rakan)'
        && profilePackageName('Elite · 1 sesi (dibayar 4 Dis 2026)', 'en') === 'Elite · 1 session (paid 4 Dec 2026)'
        && profileInvoiceDescription('Manual note: Dibayar', 'en') === 'Manual note: Dibayar';
    }""")
    assert p.evaluate("""async () => {
      const { S } = await import('/js/data.js');
      return [S.t.student_packages.find(p=>p.id==='language-pkg').name,
              S.t.invoices.find(i=>i.id==='language-inv').description,
              S.t.students.find(s=>s.id==='language-fixture').notes];
    }""") == [PKG, INV, NOTE]
    browser.close()
print("PASS: Student Profile EN/ZH/MS, package history, empty state and unchanged source records.")
