import assert from 'node:assert/strict';

const form = { addEventListener() {}, querySelector: () => null };
const modal = { innerHTML: '', classList: { add() {} } };
globalThis.window = { addEventListener() {} };
globalThis.document = { documentElement: {}, querySelector: s => s === '#modal' ? modal : form };

const { withLang } = await import('../js/i18n.js');
const { tr } = await import('../js/i18n-dom.js');
const { S } = await import('../js/data.js');
const { ACTIONS } = await import('../js/registry.js');
const { profilePackageName, profileInvoiceDescription } = await import('../js/admin/student-profile-language.js');
await import('../js/admin/students.js');

const pkg = 'Performance · 8 sesi (dibayar 9 Nov)';
const inv = 'PERFORMANCE GROUP TRAINING [Import. Status asal: Dibayar]';
const row = { id: 'student', full_name: 'Synthetic Student', status: 'active', notes: 'Nota asal <b>ujian</b> · Fleksibel' };
S.t = {
  students: [row], student_packages: [{id: 'pkg', student_id: row.id, status: 'active', price: 320,
    name: pkg, sessions_total: 8, sessions_used: 7, expires_on: '2027-01-31', schedule_mode: 'flexible'}],
  invoices: [{id: 'inv', student_id: row.id, status: 'paid', amount: 320, number: 'TEST-001', description: inv}],
};
const original = structuredClone(S.t);
for (const [lang, translatedPkg, translatedInv, classEmpty, sessions] of [
  ['en', 'Performance · 8 sessions (paid 9 Nov)', 'PERFORMANCE GROUP TRAINING [Imported. Original status: Paid]', 'Not assigned to a class yet.', '1 session left (7/8)'],
  ['zh', 'Performance · 8 节课（已付款：11月9日）', 'PERFORMANCE GROUP TRAINING ［已导入。原始状态：已付款］', '尚未分配班级。', '剩余 1 节课 (7/8)'],
  ['ms', pkg, inv, 'Belum ditempatkan dalam kelas.', '1 sesi berbaki (7/8)'],
]) {
  await withLang(lang, () => {
    const run = ACTIONS['student-view'](row.id);
    assert.ok(modal.innerHTML.includes(`<b data-noi18n>${translatedPkg}</b>`));
    assert.ok(modal.innerHTML.includes(`<span data-noi18n>${translatedInv}</span>`));
    assert.match(modal.innerHTML, /<dd data-noi18n [^>]+>Nota asal &lt;b&gt;ujian&lt;\/b&gt; · Fleksibel<\/dd>/);
    assert.match(modal.innerHTML, /TEST-001/);
    assert.match(modal.innerHTML, /RM 320/);
    assert.equal(tr('Belum ditempatkan dalam kelas.'), classEmpty);
    assert.equal(tr('1 sesi berbaki (7/8)'), sessions);
    return run;
  });
}
assert.equal(profilePackageName('Elite · 1 sesi (dibayar 4 Dis 2026)', 'en'), 'Elite · 1 session (paid 4 Dec 2026)');
assert.equal(profilePackageName('Performance · 8 sesi (Okt)', 'en'), 'Performance · 8 sessions (Oct)');
assert.equal(profilePackageName('Custom · 3 sesi (rakan)', 'en'), 'Custom · 3 sesi (rakan)');
assert.equal(profileInvoiceDescription('Manual note: Dibayar', 'en'), 'Manual note: Dibayar');
assert.deepEqual(S.t, original);
console.log('PASS: student profile rendering and translations (EN/ZH/MS); source records unchanged.');
