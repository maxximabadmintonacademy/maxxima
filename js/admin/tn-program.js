// Program acara kejohanan (siri bulanan FLYTE): aliran kerja, dokumen, kewangan (bajet vs sebenar), harga berperingkat.
import { ACTIONS, INPUTS } from '../registry.js';
import { S, insert, update, remove } from '../data.js';
import { ic, esc, F, RM, sum, num, val, badge, UI, app, toast, openModal, confirmModal, fmtDate, fmtShort, todayISO, addDays } from '../ui.js';
import { T, byId, entryLabel } from './helpers.js';
import { uploadMedia, privateUrl } from '../media.js';

const catsOf = tid => T('tournament_categories').filter(c => c.tournament_id === tid);
const entriesOfT = tid => { const ids = new Set(catsOf(tid).map(c => c.id)); return T('tournament_entries').filter(e => ids.has(e.category_id)); };
const tasksOf = tid => T('tournament_tasks').filter(x => x.tournament_id === tid).sort((a, b) => (a.due_date || '9999').localeCompare(b.due_date || '9999') || a.sort - b.sort);
const docsOf = tid => T('tournament_docs').filter(x => x.tournament_id === tid);
const budgetOf = tid => T('tournament_budget').filter(x => x.tournament_id === tid).sort((a, b) => a.sort - b.sort);
const expOf = tid => T('expenses').filter(x => x.tournament_id === tid);

/* ---------------------------------------------------------------------
   HARGA BERPERINGKAT — sama seperti public.tn_fee() di pangkalan data
   --------------------------------------------------------------------- */
export function feeFor(t, c, d = todayISO()) {
  const dbl = (c?.kind || 'singles') === 'doubles', nz = v => (v === null || v === undefined || v === '' ? null : Number(v));
  const base = nz(c?.fee) ?? (dbl ? nz(t.entry_fee_doubles) : null) ?? nz(t.entry_fee) ?? 0;
  const e = nz(dbl ? t.early_fee_doubles : t.early_fee), l = nz(dbl ? t.late_fee_doubles : t.late_fee);
  if (e != null && t.early_deadline && d <= t.early_deadline) return { fee: e, tier: 'early', base, early: e, late: l };
  if (l != null && t.late_from && d >= t.late_from) return { fee: l, tier: 'late', base, early: e, late: l };
  return { fee: base, tier: 'normal', base, early: e, late: l };
}
export const TIER = { early: 'Early bird', normal: 'Biasa', late: 'Lewat' };
/** Ringkasan harga untuk kepala kejohanan. */
export function feeSummary(t) {
  const row = (lbl, b, e, l) => b == null && e == null ? '' : `<span style="white-space:nowrap"><b style="color:var(--ink)">${lbl}</b> ${e != null ? `${RM(e)} early bird · ` : ''}${RM(b)}${l != null ? ` · ${RM(l)} lewat` : ''}</span>`;
  const s = row('Perseorangan', t.entry_fee, t.early_fee, t.late_fee), d = t.entry_fee_doubles != null ? row('Beregu', t.entry_fee_doubles, t.early_fee_doubles, t.late_fee_doubles) : '';
  const now = catsOf(t.id).length ? feeFor(t, catsOf(t.id)[0]).tier : 'normal';
  return [s, d].filter(Boolean).join(' &nbsp;|&nbsp; ') + (t.early_deadline && t.early_fee != null ? ` <span class="muted">· early bird hingga ${fmtShort(t.early_deadline)}</span>` : '') + (t.late_from && t.late_fee != null ? ` <span class="muted">· lewat mulai ${fmtShort(t.late_from)}</span>` : '') + ` <span class="badge ${now === 'early' ? 'b-ok' : now === 'late' ? 'b-bad' : 'b-muted'}">Kini: ${TIER[now]}</span>`;
}

/* ---------------------------------------------------------------------
   TEMPLAT PROGRAM (aliran 6 minggu, dokumen, bajet)
   --------------------------------------------------------------------- */
const PHASES = [['persediaan', 'Persediaan', 'Minggu −6 hingga −5'], ['promosi', 'Promosi & pendaftaran', 'Minggu −5 hingga tutup'], ['pendaftaran', 'Tutup & cabutan', 'Minggu −1'], ['hari', 'Hari pertandingan', 'Hari H'], ['selepas', 'Selepas acara', 'Minggu +1']];
const PH = Object.fromEntries(PHASES.map(([k, l]) => [k, l]));
function taskTemplate(t) {
  const D = t.start_date || addDays(todayISO(), 42), at = n => addDays(D, n), cl = t.registration_deadline || at(-7);
  const L = [
    ['persediaan', 'Tempah gelanggang & sahkan tarikh dengan pusat sukan', at(-42), 'Deodoryn'],
    ['persediaan', 'Kunci penaja bulu tangkis & hadiah barangan', at(-42), 'Deodoryn'],
    ['persediaan', 'Sahkan kategori, format & peraturan', at(-40), 'Coach Muhaimin'],
    ['persediaan', 'Siapkan bajet acara (tab Kewangan)', at(-38), 'Deodoryn'],
    ['promosi', 'Reka poster utama, poster hadiah & poster peraturan (English + 中文)', at(-36), 'Pemasaran'],
    ['promosi', 'Terbitkan halaman pendaftaran awam & buka pendaftaran', at(-35), 'Admin'],
    ['promosi', 'Mula iklan Facebook / Instagram', at(-33), 'Pemasaran'],
    ['promosi', 'Hantar poster ke kumpulan WhatsApp kelab, sekolah & ibu bapa', at(-28), 'Pemasaran'],
    ['promosi', 'Video promosi daripada latihan akademi', at(-21), 'Pemasaran'],
    ...(t.early_deadline ? [['promosi', 'Peringatan: early bird tamat ' + fmtShort(t.early_deadline), addDays(t.early_deadline, -2), 'Pemasaran']] : []),
    ...(t.late_from ? [['promosi', 'Kemas kini poster: harga lewat bermula ' + fmtShort(t.late_from), addDays(t.late_from, -1), 'Pemasaran']] : []),
    ['promosi', 'Sahkan bukti bayaran setiap hari (tab Peserta & Bayaran)', cl, 'Admin'],
    ['pendaftaran', 'Tutup pendaftaran & semak kelayakan peserta', cl, 'Admin'],
    ['pendaftaran', 'Jana cabutan & jadual perlawanan', at(-6), 'Coach Muhaimin'],
    ['pendaftaran', 'Hantar jadual ke peserta / kumpulan WhatsApp', at(-5), 'Admin'],
    ['pendaftaran', 'Sahkan pengadil & petugas gelanggang', at(-4), 'Coach Muhaimin'],
    ['pendaftaran', 'Sedia medal, trofi, hadiah & baucar kelas percubaan', at(-3), 'Deodoryn'],
    ['hari', 'Persediaan gelanggang: banner, meja daftar, PA, peti kecemasan', at(-1), 'Semua'],
    ['hari', 'Daftar masuk 7.30 pagi & meja keputusan', D, 'Admin'],
    ['hari', 'Gerai akademi: kod QR kelas percubaan & baucar', D, 'Admin'],
    ['hari', 'Penyampaian hadiah, gambar & video', D, 'Pemasaran'],
    ['selepas', 'Terbit keputusan & benarkan sijil', at(2), 'Admin'],
    ['selepas', 'Video sorotan & gambar di media sosial', at(3), 'Pemasaran'],
    ['selepas', 'Susulan WhatsApp ibu bapa yang ambil baucar percubaan', at(7), 'Admin'],
    ['selepas', 'Tutup akaun: rekod perbelanjaan sebenar & bandingkan bajet', at(7), 'Deodoryn'],
  ];
  return L.map(([phase, title, due_date, owner], i) => ({ tournament_id: t.id, phase, title, due_date, owner, sort: i }));
}
const DOC_KINDS = [['poster', 'Poster'], ['peraturan', 'Peraturan'], ['bajet', 'Bajet / kewangan'], ['tempahan', 'Tempahan gelanggang'], ['penaja', 'Penaja'], ['permit', 'Permit / insurans'], ['petugas', 'Pengadil & petugas'], ['jadual', 'Cabutan & jadual'], ['keputusan', 'Keputusan'], ['lain', 'Lain-lain']];
const DK = Object.fromEntries(DOC_KINDS);
const DOC_ST = { draf: ['Draf', 'b-warn'], siap: ['Siap', 'b-ok'], dihantar: ['Dihantar / diterbit', 'b-info'] };
function docTemplate(t) {
  return [['poster', 'Poster utama (English)'], ['poster', 'Poster utama (中文)'], ['poster', 'Poster hadiah'], ['peraturan', 'Poster & dokumen peraturan'],
    ['tempahan', 'Pengesahan tempahan gelanggang'], ['penaja', 'Surat / perjanjian penaja'], ['petugas', 'Senarai pengadil & petugas'], ['jadual', 'Cabutan & jadual perlawanan'], ['keputusan', 'Keputusan & senarai pemenang']]
    .map(([kind, title]) => ({ tournament_id: t.id, kind, title, status: 'draf' }));
}
/* Bajet contoh daripada rangka program (150 penyertaan) — boleh diubah */
function budgetTemplate(t) {
  const s = Number(t.entry_fee || 80), d = Number(t.entry_fee_doubles || 150);
  return [
    ['income', `Yuran perseorangan`, `120 penyertaan × ${RM(s)}`, 120 * s, null],
    ['income', `Yuran beregu`, `30 pasangan × ${RM(d)}`, 30 * d, null],
    ['income', 'Penaja tunai', 'Seorang penaja tempatan', 1000, null],
    ['income', 'Untung jersi', '60 helai × (RM35 − RM20)', 900, null],
    ['income', 'Sewa gerai', '2 gerai × RM150', 300, null],
    ['expense', 'Sewa gelanggang', '10 gelanggang × 10 jam × RM20', 2000, 'court'],
    ['expense', 'Bulu tangkis', '25 tiub × RM95', 2375, 'shuttle'],
    ['expense', 'Hadiah tunai', 'Juara & naib juara setiap kategori', 2740, 'tournament'],
    ['expense', 'Medal & trofi', '56 medal × RM8 + 11 trofi × RM35', 833, 'tournament'],
    ['expense', 'Pengadil & petugas', '8 orang × RM100', 800, 'coach'],
    ['expense', 'Iklan media sosial', 'Facebook & Instagram', 400, 'marketing'],
    ['expense', 'Jurugambar', 'Gambar & video', 300, 'marketing'],
    ['expense', 'Lain-lain', 'Air, peti kecemasan, cetakan, PA', 300, 'other'],
  ].map(([kind, item, basis, planned, exp_category], i) => ({ tournament_id: t.id, kind, item, basis, planned, exp_category, sort: i }));
}
export async function seedProgram(t, parts = ['tasks', 'docs', 'budget']) {
  if (parts.includes('tasks') && !tasksOf(t.id).length) await insert('tournament_tasks', taskTemplate(t));
  if (parts.includes('docs') && !docsOf(t.id).length) await insert('tournament_docs', docTemplate(t));
  if (parts.includes('budget') && !budgetOf(t.id).length) await insert('tournament_budget', budgetTemplate(t));
}
const missing = tbl => S.missingTables?.has(tbl) ? `<div class="card empty">Jadual <code>${tbl}</code> belum wujud. Jalankan migrasi <code>20261203_tn_program.sql</code>.</div>` : '';

/* ---------------------------------------------------------------------
   TAB: ALIRAN KERJA
   --------------------------------------------------------------------- */
export function tabFlow(t) {
  const m = missing('tournament_tasks'); if (m) return m;
  const L = tasksOf(t.id), done = L.filter(x => x.done).length, today = todayISO();
  if (!L.length) return `<div class="card empty"><div style="font-size:15px;font-weight:700;color:var(--ink);margin-bottom:6px">Belum ada aliran kerja</div>Jana senarai tugas standard 6 minggu (persediaan → promosi → cabutan → hari H → selepas acara), dikira daripada tarikh pertandingan.<div style="margin-top:14px"><button class="btn primary" data-action="tp-seed" data-id="${t.id}" data-key="tasks">${ic('list', 'sm')} Jana aliran kerja standard</button></div></div>`;
  const late = L.filter(x => !x.done && x.due_date && x.due_date < today), next = L.find(x => !x.done);
  return `<div class="kv-mini mb"><div><b>${done}/${L.length}</b><small>Tugasan siap</small></div><div><b style="color:${late.length ? 'var(--bad)' : 'inherit'}">${late.length}</b><small>Lewat</small></div><div><b style="font-size:14px">${next ? esc(next.title) : 'Semua siap ✓'}</b><small>${next?.due_date ? 'Seterusnya · ' + fmtShort(next.due_date) : 'Seterusnya'}</small></div></div>
  <div class="bar lg mb"><span style="width:${Math.round(done / L.length * 100)}%;background:var(--ok)"></span></div>
  <div class="actions mb"><button class="btn sm primary" data-action="tp-task-add" data-id="${t.id}">${ic('plus', 'sm')} Tambah tugasan</button></div>
  ${PHASES.map(([k, l, when]) => { const G = L.filter(x => x.phase === k); if (!G.length) return ''; return `<div class="card mb"><div class="card-head"><h3>${l} <span class="muted" style="font-weight:400;font-size:12.5px">${when}</span></h3><span class="muted" style="font-size:12px">${G.filter(x => x.done).length}/${G.length}</span></div>
    <div class="table-wrap"><table><tbody>${G.map(x => { const lt = !x.done && x.due_date && x.due_date < today; return `<tr>
      <td style="width:34px"><input type="checkbox" ${x.done ? 'checked' : ''} data-on-change="tp-task-done" data-key="${x.id}" style="width:18px;height:18px"></td>
      <td style="${x.done ? 'text-decoration:line-through;color:var(--muted)' : ''}"><b style="font-weight:600">${esc(x.title)}</b>${x.notes ? `<div class="muted" style="font-size:12px">${esc(x.notes)}</div>` : ''}</td>
      <td style="width:120px;white-space:nowrap;font-size:12.5px;${lt ? 'color:var(--bad);font-weight:700' : ''}">${x.due_date ? fmtShort(x.due_date) : '—'}${lt ? ' · lewat' : ''}</td>
      <td style="width:150px;font-size:12.5px">${esc(x.owner || '')}</td>
      <td style="width:56px;white-space:nowrap"><button class="btn sm" data-action="tp-task-edit" data-id="${x.id}">${ic('edit', 'sm')}</button></td></tr>`; }).join('')}</tbody></table></div></div>`; }).join('')}`;
}
const taskForm = x => `<div class="form-grid">${F('Tugasan', 'title', { value: x?.title, req: true, full: true })}${F('Fasa', 'phase', { value: x?.phase || 'persediaan', opts: PHASES.map(([k, l]) => [k, l]) })}${F('Tarikh akhir', 'due_date', { type: 'date', value: x?.due_date })}${F('Pemilik', 'owner', { value: x?.owner, ph: 'cth. Admin / Coach Muhaimin' })}${F('Catatan', 'notes', { value: x?.notes, full: true })}</div>`;
const taskPatch = d => ({ title: d.title.trim(), phase: d.phase, due_date: val(d.due_date), owner: val(d.owner), notes: val(d.notes) });

/* ---------------------------------------------------------------------
   TAB: DOKUMEN
   --------------------------------------------------------------------- */
export function tabDocs(t) {
  const m = missing('tournament_docs'); if (m) return m;
  const L = docsOf(t.id).sort((a, b) => DOC_KINDS.findIndex(k => k[0] === a.kind) - DOC_KINDS.findIndex(k => k[0] === b.kind) || a.title.localeCompare(b.title));
  return `<div class="card"><div class="card-head" style="flex-wrap:wrap;gap:8px"><div><h3>Dokumen acara</h3><div class="sub">Pautan (Google Drive, Claude Docs, Canva) atau fail peribadi — hanya admin boleh buka.</div></div>
    <div class="actions">${!L.length ? `<button class="btn sm" data-action="tp-seed" data-id="${t.id}" data-key="docs">Jana senarai dokumen standard</button>` : ''}<button class="btn sm primary" data-action="tp-doc-add" data-id="${t.id}">${ic('plus', 'sm')} Tambah dokumen</button></div></div>
  <div class="table-wrap"><table><thead><tr><th>Dokumen</th><th>Jenis</th><th>Status</th><th>Buka</th><th></th></tr></thead><tbody>${L.map(x => { const [sl, st] = DOC_ST[x.status] || DOC_ST.draf; return `<tr>
    <td><b>${esc(x.title)}</b>${x.notes ? `<div class="muted" style="font-size:12px">${esc(x.notes)}</div>` : ''}</td><td style="font-size:12.5px">${esc(DK[x.kind] || x.kind)}</td>
    <td><select class="att-select" data-on-change="tp-doc-status" data-key="${x.id}">${Object.entries(DOC_ST).map(([k, [l]]) => `<option value="${k}" ${x.status === k ? 'selected' : ''}>${l}</option>`).join('')}</select> <span class="badge ${st}" style="display:none">${sl}</span></td>
    <td style="white-space:nowrap">${x.url ? `<a class="btn sm" target="_blank" rel="noopener" href="${esc(x.url)}">Pautan</a> ` : ''}${x.file_path ? `<button class="btn sm" data-action="tp-doc-open" data-id="${x.id}">Fail</button>` : ''}${!x.url && !x.file_path ? '<span class="muted" style="font-size:12px">belum ada</span>' : ''}</td>
    <td style="white-space:nowrap"><button class="btn sm" data-action="tp-doc-edit" data-id="${x.id}">${ic('edit', 'sm')}</button></td></tr>`; }).join('') || `<tr><td colspan="5" class="empty">Belum ada dokumen.</td></tr>`}</tbody></table></div></div>`;
}
const docForm = x => `<div class="form-grid">${F('Tajuk', 'title', { value: x?.title, req: true, full: true })}${F('Jenis', 'kind', { value: x?.kind || 'lain', opts: DOC_KINDS })}${F('Status', 'status', { value: x?.status || 'draf', opts: Object.entries(DOC_ST).map(([k, [l]]) => [k, l]) })}
  ${F('Pautan (URL)', 'url', { value: x?.url, full: true, ph: 'https://…' })}<label class="f full">Fail (PDF / gambar / dokumen, maks 20MB)${x?.file_path ? ' — ada, pilih semula untuk ganti' : ''}<input type="file" name="file"></label>${F('Catatan', 'notes', { value: x?.notes, full: true })}</div>`;
async function docPatch(d, tid) {
  const row = { title: d.title.trim(), kind: d.kind, status: d.status, url: val(String(d.url || '').trim()), notes: val(d.notes) };
  if (row.url && !/^https?:\/\//i.test(row.url)) throw new Error('Pautan mesti bermula dengan https://');
  if (d.file && d.file.size) row.file_path = 'admin-docs::' + await uploadMedia('admin-docs', 'tournament/' + tid, d.file, { maxMB: 20 });
  return row;
}

/* ---------------------------------------------------------------------
   TAB: KEWANGAN (bajet vs sebenar)
   --------------------------------------------------------------------- */
function entryIncome(t) {
  const es = entriesOfT(t.id), paidLike = e => ['paid', 'refunded'].includes(e.pay_status) || (e.student_id && byId('invoices', e.invoice_id)?.status === 'paid');
  const amt = e => Number(e.amount ?? (e.invoice_id ? byId('invoices', e.invoice_id)?.amount : null) ?? t.entry_fee ?? 0);
  const gross = sum(es.filter(paidLike), amt), refunds = sum(es, e => e.refund_amount || 0);
  const live = es.filter(e => e.status !== 'withdrawn'), owed = sum(live.filter(e => !paidLike(e) && e.pay_status !== 'waived'), amt);
  const tiers = ['early', 'normal', 'late'].map(k => { const g = live.filter(e => (e.fee_tier || 'normal') === k); return [k, g.length, sum(g, amt)]; });
  return { collected: gross - refunds, owed, refunds, tiers, n: live.length };
}
export function tabFinance(t) {
  const m = missing('tournament_budget'); if (m) return m;
  const B = budgetOf(t.id), E = expOf(t.id), inc = entryIncome(t);
  const isFeeLine = b => b.kind === 'income' && /yuran|entry fee/i.test(b.item);
  const actualOf = b => b.kind === 'expense' ? (E.some(x => x.tournament_budget_id === b.id) ? sum(E.filter(x => x.tournament_budget_id === b.id), x => x.amount) : null) : isFeeLine(b) ? null : (b.actual == null ? null : Number(b.actual));
  const IN = B.filter(b => b.kind === 'income'), EX = B.filter(b => b.kind === 'expense'), loose = E.filter(x => !x.tournament_budget_id || !B.some(b => b.id === x.tournament_budget_id));
  const pIn = sum(IN, b => b.planned), pEx = sum(EX, b => b.planned);
  const aIn = inc.collected + sum(IN.filter(b => !isFeeLine(b)), b => b.actual || 0), aEx = sum(E, x => x.amount);
  const avgFee = Number(t.entry_fee || 80), fixed = pEx, breakEven = avgFee ? Math.ceil((fixed - sum(IN.filter(b => !isFeeLine(b)), b => b.planned)) / avgFee) : 0;
  if (!B.length) return `<div class="card empty"><div style="font-size:15px;font-weight:700;color:var(--ink);margin-bottom:6px">Belum ada bajet</div>Jana bajet contoh (150 penyertaan) daripada rangka program, kemudian ubah ikut sebut harga sebenar. Perbelanjaan sebenar direkod terus ke <b>Perbelanjaan</b> akademi dan dikira di sini.<div style="margin-top:14px"><button class="btn primary" data-action="tp-seed" data-id="${t.id}" data-key="budget">Jana bajet contoh</button></div></div>`;
  const row = b => { const a = actualOf(b), diff = a == null ? null : (b.kind === 'income' ? a - b.planned : b.planned - a); return `<tr>
    <td><b style="font-weight:600">${esc(b.item)}</b>${b.basis ? `<div class="muted" style="font-size:12px">${esc(b.basis)}</div>` : ''}</td><td class="num">${RM(b.planned)}</td>
    <td class="num">${isFeeLine(b) ? '<span class="muted" style="font-size:12px">auto (lihat atas)</span>' : a == null ? '<span class="muted">—</span>' : RM(a)}</td>
    <td class="num" style="color:${diff == null ? 'inherit' : diff >= 0 ? 'var(--ok)' : 'var(--bad)'}">${diff == null ? '' : (diff >= 0 ? '+' : '−') + RM(Math.abs(diff))}</td>
    <td style="white-space:nowrap">${b.kind === 'expense' ? `<button class="btn sm" data-action="tp-exp-add" data-id="${b.id}">${ic('plus', 'sm')} Rekod belanja</button> ` : !isFeeLine(b) ? `<button class="btn sm" data-action="tp-inc-actual" data-id="${b.id}">Isi sebenar</button> ` : ''}<button class="btn sm" data-action="tp-bud-edit" data-id="${b.id}">${ic('edit', 'sm')}</button></td></tr>`; };
  const tbl = (title, L, kind) => `<div class="card mb"><div class="card-head"><h3>${title}</h3><button class="btn sm" data-action="tp-bud-add" data-id="${t.id}" data-key="${kind}">${ic('plus', 'sm')} Tambah baris</button></div>
    <div class="table-wrap"><table><thead><tr><th>Perkara</th><th class="num">Bajet</th><th class="num">Sebenar</th><th class="num">Beza</th><th></th></tr></thead><tbody>${L.map(row).join('')}
    <tr><td><b>Jumlah</b></td><td class="num"><b>${RM(sum(L, b => b.planned))}</b></td><td class="num"><b>${RM(kind === 'income' ? aIn : sum(EX, b => actualOf(b) || 0))}</b></td><td></td><td></td></tr></tbody></table></div></div>`;
  return `<div class="kv-mini mb"><div><b>${RM(pIn - pEx)}</b><small>Untung dibajet</small></div><div><b style="color:${aIn - aEx >= 0 ? 'var(--ok)' : 'var(--bad)'}">${RM(aIn - aEx)}</b><small>Untung semasa (sebenar)</small></div>
    <div><b>${RM(aIn)}</b><small>Hasil sebenar</small></div><div><b>${RM(aEx)}</b><small>Belanja sebenar</small></div><div><b>${inc.n}</b><small>Penyertaan aktif</small></div><div><b>${breakEven > 0 ? breakEven : 0}</b><small>Penyertaan untuk pulang modal (≈ ${RM(avgFee)})</small></div></div>
  <div class="card card-pad mb"><h3 style="font-size:14.5px;margin-bottom:8px">Yuran penyertaan (auto daripada pendaftaran)</h3>
    <div class="kv-mini"><div><b>${RM(inc.collected)}</b><small>Kutipan bersih (selepas refund ${RM(inc.refunds)})</small></div><div><b>${RM(inc.owed)}</b><small>Belum bayar</small></div>
    ${inc.tiers.map(([k, n, a]) => `<div><b>${n} · ${RM(a)}</b><small>${TIER[k]}</small></div>`).join('')}</div></div>
  ${tbl('Hasil', IN, 'income')}${tbl('Perbelanjaan', EX, 'expense')}
  ${loose.length ? `<div class="card mb"><div class="card-head"><h3>Perbelanjaan lain (tiada baris bajet)</h3></div><div class="table-wrap"><table><tbody>${loose.map(x => `<tr><td>${fmtShort(x.spent_on)}</td><td>${esc(x.description)}</td><td class="num">${RM(x.amount)}</td></tr>`).join('')}</tbody></table></div></div>` : ''}
  <p class="muted" style="font-size:12.5px">Perbelanjaan sebenar disimpan dalam <a href="#perbelanjaan">Perbelanjaan</a> akademi (bertanda kejohanan ini), jadi ia juga masuk laporan untung rugi akademi.</p>`;
}
const budForm = (b, kind) => `<div class="form-grid">${F('Perkara', 'item', { value: b?.item, req: true, full: true })}${F('Jenis', 'kind', { value: b?.kind || kind || 'expense', opts: [['income', 'Hasil'], ['expense', 'Perbelanjaan']] })}${F('Bajet (RM)', 'planned', { type: 'number', step: '0.01', value: b?.planned ?? '' , req: true })}
  ${F('Asas kiraan', 'basis', { value: b?.basis, full: true, ph: 'cth. 10 gelanggang × 10 jam × RM20' })}${F('Kategori perbelanjaan', 'exp_category', { value: b?.exp_category || 'tournament', opts: [['court', 'Sewa court'], ['shuttle', 'Bulu tangkis'], ['tournament', 'Kejohanan'], ['coach', 'Upah coach / petugas'], ['equipment', 'Peralatan'], ['marketing', 'Pemasaran'], ['transport', 'Pengangkutan'], ['admin', 'Pentadbiran'], ['other', 'Lain-lain']] })}${F('Susunan', 'sort', { type: 'number', value: b?.sort ?? 0 })}</div>`;
const budPatch = d => ({ item: d.item.trim(), kind: d.kind, planned: num(d.planned) || 0, basis: val(d.basis), exp_category: d.kind === 'expense' ? d.exp_category : null, sort: num(d.sort) || 0 });

/* ---------------------------------------------------------------------
   TINDAKAN
   --------------------------------------------------------------------- */
Object.assign(INPUTS, {
  'tp-task-done': async (v, el) => { const on = el.checked; await update('tournament_tasks', el.dataset.key, { done: on, done_at: on ? new Date().toISOString() : null }); app.render(); },
  'tp-doc-status': async (v, el) => { await update('tournament_docs', el.dataset.key, { status: v }); toast('Status dokumen dikemas kini'); app.render(); },
});
Object.assign(ACTIONS, {
  'tp-seed': async (id, el) => { await seedProgram(byId('tournaments', id), [el.dataset.key]); toast('Templat dijana — ubah ikut keperluan'); app.render(); },
  'tp-task-add': tid => openModal({ title: 'Tambah tugasan', body: taskForm(), onSubmit: async d => { await insert('tournament_tasks', { tournament_id: tid, ...taskPatch(d), sort: 99 }); toast('Tugasan ditambah'); app.render(); } }),
  'tp-task-edit': id => { const x = byId('tournament_tasks', id); openModal({ title: 'Edit tugasan', body: taskForm(x) + `<div style="margin-top:12px"><button type="button" class="btn sm danger-o" data-action="tp-task-del" data-id="${id}">${ic('trash', 'sm')} Padam</button></div>`, onSubmit: async d => { await update('tournament_tasks', id, taskPatch(d)); toast('Disimpan'); app.render(); } }); },
  'tp-task-del': id => confirmModal({ title: 'Padam tugasan?', message: esc(byId('tournament_tasks', id)?.title || ''), ok: 'Padam', danger: true, onOk: async () => { await remove('tournament_tasks', id); app.render(); } }),
  'tp-doc-add': tid => openModal({ title: 'Tambah dokumen', body: docForm(), onSubmit: async d => { await insert('tournament_docs', { tournament_id: tid, ...await docPatch(d, tid) }); toast('Dokumen ditambah'); app.render(); } }),
  'tp-doc-edit': id => { const x = byId('tournament_docs', id); openModal({ title: 'Edit dokumen', body: docForm(x) + `<div style="margin-top:12px"><button type="button" class="btn sm danger-o" data-action="tp-doc-del" data-id="${id}">${ic('trash', 'sm')} Padam</button></div>`, onSubmit: async d => { await update('tournament_docs', id, await docPatch(d, x.tournament_id)); toast('Disimpan'); app.render(); } }); },
  'tp-doc-del': id => confirmModal({ title: 'Padam dokumen?', message: esc(byId('tournament_docs', id)?.title || ''), ok: 'Padam', danger: true, onOk: async () => { await remove('tournament_docs', id); app.render(); } }),
  'tp-doc-open': async id => { const u = await privateUrl(byId('tournament_docs', id).file_path); if (!u) return toast('Fail tidak dapat dibuka', true); window.open(u, '_blank', 'noopener'); },
  'tp-bud-add': (tid, el) => openModal({ title: 'Tambah baris bajet', body: budForm(null, el.dataset.key), onSubmit: async d => { await insert('tournament_budget', { tournament_id: tid, ...budPatch(d) }); toast('Baris ditambah'); app.render(); } }),
  'tp-bud-edit': id => { const b = byId('tournament_budget', id); openModal({ title: 'Edit baris bajet', body: budForm(b) + `<div style="margin-top:12px"><button type="button" class="btn sm danger-o" data-action="tp-bud-del" data-id="${id}">${ic('trash', 'sm')} Padam baris</button></div>`, onSubmit: async d => { await update('tournament_budget', id, budPatch(d)); toast('Disimpan'); app.render(); } }); },
  'tp-bud-del': id => confirmModal({ title: 'Padam baris bajet?', message: 'Perbelanjaan yang sudah direkod kekal dalam Perbelanjaan akademi.', ok: 'Padam', danger: true, onOk: async () => { await remove('tournament_budget', id); app.render(); } }),
  'tp-inc-actual': id => { const b = byId('tournament_budget', id); openModal({ title: 'Hasil sebenar — ' + esc(b.item), body: `<div class="form-grid">${F('Amaun diterima (RM)', 'actual', { type: 'number', step: '0.01', value: b.actual ?? '', full: true })}</div>`, onSubmit: async d => { await update('tournament_budget', id, { actual: num(d.actual) }); toast('Disimpan'); app.render(); } }); },
  'tp-exp-add': id => { const b = byId('tournament_budget', id), t = byId('tournaments', b.tournament_id);
    openModal({ title: 'Rekod perbelanjaan — ' + esc(b.item), body: `<div class="form-grid">${F('Tarikh', 'spent_on', { type: 'date', value: todayISO(), req: true })}${F('Amaun (RM)', 'amount', { type: 'number', step: '0.01', req: true })}
      ${F('Keterangan', 'description', { value: `${b.item} — ${t.name}`, full: true, req: true })}${F('Rujukan (no. resit / invois)', 'reference', { full: true })}</div><p class="muted" style="font-size:12px;margin-top:8px">Disimpan dalam Perbelanjaan akademi (kategori: ${esc(b.exp_category || 'tournament')}) dan ditanda untuk kejohanan ini.</p>`,
      onSubmit: async d => { if (!(Number(d.amount) > 0)) throw new Error('Isi amaun.'); await insert('expenses', { spent_on: d.spent_on, category: b.exp_category || 'tournament', description: d.description.trim(), amount: Number(d.amount), reference: val(d.reference), venue_id: t.venue_id || null, tournament_id: t.id, tournament_budget_id: b.id }); toast('Perbelanjaan direkod'); app.render(); } }); },
});
export { entryLabel };
