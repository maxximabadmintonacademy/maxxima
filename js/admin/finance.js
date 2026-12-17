// Invois & Bayaran, Pakej (katalog + pakej pelajar).
import { msgInvoiceReminder, msgPackageLow, msgModal } from './messages.js';
import { VIEWS, ACTIONS, INPUTS } from '../registry.js';
import { S, insert, update, remove, refresh, loadStudentHistory } from '../data.js';
import { adjHint } from './ops2.js';
const watchAdj = f => { let last = null; const up = () => { const v = f.elements.student_id?.value || ''; if (v !== last) { last = v; const b = f.querySelector('#adjBox'); if (b) b.innerHTML = v ? adjHint(v) : ''; } }; ['change', 'click', 'input'].forEach(ev => f.addEventListener(ev, () => setTimeout(up, 30))); };
import { ic, esc, F, RM, sum, num, val, badge, avatar, UI, app, toast, openModal, closeModal, confirmModal, pageHead, fmtDate, fmtShort, todayISO, addDays, monthKey, monthLabel, LABEL, waLink, $ , DAYS } from '../ui.js';
import { classPicker, enrolInto } from './student-quick.js';
import { pkgPriceFor, T, byId, venueName, progName, studentName, invStatus, paidOf, creditOf, dueOf, refundOf, billing, academy, pkgRemaining, studentPackages, isOldPkg, catalogFor, pendingPayments, unallocated, daysLeft, lowPackages, expiringPackages, modeLabel, enrolledIn } from './helpers.js';
import { openReceipt } from '../receipt.js';
import { openInvoice, openCreditNote } from '../invoice.js';
import { itemsEditor, bindItems, readItems, saveItems, itemsOf, legacyItems, itemsTotal, lineAmount, recalcItems, setKids, getKids, itemRow } from './invoice-items.js';

const METHODS = Object.entries({ duitnow: 'DuitNow QR', fpx: 'FPX', transfer: 'Pindahan Bank', cash: 'Tunai', card: 'Kad', other: 'Lain-lain' });
const adminId = () => (S.mode === 'demo' ? null : S.profile.id);

function remindText(inv) {
  const s = byId('students', inv.student_id), bal = Number(inv.amount) - creditOf(inv) - paidOf(inv);
  return msgInvoiceReminder({ guardian: s?.guardian_name, student: s?.full_name, item: inv.description || LABEL[inv.kind], amount: RM(bal), number: inv.number, due: fmtDate(inv.due_date), academy: academy().name });
}

/* =====================================================================
   JUAL PAKEJ = satu invois + pakej "menunggu bayaran" (digunakan juga oleh Pendaftaran)
   Pakej aktif secara automatik apabila bayaran disahkan.
   ===================================================================== */
const MODE_OPTS = [['parent', 'Ibu bapa pilih di portal (tetap / fleksibel)'], ['fixed', 'Jadual tetap (didaftar ke kelas)'], ['flexible', 'Fleksibel (ibu bapa tempah sendiri)']];
/** Selepas nota kredit / bayaran: ambil status terkini dari pelayan (pencetus settle_invoice), atau tiru dalam mod demo. */
async function settleLocal(invId) {
  if (S.mode === 'supabase') return refresh(['invoices', 'student_packages', 'credit_notes', 'payments']);
  const inv = byId('invoices', invId); if (!inv) return;
  const cr = creditOf(inv), pd = paidOf(inv), amt = Number(inv.amount);
  if (inv.status === 'paid' && pd + cr < amt) { inv.status = 'issued'; inv.paid_on = null; }
  if (['issued', 'paid'].includes(inv.status) && cr >= amt && pd === 0) { inv.status = 'void'; T('student_packages').filter(p => p.invoice_id === invId && p.status === 'pending').forEach(p => { p.status = 'cancelled'; }); }
  else if (inv.status === 'issued' && cr + pd >= amt) { inv.status = 'paid'; inv.paid_on = todayISO(); T('student_packages').filter(p => p.invoice_id === invId && p.status === 'pending').forEach(p => { p.status = 'active'; }); }
  else if (inv.status === 'void' && cr < amt) { inv.status = 'issued'; T('student_packages').filter(p => p.invoice_id === invId && p.status === 'cancelled').forEach(p => { p.status = 'pending'; }); }
}
export async function sellPackage({ studentId, pkg, price, mode, due, reg, jersey, discount, pending, autoRenew = false }) {
  const modeSet = mode === 'parent' ? null : new Date().toISOString(); if (mode === 'parent') mode = pkg.schedule_mode || 'flexible';
  const disc = Number(discount) || 0, items = [{ kind: 'package', description: pkg.name, unit: 'unit', qty: 1, unit_price: Number(price), discount: 0 }];
  if (num(reg)) items.push({ kind: 'registration', description: 'Yuran pendaftaran', unit: 'unit', qty: 1, unit_price: Number(reg), discount: 0 });
  if (num(jersey)) items.push({ kind: 'jersey', description: 'Jersi akademi', unit: 'unit', qty: 1, unit_price: Number(jersey), discount: 0 });
  if (disc > 0) items.push({ kind: 'discount', description: 'Diskaun', unit: 'unit', qty: 1, unit_price: disc, discount: 0 });
  items.forEach(it => { it.amount = lineAmount(it); });
  const total = itemsTotal(items); if (total < 0) throw new Error('Diskaun melebihi jumlah invois.');
  const pkgPrice = Math.max(Number(price) - disc, 0);
  const inv = await insert('invoices', { student_id: studentId, issued_on: todayISO(), due_date: due, status: 'issued', kind: 'package', amount: total, description: pkg.name });
  await saveItems(inv.id, items);
  if (pending) await update('student_packages', pending.id, { invoice_id: inv.id, package_id: pkg.id, programme_id: pkg.programme_id, name: pkg.name, sessions_total: pkg.sessions, unit: pkg.unit || 'sesi', price: pkgPrice, valid_days: pkg.valid_days, schedule_mode: mode, mode_set_at: modeSet, auto_renew: !!autoRenew });
  else await insert('student_packages', { student_id: studentId, package_id: pkg.id, programme_id: pkg.programme_id, name: pkg.name, sessions_total: pkg.sessions, unit: pkg.unit || 'sesi', price: pkgPrice, valid_days: pkg.valid_days, schedule_mode: mode, mode_set_at: modeSet, status: 'pending', invoice_id: inv.id, auto_renew: !!autoRenew });
  return inv;
}
const autoRenewBox = on => `<label class="f full" style="display:flex;flex-direction:row;align-items:center;gap:8px"><input type="checkbox" name="auto_renew" value="1" ${on ? 'checked' : ''} style="width:auto;height:auto"><span>Pakej bulanan (auto pembaharuan): invois baharu dijana automatik bila baki tinggal 1 sesi</span></label>`;
export const dueDefault = () => addDays(todayISO(), billing().due_days ?? 7);
/* ---------- Invois keluarga: adik-beradik dalam satu invois ---------- */
const nPh = v => { let d = String(v || '').replace(/\D/g, ''); if (d.startsWith('60')) d = d.slice(2); if (d.startsWith('0')) d = d.slice(1); return d; };
export function siblingsOf(id) {
  const s = byId('students', id); if (!s) return [];
  const ph = nPh(s.guardian_phone), gph = new Set(T('guardians').filter(g => g.student_id === id).map(g => nPh(g.phone)).filter(x => x.length >= 8)); if (ph.length >= 8) gph.add(ph);
  const famPh = x => nPh(x.guardian_phone).length >= 8 && gph.has(nPh(x.guardian_phone)) || T('guardians').some(g => g.student_id === x.id && gph.has(nPh(g.phone)));
  return T('students').filter(x => x.id !== id && x.status !== 'left' && ((s.family_ref && x.family_ref === s.family_ref) || (s.guardian_id && x.guardian_id === s.guardian_id) || famPh(x))).sort((a, b) => a.full_name.localeCompare(b.full_name));
}
const kidsOfInvoice = inv => { const ids = [inv.student_id, ...itemsOf(inv.id).map(i => i.student_id)].filter(Boolean); return [...new Set(ids)].map(id => byId('students', id)).filter(Boolean); };
export const invoiceStudentIds = inv => [...new Set([inv.student_id, ...itemsOf(inv.id).map(i => i.student_id)].filter(Boolean))];
const autoBill = kids => kids.length > 1 ? kids.map(k => k.full_name.split(' ')[0]).join(' & ') + ' ' + (kids[0].full_name.split(' ').length > 1 ? kids[0].full_name.split(' ').slice(-1)[0] : '') : '';
const famBoxHtml = () => `<div class="f full" id="famBox"><span>Pelajar dalam invois ini</span><div id="famChips" style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px"></div>
  <input type="hidden" name="merge_ids" value=""><div id="famMerge" style="margin-top:6px"></div></div>`;
/** Pengurus pelajar dalam invois (cip + tambah adik-beradik + gabung invois belum bayar). */
function bindFamily(f, mainId, { invId = null, locked = false } = {}) {
  const box = f.querySelector('#famBox'); if (!box) return;
  let kids = invId ? kidsOfInvoice(byId('invoices', invId)) : (mainId ? [byId('students', mainId)].filter(Boolean) : []);
  let lastAuto = autoBill(kids);
  const merged = new Map();   // invoiceId -> sibling id
  const sync = () => {
    setKids(kids.map(k => ({ id: k.id, name: k.full_name })), f);
    f.querySelector('.it-copy') && (f.querySelector('.it-copy').style.display = kids.length > 1 ? '' : 'none');
    const bt = f.elements.bill_to; if (bt && (!bt.value || bt.value === lastAuto)) { lastAuto = autoBill(kids); bt.value = lastAuto; }
    const allSibs = kids[0] ? siblingsOf(kids[0].id) : [], sibs = allSibs.filter(x => !kids.some(k => k.id === x.id));
    f.querySelector('#famChips').innerHTML = kids.map((k, i) => `<span class="badge b-info" style="font-size:12.5px;padding:5px 10px">${esc(k.full_name)}${i && !locked ? ` <button type="button" data-rm="${k.id}" style="border:0;background:none;cursor:pointer;font-weight:700">×</button>` : ''}</span>`).join('')
      + (locked || !kids.length ? '' : sibs.length ? `<select id="famAdd" style="width:auto;min-width:200px"><option value="">+ Tambah adik-beradik…</option>${sibs.map(x => `<option value="${x.id}">${esc(x.full_name)}</option>`).join('')}</select>` : allSibs.length ? '' : `<span class="muted" style="font-size:12px;align-self:center">Tiada adik-beradik dijumpai (kod keluarga / no. telefon penjaga)</span>`);
    f.querySelector('#famAdd')?.addEventListener('change', e => { const x = byId('students', e.target.value); if (x) { kids.push(x); sync(); offerMerge(x); } });
    f.querySelectorAll('#famChips [data-rm]').forEach(b => b.onclick = () => {
      const id = b.dataset.rm; kids = kids.filter(k => k.id !== id);
      f.querySelectorAll(`.it-row[data-merge]`).forEach(r => { if (merged.get(r.dataset.merge) === id) r.remove(); });
      for (const [k, v] of merged) if (v === id) merged.delete(k);
      f.elements.merge_ids.value = [...merged.keys()].join(','); f.querySelector('#famMerge').innerHTML = ''; sync(); recalcItems(f);
    });
  };
  const offerMerge = x => {
    const open = T('invoices').filter(i => i.student_id === x.id && i.id !== invId && i.status === 'issued' && paidOf(i) === 0 && creditOf(i) === 0);
    const el = f.querySelector('#famMerge');
    el.innerHTML = open.length ? `<div class="hint" style="font-size:12.5px">Invois belum bayar untuk ${esc(x.full_name)} — tandakan untuk gabungkan ke dalam invois ini (invois asal akan dibatalkan):${open.map(i => `<label style="display:flex;gap:8px;align-items:center;margin-top:6px"><input type="checkbox" data-mi="${i.id}" style="width:auto"> ${esc(i.number)} · ${esc(String(i.description || '').split('\n')[0])} · <b>${RM(i.amount)}</b></label>`).join('')}</div>`
      : `<div class="muted" style="font-size:12.5px">Tambah item untuk ${esc(x.full_name)}, atau tekan <b>Salin item untuk setiap anak</b>.</div>`;
    el.querySelectorAll('[data-mi]').forEach(cb => cb.onchange = () => {
      const iid = cb.dataset.mi, rows = f.querySelector('#itRows');
      if (cb.checked) {
        const inv = byId('invoices', iid), its = itemsOf(iid).length ? itemsOf(iid) : legacyItems(inv, T('student_packages').some(p => p.invoice_id === iid));
        merged.set(iid, x.id);
        rows.insertAdjacentHTML('beforeend', its.map(it => itemRow({ ...it, student_id: x.id })).join(''));
        [...rows.children].slice(-its.length).forEach(r => (r.dataset.merge = iid));
      } else { merged.delete(iid); rows.querySelectorAll(`[data-merge="${iid}"]`).forEach(r => r.remove()); }
      f.elements.merge_ids.value = [...merged.keys()].join(','); recalcItems(f);
    });
  };
  /* Invois sedia ada: tawarkan gabung invois lain (belum bayar) untuk pelajar yang SAMA — cth. 2 kelas personal = 2 invois */
  if (invId && !locked && kids[0] && T('invoices').some(i => i.student_id === kids[0].id && i.id !== invId && i.status === 'issued' && paidOf(i) === 0 && creditOf(i) === 0)) offerMerge(kids[0]);
  f._famReset = id => { kids = id ? [byId('students', id)].filter(Boolean) : []; merged.clear(); f.elements.merge_ids.value = ''; f.querySelector('#famMerge').innerHTML = ''; f.querySelectorAll('.it-row[data-merge]').forEach(r => r.remove()); sync(); };
  sync();
}
/** Selepas simpan: invois yang digabung dibatalkan dan pakejnya dipindah ke invois keluarga. */
async function applyMerges(d, invId, number) {
  for (const mid of String(d.merge_ids || '').split(',').filter(Boolean)) {
    const m = byId('invoices', mid); if (!m || m.status !== 'issued' || paidOf(m) > 0) continue;
    for (const sp of T('student_packages').filter(p => p.invoice_id === mid)) await update('student_packages', sp.id, { invoice_id: invId });
    await update('invoices', mid, { status: 'void', description: (m.description || '') + `\nDigabung ke invois keluarga ${number}` });
  }
}

/* Pemilih pelajar bertapis: Lokasi -> Program -> carian nama, supaya senarai pelajar pendek. */
const stuProgs = s => new Set([s.programme_id, ...T('student_programmes').filter(x => x.student_id === s.id).map(x => x.programme_id)].filter(Boolean));
const stuVenues = s => new Set([s.venue_id, ...T('student_programmes').filter(x => x.student_id === s.id).map(x => x.venue_id)].filter(Boolean));
function studentPicker(studs, pre) {
  const st = pre && byId('students', pre), cnt = (arr, fn) => arr.map(x => [x, studs.filter(s => fn(s).has(x.id)).length]).filter(x => x[1]);
  const vens = cnt(T('venues').slice().sort((a, b) => a.name.localeCompare(b.name)), stuVenues), progs = cnt(T('programmes').slice().sort((a, b) => (a.sort || 0) - (b.sort || 0)), stuProgs);
  const noVen = studs.filter(s => !stuVenues(s).size).length, noProg = studs.filter(s => !stuProgs(s).size).length;
  return `${F('1. Lokasi', 'f_venue', { opts: [['', `Semua lokasi (${studs.length})`], ...vens.map(([v, n]) => [v.id, `${v.name} (${n})`]), ...(noVen ? [['none', `Tiada lokasi (${noVen})`]] : [])] })}
    ${F('2. Program', 'f_prog', { value: st?.programme_id || '', opts: [['', 'Semua program'], ...progs.map(([p, n]) => [p.id, `${p.name} (${n})`]), ...(noProg ? [['none', `Tiada program (${noProg})`]] : [])] })}
    <label class="f full"><span>3. Pelajar <span class="muted" id="stuCount" style="font-weight:500"></span></span>
      <input name="f_q" type="search" placeholder="Taip nama untuk tapis…" autocomplete="off" style="margin-bottom:6px">
      <select name="student_id" required></select></label>`;
}
function bindPicker(f, studs, pre, onChange) {
  const E = f.elements, hit = (set, v) => !v || (v === 'none' ? !set.size : set.has(v));
  const fill = () => {
    const q = E.f_q.value.trim().toLowerCase(), cur = E.student_id.value || pre || '';
    const list = studs.filter(s => hit(stuVenues(s), E.f_venue.value) && hit(stuProgs(s), E.f_prog.value) && (!q || s.full_name.toLowerCase().includes(q)));
    E.student_id.innerHTML = `<option value="">— Pilih pelajar (${list.length}) —</option>` + list.map(s => `<option value="${s.id}" ${s.id === cur ? 'selected' : ''}>${esc(s.full_name)}${s.fee_exempt ? ' (tiada yuran)' : ''}</option>`).join('');
    if (list.length === 1 && q) E.student_id.value = list[0].id;
    f.querySelector('#stuCount').textContent = `· ${list.length} daripada ${studs.length}`;
    onChange?.();
  };
  E.f_venue.addEventListener('change', fill); E.f_prog.addEventListener('change', fill); E.f_q.addEventListener('input', fill);
  E.f_q.addEventListener('keydown', e => { if (e.key === 'Enter') e.preventDefault(); });
  E.student_id.addEventListener('change', () => onChange?.());
  fill();
}
const pkgOptions = (selected, only, sid) => T('programmes').filter(p => p.active && (!only || !only.size || only.has(p.id))).map(pr => {
  const list = catalogFor(pr.id); if (!list.length) return '';
  return `<optgroup label="${esc(pr.name)}">${list.map(p => { const d = sid ? Number(pkgPriceFor(sid, p).def || 0) : 0; return `<option value="${p.id}" ${selected === p.id ? 'selected' : ''}>${esc(p.name)} — ${d && d !== Number(p.price) ? `${RM(d)} (harga baru ${RM(p.price)})` : RM(p.price)}</option>`; }).join('')}</optgroup>`;
}).join('');

/* =====================================================================
   INVOIS & BAYARAN
   ===================================================================== */
VIEWS.yuran = () => {
  const invsAll = T('invoices');
  const mk = UI.invMonth === undefined ? monthKey(todayISO()) : UI.invMonth;       // '' = semua
  const monthOf = i => monthKey(i.issued_on);
  const months = [...new Set(invsAll.map(monthOf).filter(Boolean))];
  const f = UI.invFilter || 'all', q = (UI.invQ || '').toLowerCase();
  const inMonth = invsAll.filter(i => !mk || monthOf(i) === mk);
  const live = inMonth.filter(i => i.status !== 'void');
  const rows = (q ? invsAll : inMonth).filter(i => {   // carian: semua bulan
    const st = invStatus(i);
    return (f === 'all' ? i.status !== 'void' : f === 'issued' ? st === 'issued' : st === f)
      && (!q || (invoiceStudentIds(i).map(studentName).join(' ') + ' ' + (i.bill_to || '') + ' ' + i.number).toLowerCase().includes(q));
  }).sort((a, b) => (b.issued_on || '').localeCompare(a.issued_on || '') || b.number.localeCompare(a.number));
  const total = sum(live, i => Number(i.amount) - creditOf(i)), paid = sum(live.filter(i => i.status === 'paid'), i => Number(i.amount) - creditOf(i));
  const overdue = live.filter(i => invStatus(i) === 'overdue');
  const cnt = s => inMonth.filter(i => (s === 'all' ? i.status !== 'void' : invStatus(i) === s)).length;
  const monthOpts = [...new Set([monthKey(todayISO()), ...months])].sort().reverse();
  const pend = pendingPayments();

  return `
  ${pageHead('Invois & Bayaran', 'Invois pakej, bayaran ibu bapa, pengesahan dan resit.',
    `<button class="btn" data-action="remind-run" title="Hantar notifikasi peringatan kepada ibu bapa (invois hampir/lepas tarikh akhir)">${ic('bell', 'sm')} Peringatan</button><button class="btn" data-action="inv-monthly">${ic('calendar', 'sm')} Jana Invois Bulanan</button><button class="btn" data-action="inv-manual">${ic('plus', 'sm')} Invois Manual</button><button class="btn primary" data-action="sell">${ic('tag', 'sm')} Jual Pakej</button>`)}
  ${pend.length ? `<div class="card mb" style="border-color:var(--warn)">
    <div class="card-head"><div><h3>Bayaran Menunggu Pengesahan</h3><div class="sub">Dihantar oleh ibu bapa — semak bukti, kemudian sahkan. Resit dijana selepas disahkan.</div></div><span class="badge b-warn">${pend.length}</span></div>
    <ul class="list">${pend.map(p => { const inv = byId('invoices', p.invoice_id); return `<li class="list-item" style="flex-wrap:wrap">${avatar(studentName(inv?.student_id))}
      <div class="li-main"><div class="li-title">${esc(studentName(inv?.student_id))} · <span class="num">${RM(p.amount)}</span></div><div class="li-sub">${esc(inv?.number || '')} · ${esc(LABEL[p.method] || p.method)}${p.reference ? ' · ' + esc(p.reference) : ''} · ${fmtShort(p.paid_on)}</div></div>
      <div class="actions">${p.proof_path ? `<button class="btn sm" data-action="pay-proof" data-id="${p.id}">Lihat bukti</button>` : '<span class="muted" style="font-size:12px">tiada bukti</span>'}<button class="btn sm primary" data-action="pay-confirm" data-id="${p.id}">Sahkan</button><button class="btn sm danger-o" data-action="pay-reject" data-id="${p.id}">Tolak</button></div></li>`; }).join('')}</ul></div>` : ''}
  <div class="grid g-3 mb">
    <div class="card kpi"><div class="kpi-top"><span class="kpi-label">Jumlah Invois</span><span class="kpi-ico t-info">${ic('wallet')}</span></div><div class="kpi-val">${RM(total)}</div><div class="kpi-foot"><b>${live.length}</b> invois · ${mk ? monthLabel(mk) : 'semua bulan'}</div></div>
    <div class="card kpi"><div class="kpi-top"><span class="kpi-label">Telah Dikutip</span><span class="kpi-ico t-ok">${ic('trend')}</span></div><div class="kpi-val" style="color:var(--ok)">${RM(paid)}</div><div class="kpi-foot"><b>${total ? Math.round(paid / total * 100) : 0}%</b> daripada jumlah</div></div>
    <div class="card kpi"><div class="kpi-top"><span class="kpi-label">Baki Tertunggak</span><span class="kpi-ico t-bad">${ic('alert')}</span></div><div class="kpi-val" style="color:var(--bad)">${RM(sum(live.filter(i => i.status === 'issued'), dueOf))}</div><div class="kpi-foot"><b>${overdue.length}</b> melepasi tarikh akhir</div></div>
  </div>
  <div class="card">
    <div class="toolbar">
      <label class="field grow">${ic('search', 'sm')}<input id="invSearch" data-on-input="inv-q" placeholder="Cari pelajar atau no. invois (semua bulan)…" value="${esc(UI.invQ || '')}"></label>
      <label class="field"><select data-on-change="inv-month"><option value="">Semua bulan</option>${monthOpts.map(m => `<option value="${m}" ${mk === m ? 'selected' : ''}>${monthLabel(m)}</option>`).join('')}</select></label>
    </div>
    <div class="chips" style="padding:12px 20px 0;margin:0">${[['all', 'Semua'], ['issued', 'Belum Bayar'], ['overdue', 'Lewat'], ['paid', 'Dibayar'], ['void', 'Dibatalkan']].map(([k, l]) => `<button class="chip ${f === k ? 'on' : ''}" data-action="inv-filter" data-id="${k}">${l}<span class="n">${cnt(k)}</span></button>`).join('')}</div>
    <div class="table-wrap"><table>
      <thead><tr><th>Pelajar</th><th>Invois</th><th>Amaun</th><th>Tarikh akhir</th><th>Status</th><th></th></tr></thead>
      <tbody>${rows.map(i => {
        const st = invStatus(i), part = paidOf(i), receipts = T('payments').filter(p => p.invoice_id === i.id && p.status === 'confirmed');
        const hasPend = T('payments').some(p => p.invoice_id === i.id && p.status === 'pending');
        return `<tr>
          <td><div class="cell-person">${avatar(studentName(i.student_id))}<div><b>${esc(invoiceStudentIds(i).length > 1 ? invoiceStudentIds(i).map(studentName).join(' & ') : studentName(i.student_id))}</b>${invoiceStudentIds(i).length > 1 ? ` <span class="badge b-info" title="${esc(invoiceStudentIds(i).map(studentName).join(', '))}">+${invoiceStudentIds(i).length - 1} adik-beradik</span>` : ''}<span>${esc(byId('students', i.student_id)?.guardian_name || '')}</span></div></div></td>
          <td><span class="num">${esc(i.number)}</span><div class="muted" style="font-size:12px">${esc(i.description || LABEL[i.kind])}</div></td>
          <td class="num"><b>${RM(i.amount)}</b>${creditOf(i) > 0 ? `<div class="muted" style="font-size:12px">kredit -${RM(creditOf(i))}</div>` : ''}${i.status === 'issued' && (creditOf(i) > 0 || part > 0) && dueOf(i) > 0 ? `<div style="font-size:12px;font-weight:700;color:var(--bad)">baki ${RM(dueOf(i))}</div>` : ''}${invStatus(i) === 'void' && T('student_packages').some(p => p.invoice_id === i.id && ['active', 'pending'].includes(p.status)) ? `<div><button class="badge b-warn" style="border:0;cursor:pointer" data-action="inv-pk-cancel" data-id="${i.id}" title="Invois dibatalkan tetapi pakejnya masih aktif">pakej masih aktif · batalkan ›</button></div>` : ''}${refundOf(i) > 0 ? `<div><button class="badge b-warn" style="border:0;cursor:pointer" data-action="inv-overpaid" data-id="${i.id}" title="Bayaran + nota kredit melebihi amaun invois — tekan untuk urus">lebihan ${RM(refundOf(i))} · urus ›</button></div>` : ''}${part > 0 && i.status === 'issued' ? `<div class="muted" style="font-size:12px">dibayar ${RM(part)}</div>` : ''}</td>
          <td class="num">${fmtShort(i.due_date)}</td>
          <td>${badge(st)}${hasPend ? '<div style="margin-top:2px"><span class="badge b-info">bayaran dihantar</span></div>' : ''}${i.status === 'paid' && i.paid_on ? `<div class="muted" style="font-size:12px;margin-top:2px">${fmtShort(i.paid_on)}</div>` : ''}</td>
          <td style="white-space:nowrap">${i.status === 'issued' && dueOf(i) > 0 ? `<button class="btn sm primary" data-action="inv-pay" data-id="${i.id}">Rekod Bayaran</button> <button class="btn sm" data-action="inv-remind" data-id="${i.id}" title="Peringatan WhatsApp">${ic('msg', 'sm')}</button>` : ''}<button class="btn sm" data-action="inv-edit" data-id="${i.id}" title="Edit invois">${ic('edit', 'sm')}</button> ${i.status === 'void' && !creditOf(i) ? `<button class="btn sm" data-action="inv-restore" data-id="${i.id}" title="Aktifkan semula">Aktifkan</button> ` : ''}${i.status !== 'void' ? ` <button class="btn sm" data-action="inv-print" data-id="${i.id}" title="Cetak / PDF invois">${ic('file', 'sm')} Invois</button> <button class="btn sm danger-o" data-action="inv-credit" data-id="${i.id}" title="Keluarkan nota kredit (invois tidak dipadam)">Nota Kredit</button>` : ''}${T('payments').some(p => p.invoice_id === i.id) ? `<button class="btn sm" data-action="pay-manage" data-id="${i.id}" title="Urus rekod bayaran">Bayaran</button> ` : ''}${receipts.map(p => `<button class="btn sm" data-action="receipt" data-id="${p.id}" title="Resit ${esc(p.receipt_no)}">${ic('file', 'sm')} Resit</button>`).join(' ')}</td></tr>`;
      }).join('') || `<tr><td colspan="6" class="empty">Tiada invois${mk ? ' untuk ' + monthLabel(mk) : ''}. Invois dikeluarkan melalui <b>Jual Pakej</b>, atau automatik apabila baki pakej tinggal 1 sesi.</td></tr>`}</tbody>
    </table></div>
  </div>
  ${T('credit_notes').length ? `<div class="card mt"><div class="card-head"><div><h3>Nota Kredit</h3><div class="sub">Invois asal kekal dalam sistem dan boleh dicari menggunakan nombornya.</div></div><span class="badge b-muted">${T('credit_notes').length}</span></div>
    <div class="table-wrap"><table><thead><tr><th>No. nota kredit</th><th>Pelajar</th><th>Invois</th><th>Amaun</th><th>Sebab</th><th></th></tr></thead><tbody>${T('credit_notes').slice().sort((a, b) => (b.issued_on || '').localeCompare(a.issued_on || '') || b.number.localeCompare(a.number)).filter(c => !q || (c.number + ' ' + (byId('invoices', c.invoice_id)?.number || '') + ' ' + studentName(byId('invoices', c.invoice_id)?.student_id)).toLowerCase().includes(q)).map(c => { const iv = byId('invoices', c.invoice_id); return `<tr><td><span class="num">${esc(c.number)}</span><div class="muted" style="font-size:12px">${fmtDate(c.issued_on)}</div></td><td>${esc(studentName(iv?.student_id))}</td><td class="num">${esc(iv?.number || '')}</td><td class="num"><b>-${RM(c.amount)}</b></td><td class="muted">${esc(c.reason || '')}</td><td><button class="btn sm" data-action="cn-print" data-id="${c.id}">${ic('file', 'sm')} Cetak</button> <button class="btn sm danger-o" data-action="cn-del" data-id="${c.id}" title="Padam nota kredit yang dikeluarkan secara salah">${ic('trash', 'sm')}</button></td></tr>`; }).join('')}</tbody></table></div></div>` : ''}`;
};

Object.assign(INPUTS, {
  'inv-q': v => { UI.invQ = v; app.render(); },
  'inv-month': v => { UI.invMonth = v; app.render(); },
});

const payForm = (inv, bal) => `<p class="muted" style="margin-bottom:12px">${esc(inv.number)} · ${esc(inv.description || LABEL[inv.kind])} · jumlah ${RM(inv.amount)}</p>
  <div class="form-grid">
    ${F('Amaun diterima (RM)', 'amount', { type: 'number', step: '0.01', min: 0.01, value: bal, req: true })}
    ${F('Tarikh bayaran', 'paid_on', { type: 'date', value: todayISO(), req: true })}
    ${F('Kaedah', 'method', { opts: METHODS })}
    ${F('No. rujukan', 'reference')}
  </div><p class="muted" style="margin-top:10px;font-size:12.5px">Bayaran separa dibenarkan; invois menjadi "Dibayar" (dan pakej aktif) apabila jumlah penuh diterima.</p>`;

Object.assign(ACTIONS, {
  'inv-filter': id => { UI.invFilter = id; app.render(); },

  'inv-pay': id => {
    const inv = byId('invoices', id), bal = Number(inv.amount) - creditOf(inv) - paidOf(inv);
    openModal({
      title: `Rekod Bayaran — ${esc(studentName(inv.student_id))}`, submit: 'Sahkan Bayaran', body: payForm(inv, bal),
      onSubmit: async d => { await insert('payments', { invoice_id: id, amount: Number(d.amount), method: d.method, paid_on: d.paid_on, reference: val(d.reference), status: 'confirmed', verified_by: adminId() }); toast('Bayaran direkod · resit dijana'); app.render(); },
    });
  },
  'pay-confirm': id => {
    const p = byId('payments', id), inv = byId('invoices', p.invoice_id);
    confirmModal({ title: 'Sahkan bayaran?', message: `<b>${RM(p.amount)}</b> daripada penjaga <b>${esc(studentName(inv.student_id))}</b> untuk ${esc(inv.number)}. Resit akan dijana dan ibu bapa dimaklumkan.`, ok: 'Sahkan',
      onOk: async () => { await update('payments', id, { status: 'confirmed', verified_by: adminId() }); toast('Bayaran disahkan'); app.render(); } });
  },
  'pay-reject': id => openModal({
    title: 'Tolak Bayaran', submit: 'Tolak Bayaran',
    body: `${F('Sebab (dilihat oleh ibu bapa)', 'note', { full: true, req: true, ph: 'cth. Bukti tidak jelas / amaun tidak sepadan' })}`,
    onSubmit: async d => { await update('payments', id, { status: 'rejected', note: d.note, verified_by: adminId() }); toast('Bayaran ditolak · ibu bapa dimaklumkan'); app.render(); },
  }),
  'pay-proof': async id => {
    const p = byId('payments', id);
    if (S.mode === 'demo') return toast('Mod demo: tiada fail bukti sebenar. Dalam Supabase, bukti dibuka di tab baharu.');
    const { data, error } = await S.client.storage.from('payment-proofs').createSignedUrl(p.proof_path, 300);
    if (error) throw error; window.open(data.signedUrl, '_blank', 'noopener');
  },
  'receipt': id => openReceipt(id),
  'inv-print': id => openInvoice(id),
  'inv-edit': id => {
    const inv = byId('invoices', id), paid = paidOf(inv), cr = creditOf(inv), pkgs = T('student_packages').filter(x => x.invoice_id === id), hasPkg = pkgs.length > 0, lockStu = paid > 0 || hasPkg || cr > 0;
    const lockItems = inv.status === 'paid', cur = itemsOf(id), items = cur.length ? cur : legacyItems(inv, hasPkg);
    const studs = T('students').slice().sort((a, b) => a.full_name.localeCompare(b.full_name));
    const kids0 = kidsOfInvoice(inv); setKids(kids0.map(k => ({ id: k.id, name: k.full_name })));
    const canSplit = kids0.length > 1 && paidOf(inv) === 0 && cr === 0 && inv.status === 'issued';
    const f = openModal({
      title: `Edit Invois — ${esc(inv.number)}`, submit: 'Simpan Perubahan', wide: true,
      body: `<div class="form-grid">
        <label class="f full">Pelajar<select name="student_id" ${lockStu ? 'disabled' : ''}>${studs.map(s => `<option value="${s.id}" ${s.id === inv.student_id ? 'selected' : ''}>${esc(s.full_name)}</option>`).join('')}</select></label>
        ${F('No. invois', 'number', { value: inv.number, req: true })}
        ${F('Jenis', 'kind', { value: inv.kind, opts: [['package', 'Pakej sesi'], ['registration', 'Pendaftaran'], ['jersey', 'Jersi'], ['personal', 'Personal Coaching'], ['tournament', 'Kejohanan'], ['other', 'Lain-lain']] })}
        ${F('Tarikh invois', 'issued_on', { type: 'date', value: inv.issued_on, req: true })}
        ${F('Tarikh akhir bayaran', 'due_date', { type: 'date', value: inv.due_date, req: true })}
        ${F('Nama pada invois (adik-beradik / keluarga, pilihan)', 'bill_to', { value: inv.bill_to, full: true, ph: 'cth. Tia & Zen. Kosongkan untuk guna nama pelajar' })}
        ${pkgs.length === 1 ? F('Jumlah sesi pakej', 'sessions_total', { type: 'number', min: 1, step: 1, value: pkgs[0].sessions_total, req: true }) : ''}
        ${famBoxHtml()}
        ${canSplit ? `<div class="f full"><button type="button" class="btn sm" data-action="inv-split" data-id="${id}">Pisahkan ikut anak (satu invois setiap anak)</button></div>` : ''}
      </div>
      <h4 style="font-size:13.5px;margin:16px 0 8px">Item invois</h4>
      ${lockItems ? `<div class="hint warn" style="margin-bottom:8px">Invois sudah dibayar penuh, jadi item dikunci. Gunakan <b>Nota Kredit</b> untuk mengurangkan, atau keluarkan invois baharu untuk tambahan.</div><fieldset disabled style="border:0;padding:0;margin:0">${itemsEditor(items)}</fieldset>` : itemsEditor(items, { note: `${paid > 0 ? `Telah dibayar ${RM(paid)}: jumlah baharu mesti lebih besar daripada ini. ` : ''}Pakej sesi, yuran pendaftaran, sewa court, diskaun dan pelarasan kredit boleh digabung dalam satu invois. Perubahan tidak mengubah resit yang telah dikeluarkan.` })}
      ${F('Tajuk / keterangan tambahan (pilihan)', 'description', { type: 'textarea', value: String(inv.description || '').split('\n').filter(x => !x.startsWith('[Import')).join('\n'), full: true })}`,
      onSubmit: async d => {
        const patch = { number: d.number.trim(), kind: d.kind, issued_on: d.issued_on, due_date: d.due_date, bill_to: val(d.bill_to), description: val(d.description) };
        if (!lockStu && d.student_id) patch.student_id = d.student_id;
        if (!lockItems) {
          const its = readItems(d), amt = itemsTotal(its);
          if (paid > 0 && amt <= paid + 0.001) throw new Error(`Jumlah mesti lebih besar daripada jumlah yang telah dibayar (${RM(paid)}).`);
          if (amt < cr - 0.001) throw new Error(`Jumlah tidak boleh kurang daripada nota kredit (${RM(cr)}).`);
          if (amt <= 0 && Number(inv.amount) > 0 && !confirm(`Jumlah invois akan jadi RM0 (sebelum ini ${RM(inv.amount)}). Teruskan?`)) throw new Error('Dibatalkan: semak harga seunit setiap item.');
          if (!patch.description) patch.description = its[0].description;
          await saveItems(id, its, patch); await applyMerges(d, id, patch.number);
          const pkgAmt = its.filter(x => x.kind === 'package').reduce((t, x) => t + x.amount, 0);
          const pend = T('student_packages').filter(x => x.invoice_id === id && x.status === 'pending');
          if (pkgAmt > 0 && invoiceStudentIds({ ...inv, id }).length < 2 && pend.length === 1 && !d.merge_ids) await update('student_packages', pend[0].id, { price: pkgAmt });
        } else await update('invoices', id, patch);
        if (pkgs.length === 1 && d.sessions_total && Number(d.sessions_total) !== Number(pkgs[0].sessions_total)) {
          const tot = Number(d.sessions_total), sp = pkgs[0], used = Number(sp.sessions_used || 0), pp = { sessions_total: tot, name: nameForTotal(sp.name, tot) };
          if (sp.status === 'completed' && used < tot) pp.status = 'active'; if (sp.status === 'active' && used >= tot) pp.status = 'completed';
          await update('student_packages', sp.id, pp);
        }
        toast('Invois dikemas kini'); app.render();
      },
    });
    if (!lockItems) bindItems(f);
    bindFamily(f, inv.student_id, { invId: id, locked: lockItems || lockStu && false });
  },
  'inv-split': id => {
    const inv = byId('invoices', id), kids = kidsOfInvoice(inv).filter(k => k.id !== inv.student_id);
    confirmModal({ title: 'Pisahkan invois?', message: `Invois <b>${esc(inv.number)}</b> akan dipisahkan: item setiap anak dipindah ke invois baharu (${kids.map(k => esc(k.full_name)).join(', ')}). Pakej setiap anak ikut sekali. Perubahan yang belum disimpan dalam borang edit akan hilang.`, ok: 'Pisahkan',
      onOk: async () => {
        for (const k of kids) {
          const its = itemsOf(id).filter(i => i.student_id === k.id); if (!its.length) continue;
          const amt = itemsTotal(its);
          const ni = await insert('invoices', { student_id: k.id, kind: inv.kind, amount: amt, description: (String(inv.description || '').split('\n')[0] || its[0].description) + `\nDipisahkan daripada invois keluarga ${inv.number}`, due_date: inv.due_date, issued_on: inv.issued_on, status: 'issued' });
          for (const it of its) await update('invoice_items', it.id, { invoice_id: ni.id });
          for (const sp of T('student_packages').filter(p => p.invoice_id === id && p.student_id === k.id)) await update('student_packages', sp.id, { invoice_id: ni.id });
        }
        await update('invoices', id, { amount: itemsTotal(itemsOf(id)), bill_to: null });
        toast('Invois dipisahkan ikut anak'); app.render();
      } });
  },
  'inv-restore': id => confirmModal({ title: 'Aktifkan semula invois?', message: `Invois <b>${esc(byId('invoices', id).number)}</b> akan kembali menjadi "Belum Bayar".`, ok: 'Aktifkan', onOk: async () => { await update('invoices', id, { status: 'issued' }); toast('Invois diaktifkan semula'); app.render(); } }),
  'pay-manage': id => {
    const inv = byId('invoices', id), pays = T('payments').filter(p => p.invoice_id === id).sort((a, b) => (a.paid_on || '').localeCompare(b.paid_on || ''));
    openModal({ title: `Rekod Bayaran — ${esc(inv.number)}`, cancel: 'Tutup', body: `<ul class="list" style="margin:0 -20px">${pays.map(p => `<li class="list-item" style="flex-wrap:wrap;padding:12px 20px"><div class="li-main"><div class="li-title">${RM(p.amount)} · ${badge(p.status)}</div><div class="li-sub">${fmtDate(p.paid_on)} · ${esc(LABEL[p.method] || p.method)}${p.reference ? ' · ' + esc(p.reference) : ''}${p.receipt_no ? ' · ' + esc(p.receipt_no) : ''}${p.note ? ' · ' + esc(p.note) : ''}</div></div>
      <div class="actions"><button class="btn sm" data-action="pay-edit" data-id="${p.id}">${ic('edit', 'sm')} Edit</button><button class="btn sm danger-o" data-action="pay-del" data-id="${p.id}">${ic('trash', 'sm')} Padam</button></div></li>`).join('') || '<li class="empty">Tiada bayaran.</li>'}</ul>` });
  },
  'pay-edit': id => {
    const p = byId('payments', id);
    openModal({ title: 'Edit Rekod Bayaran', submit: 'Simpan', body: `<div class="form-grid">
      ${F('Tarikh bayaran', 'paid_on', { type: 'date', value: p.paid_on, req: true })}
      ${F('Kaedah', 'method', { value: p.method, opts: METHODS })}
      ${F('No. rujukan', 'reference', { value: p.reference || '' })}
      ${F('Nota', 'note', { value: p.note || '' })}
    </div><p class="muted" style="margin-top:10px;font-size:12.5px">Amaun tidak boleh diubah. Jika salah, padam rekod ini dan rekod bayaran baharu.</p>`,
      onSubmit: async d => { await update('payments', id, { paid_on: d.paid_on, method: d.method, reference: val(d.reference), note: val(d.note) }); toast('Bayaran dikemas kini'); app.render(); } });
  },
  'pay-del': id => {
    const p = byId('payments', id), inv = byId('invoices', p.invoice_id);
    confirmModal({ title: 'Padam rekod bayaran?', message: `Bayaran <b>${RM(p.amount)}</b> untuk ${esc(inv.number)} akan dipadam${p.receipt_no ? ` (resit ${esc(p.receipt_no)} tidak sah lagi)` : ''}. ${inv.status === 'paid' ? 'Invois akan kembali "Belum Bayar" jika jumlah bayaran kurang. Pakej yang sudah diaktifkan tidak diubah.' : ''}`, ok: 'Padam Bayaran', danger: true,
      onOk: async () => {
        await remove('payments', id);
        const left = paidOf(inv);
        if (inv.status === 'paid' && left < Number(inv.amount) - creditOf(inv) - 0.001) await update('invoices', inv.id, { status: 'issued', paid_on: null });
        toast('Bayaran dipadam'); app.render();
      } });
  },
  'sp-edit': id => {
    const sp = byId('student_packages', id);
    const vDays = Number(sp.valid_days || byId('packages', sp.package_id)?.valid_days || 30), xDays = Number(sp.extended_days || 0);
    const autoEnd = st => st && vDays ? addDays(st, vDays + xDays) : '';
    const f = openModal({ title: `Laras Pakej — ${esc(studentName(sp.student_id))}`, submit: 'Simpan', wide: true, body: `<div class="form-grid">
      ${F('Nama pakej', 'name', { value: sp.name, req: true, full: true })}
      ${F('Jumlah sesi', 'sessions_total', { type: 'number', min: 1, step: 1, value: sp.sessions_total, req: true })}
      ${F('Sesi telah digunakan', 'used_set', { type: 'number', min: 0, step: 'any', value: Number(sp.sessions_used || 0) })}
      <p class="muted full" style="font-size:12px;margin-top:-6px">Sesi telah digunakan = kehadiran yang direkod + sesi sebelum sistem. Ubah terus jika baki sebenar berbeza.</p>
      ${F('Sesi digunakan sebelum sistem', 'used_offset', { type: 'number', min: 0, step: 1, value: Number(sp.used_offset || 0), ph: '0' })}
      ${F('Tarikh mula', 'starts_on', { type: 'date', value: sp.starts_on || '' })}
      ${F('Tarikh tamat', 'expires_on', { type: 'date', value: sp.expires_on || '' })}
      <p class="muted full" id="spEndHint" style="font-size:12px;margin-top:-6px">${vDays ? `Tempoh sah pakej ${vDays}${xDays ? ' + ' + xDays : ''} hari — tarikh tamat diisi automatik bila tarikh mula diisi (boleh diubah).` : ''}</p>
      <p class="muted full" style="font-size:12px">${sp.auto_start !== false ? 'Tempoh sah dikira automatik dari sesi pertama yang dihadiri. Isi tarikh tamat untuk tetapkan secara manual.' : 'Tarikh ditetapkan manual.'}</p>
      ${F('Status', 'status', { value: sp.status, opts: [['pending', 'Menunggu bayaran'], ['active', 'Aktif'], ['completed', 'Sesi habis'], ['expired', 'Tamat tempoh'], ['cancelled', 'Dibatalkan']] })}
      ${autoRenewBox(sp.auto_renew)}
    </div><p class="muted" style="margin-top:10px;font-size:12.5px">Baki = jumlah sesi − sesi digunakan. "Sesi digunakan" dikira automatik daripada kehadiran; ubah <b>jumlah sesi</b> atau <b>tarikh tamat</b> untuk menambah baki atau melanjutkan tempoh.</p>`,
      onSubmit: async d => {
        const counted = Number(sp.sessions_used || 0) - Number(sp.used_offset || 0), total = Number(d.sessions_total);
        let off = Math.max(Number(d.used_offset || 0), 0);
        if (Number(d.used_set) !== Number(sp.sessions_used || 0)) {   // admin ubah "sesi telah digunakan" terus → simpan bezanya sebagai sesi sebelum sistem
          off = Number(d.used_set) - counted;
          if (off < 0) throw new Error(`${counted} sesi sudah direkod dalam kehadiran pakej ini. Untuk kurangkan, buka Kehadiran pelajar dan tukar / lepaskan sesi tersebut.`);
        }
        const used = counted + off; let st = d.status;
        if (st === 'active' && used >= total) st = 'completed'; if (st === 'completed' && used < total) st = 'active';
        if (val(d.starts_on) && !val(d.expires_on)) d.expires_on = autoEnd(d.starts_on);   // mula diisi, tamat kosong → kira automatik
        const patch = { name: d.name === sp.name ? nameForTotal(d.name, total) : d.name, sessions_total: total, used_offset: off, sessions_used: used, starts_on: val(d.starts_on), expires_on: val(d.expires_on), status: st };
        if (val(d.starts_on) && val(d.starts_on) !== sp.starts_on) patch.auto_start = false; if (val(d.expires_on) && val(d.expires_on) !== sp.expires_on) patch.auto_start = false;   // tarikh ditetapkan admin — tidak dikira semula
        if (total - used > 1) patch.renewal_sent = false;
        patch.auto_renew = !!d.auto_renew; if (patch.auto_renew && !sp.auto_renew) patch.renewal_sent = false;
        await update('student_packages', id, patch); toast('Pakej dikemas kini'); app.render();
      } });
    /* Isi tarikh tamat automatik bila tarikh mula diubah — kecuali admin sudah ubah tarikh tamat sendiri */
    const E = f.elements; let last = E.expires_on.value && E.expires_on.value === autoEnd(E.starts_on.value) ? E.expires_on.value : '';
    E.starts_on.addEventListener('change', () => { const ne = autoEnd(E.starts_on.value); if (!ne) return;
      if (!E.expires_on.value || E.expires_on.value === last) { E.expires_on.value = ne; last = ne; f.querySelector('#spEndHint').innerHTML = `Tarikh tamat diisi automatik: ${fmtShort(ne)} (${vDays}${xDays ? ' + ' + xDays : ''} hari). Boleh diubah.`; } });
    E.expires_on.addEventListener('change', () => { if (E.expires_on.value !== last) last = ''; });
  },
  'cn-print': id => openCreditNote(id),
  'cn-del': id => { const c = byId('credit_notes', id), iv = byId('invoices', c?.invoice_id);
    confirmModal({ title: 'Padam nota kredit?', message: `Nota kredit <b>${esc(c.number || '')}</b> (${RM(c.amount)}) untuk invois <b>${esc(iv?.number || '')}</b> akan dipadam dan baki invois dikira semula. Gunakan hanya jika nota kredit dikeluarkan secara salah.`, ok: 'Padam', danger: true,
      onOk: async () => { await remove('credit_notes', id); await settleLocal(c.invoice_id); toast('Nota kredit dipadam — invois dikira semula'); app.render(); } }); },
  /** Lebihan bayaran selepas nota kredit: batalkan rekod bayaran ujian, rekod wang dipulangkan, atau biarkan. */
  'inv-overpaid': id => {
    const inv = byId('invoices', id), pays = T('payments').filter(p => p.invoice_id === id && p.status === 'confirmed'), paid = paidOf(inv), cr = creditOf(inv), over = refundOf(inv);
    const full = over >= paid - 0.005, pk = T('student_packages').filter(p => p.invoice_id === id && ['active', 'pending'].includes(p.status));
    openModal({ title: `Lebihan bayaran — ${esc(inv.number)}`, submit: 'Simpan', body: `
      <div class="pw-review" style="margin-bottom:12px"><div><span>Invois</span><b>${RM(inv.amount)}</b><small>${esc(studentName(inv.student_id))}</small></div><div><span>Nota kredit</span><b>${RM(cr)}</b></div><div><span>Bayaran diterima</span><b>${RM(paid)}</b><small>${pays.map(p => esc(p.receipt_no || '') + ' · ' + fmtShort(p.paid_on)).join(', ')}</small></div><div><span>Lebihan</span><b style="color:var(--warn)">${RM(over)}</b></div></div>
      ${full ? `<label class="check-row"><input type="radio" name="act" value="void" checked> <span><b>Bayaran ini juga ujian / salah rekod</b> — batalkan rekod bayaran & resit. Invois menjadi Dibatalkan.</span></label>
        <label class="check-row"><input type="radio" name="act" value="refunded"> <span><b>Wang dipulangkan kepada ibu bapa</b> — rekod bayaran ditanda Dipulangkan. Invois menjadi Dibatalkan.</span></label>` : `<p class="hint">Lebihan ${RM(over)} kurang daripada jumlah bayaran — pulangkan secara manual dan catat sebabnya di bawah.</p>`}
      <label class="check-row"><input type="radio" name="act" value="keep" ${full ? '' : 'checked'}> <span>Biarkan dahulu — kekal sebagai "lebihan"</span></label>
      ${F('Sebab / nota', 'reason', { full: true, ph: 'cth. invois & bayaran ujian sistem', value: 'Invois ujian' })}
      ${pk.length ? `<div class="pw-sub">Pakej daripada invois ini:</div>${pk.map(p => `<label class="check-row"><input type="checkbox" name="pk_${p.id}" checked> <span>Batalkan pakej <b>${esc(p.name)}</b> (${LABEL[p.status] || p.status}, ${Number(p.sessions_used || 0)}/${Number(p.sessions_total)} digunakan)</span></label>`).join('')}` : ''}`,
      onSubmit: async d => {
        if (d.act === 'keep') return;
        for (const p of pays) await update('payments', p.id, { status: d.act, void_reason: val(d.reason), voided_at: new Date().toISOString() });
        for (const p of pk) if (d['pk_' + p.id]) await update('student_packages', p.id, { status: 'cancelled' });
        await settleLocal(id);
        toast(d.act === 'void' ? 'Rekod bayaran dibatalkan — invois dibatalkan' : 'Bayaran ditanda Dipulangkan — invois dibatalkan'); app.render();
      } });
  },
  'inv-pk-cancel': id => { const inv = byId('invoices', id), pk = T('student_packages').filter(p => p.invoice_id === id && ['active', 'pending'].includes(p.status));
    confirmModal({ title: 'Batalkan pakej?', message: `Invois <b>${esc(inv.number)}</b> sudah dibatalkan. Batalkan juga: ${pk.map(p => `<b>${esc(p.name)}</b> (${Number(p.sessions_used || 0)}/${Number(p.sessions_total)} digunakan)`).join(', ')}? Rekod kehadiran tidak dipadam.`, ok: 'Batalkan pakej', danger: true,
      onOk: async () => { for (const p of pk) await update('student_packages', p.id, { status: 'cancelled' }); toast('Pakej dibatalkan'); app.render(); } }); },
  'inv-credit': id => {
    const inv = byId('invoices', id), room = Math.max(Number(inv.amount) - creditOf(inv), 0);
    if (room <= 0) return toast('Invois ini sudah dikreditkan sepenuhnya.', true);
    openModal({
      title: `Nota Kredit — ${esc(inv.number)}`, submit: 'Keluarkan Nota Kredit',
      body: `<p class="muted" style="margin-bottom:12px">${esc(studentName(inv.student_id))} · ${esc(inv.description?.split('\n')[0] || LABEL[inv.kind])} · invois ${RM(inv.amount)}${paidOf(inv) > 0 ? ` · telah dibayar ${RM(paidOf(inv))}` : ''}</p>
      <div class="form-grid">
        ${F('Amaun kredit (RM)', 'amount', { type: 'number', step: '0.01', min: 0.01, max: room, value: dueOf(inv) > 0 ? dueOf(inv) : room, req: true })}
        ${F('Tarikh', 'issued_on', { type: 'date', value: todayISO(), req: true })}
        ${F('Sebab', 'reason', { full: true, req: true, ph: 'cth. Berhenti mulai bulan depan / invois salah / diskaun' })}
      </div><p class="muted" style="margin-top:10px;font-size:12.5px">Invois <b>tidak dipadam</b>: nombornya kekal untuk carian dan audit. Jika dikreditkan penuh dan belum dibayar, invois ditandakan Dibatalkan.${paidOf(inv) > 0 ? ' Bayaran yang sudah diterima tidak dipulangkan secara automatik; uruskan bayaran balik secara berasingan.' : ''}</p>`,
      onSubmit: async d => {
        const amt = Number(d.amount); if (!(amt > 0) || amt > room + 0.001) throw new Error(`Amaun mesti antara RM0.01 dan ${RM(room)}.`);
        await insert('credit_notes', { invoice_id: id, amount: amt, reason: d.reason, issued_on: d.issued_on, created_by: adminId() });
        await settleLocal(id);
        const st = invStatus(byId('invoices', id));
        toast(refundOf(byId('invoices', id)) > 0 ? 'Nota kredit dikeluarkan — bayaran sudah diterima untuk invois ini, pilih tindakan' : st === 'void' ? 'Nota kredit dikeluarkan — invois dibatalkan (tiada baki)' : st === 'paid' ? 'Nota kredit dikeluarkan — invois dilunaskan' : `Nota kredit dikeluarkan — baki ${RM(dueOf(byId('invoices', id)))}`); app.render();
        if (refundOf(byId('invoices', id)) > 0) setTimeout(() => ACTIONS['inv-overpaid'](id), 50);   // bayaran sudah diterima: tanya apa perlu dibuat
      },
    });
  },

  'inv-remind': id => {
    const inv = byId('invoices', id), s = byId('students', inv.student_id);
    msgModal({ title: 'Peringatan Bayaran', student: s, build: () => remindText(inv) });
  },
  'copy-remind': async () => { try { await navigator.clipboard.writeText($('#remindText').textContent); toast('Mesej disalin'); } catch { toast('Tidak dapat menyalin — pilih teks secara manual', true); } },
  'inv-void': id => confirmModal({ title: 'Batalkan invois?', message: `Invois <b>${esc(byId('invoices', id).number)}</b> akan ditandakan "Dibatalkan" dan tidak dikira sebagai tunggakan.`, ok: 'Batalkan Invois', danger: true, onOk: async () => { await update('invoices', id, { status: 'void' }); toast('Invois dibatalkan'); app.render(); } }),

  'inv-manual': (id) => {
    const studs = T('students').filter(s => s.status !== 'left').sort((a, b) => a.full_name.localeCompare(b.full_name)), pre = id && byId('students', id) ? id : '';
    setKids(pre ? [{ id: pre, name: byId('students', pre).full_name }] : []);
    const f = openModal({
      title: 'Invois Manual', submit: 'Keluarkan Invois', wide: true,
      body: `<div class="form-grid">
        ${studentPicker(studs, pre)}
        ${famBoxHtml()}
        <div class="full" id="adjBox">${pre ? adjHint(pre) : ''}</div>
        ${F('Jenis', 'kind', { opts: [['personal', 'Personal Coaching'], ['jersey', 'Jersi'], ['registration', 'Pendaftaran'], ['tournament', 'Kejohanan'], ['other', 'Lain-lain']] })}
        ${F('Nama pada invois (adik-beradik, pilihan)', 'bill_to', { ph: 'cth. Tia & Zen' })}
        ${F('Tarikh akhir', 'due', { type: 'date', value: dueDefault(), req: true })}
      </div>
      <h4 style="font-size:13.5px;margin:16px 0 8px">Item invois</h4>
      ${itemsEditor([{ kind: 'fee', unit: 'jam', qty: 1, description: '', amount: 0 }], { note: 'Pilih unit <b>jam</b> untuk personal coaching atau sewa court, <b>sesi</b> untuk kelas, <b>bulan</b> untuk yuran bulanan. Tambah baris diskaun atau pelarasan kredit jika perlu.' })}
      ${F('Tajuk / keterangan tambahan (pilihan)', 'description', { type: 'textarea', full: true, ph: 'cth. Personal Training — November 2026' })}
      <p class="muted" style="margin-top:8px;font-size:12.5px">Untuk pakej sesi, gunakan <b>Jual Pakej</b> (boleh juga tambah pendaftaran & diskaun di situ).</p>`,
      onSubmit: async d => {
        const its = readItems(d), amt = itemsTotal(its);
        const inv = await insert('invoices', { student_id: d.student_id, kind: d.kind, amount: amt, bill_to: val(d.bill_to), description: val(d.description) || its[0].description, due_date: d.due, issued_on: todayISO(), status: 'issued' });
        await saveItems(inv.id, its); await applyMerges(d, inv.id, inv.number); toast('Invois dikeluarkan'); app.render();
      },
    });
    bindItems(f); bindFamily(f, pre || null); watchAdj(f); bindPicker(f, studs, pre, () => { const v = f.elements.student_id.value; if (v !== f._famMain) { f._famMain = v; f._famReset(v); } });
  },

  /* ---- Jual pakej: Lokasi -> Program -> Pelajar -> Pakej ---- */
  'sell': (id, progId, ctxCls) => {
    const preStudent = id && byId('students', id) ? id : '';
    const studs = T('students').filter(s => ['active', 'awaiting_payment', 'paused'].includes(s.status)).sort((a, b) => a.full_name.localeCompare(b.full_name));
    if (!T('packages').some(p => p.active)) return toast('Belum ada pakej. Tetapkan katalog pakej dahulu.', true);
    const firstPkg = (() => { const last = preStudent && studentPackages(preStudent).filter(p => p.status !== 'cancelled').sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')))[0];
      const again = last && catalogFor(last.programme_id).find(c => Number(c.sessions) === Number(last.sessions_total));   /* ulang pakej terakhir pelajar */
      const sp = preStudent && byId('students', preStudent)?.programme_id; return again || (sp && catalogFor(sp)[0]) || T('packages').find(p => p.active); })();
    const f = openModal({
      title: 'Jual Pakej', submit: 'Keluarkan Invois', wide: true,
      body: `<div class="form-grid">
        ${studentPicker(studs, preStudent)}
        <div class="full" id="adjBox">${preStudent ? adjHint(preStudent) : ''}</div>
        <label class="f full">4. Pakej<select name="package_id" required>${pkgOptions(firstPkg?.id, null, preStudent)}</select></label>
        ${F('Cara latihan', 'mode', { value: (firstPkg?.mode_policy || 'choose') === 'choose' ? 'parent' : firstPkg?.schedule_mode || 'fixed', opts: MODE_OPTS })}
        ${F('Harga (RM)', 'price', { type: 'number', step: '0.01', min: 0, value: pkgPriceFor(preStudent, firstPkg).def || firstPkg?.price || '', req: true })}
        <div class="full" id="priceOpts"></div>
        ${F('Yuran pendaftaran (RM)', 'reg', { type: 'number', step: '0.01', min: 0, ph: 'Kosongkan jika tiada' })}
        ${F('Jersi (RM)', 'jersey', { type: 'number', step: '0.01', min: 0, ph: 'Kosongkan jika tiada' })}
        ${F('Diskaun (RM)', 'discount', { type: 'number', step: '0.01', min: 0, ph: 'Kosongkan jika tiada' })}
        ${F('Tarikh akhir bayaran', 'due', { type: 'date', value: dueDefault(), req: true })}
        ${autoRenewBox(false)}
      </div><div id="sellCls" style="margin-top:12px"></div><div id="sellNote" class="muted" style="margin-top:10px;font-size:12.5px"></div>`,
      onSubmit: async d => {
        const pkg = byId('packages', d.package_id), s = byId('students', d.student_id);
        await sellPackage({ studentId: d.student_id, pkg, price: Number(d.price), mode: d.mode, due: d.due, reg: d.reg, jersey: d.jersey, discount: d.discount, autoRenew: !!d.auto_renew });
        /* terus masukkan ke kelas (jadual tetap) supaya nama pelajar ada dalam jadual sesi */
        const nCls = d.cls ? await enrolInto(d.student_id, d.cls) : 0; if (nCls) toast(`Didaftar ke ${nCls} kelas`);
        if (byId('programmes', pkg.programme_id)?.kind === 'personal') setTimeout(() => confirmModal({ title: 'Jadualkan sesi personal sekarang?', message: 'Pakej personal sudah dijual. Tetapkan tarikh & coach sekarang supaya pelajar tidak tercicir dari jadual.', ok: 'Jadualkan sekarang',
          onOk: () => setTimeout(() => ACTIONS['cal-personal']?.({ students: [d.student_id], programme_id: pkg.programme_id, venue_id: byId('students', d.student_id)?.venue_id || '' }), 60) }), 120);
        toast(`Invois dikeluarkan untuk ${s.full_name}`); app.render();
      },
    });
    const note = () => {
      const fd = new FormData(f), pkg = byId('packages', fd.get('package_id')), sid = fd.get('student_id');
      const enrolled = sid ? T('class_enrolments').some(e => e.student_id === sid) : true, prev = sid && pkg ? studentPackages(sid).find(p => p.programme_id === pkg.programme_id && p.status === 'active') : null;
      /* Jadual tetap (kumpulan): pilih kelas terus — pelajar didaftar sebaik pakej dijual */
      const box = f.querySelector('#sellCls'), personal = pkg && byId('programmes', pkg.programme_id)?.kind === 'personal';
      if (box) { const keep = new Set([...box.querySelectorAll('input[name=cls]:checked')].map(x => x.value)), want = sid && pkg && !personal && fd.get('mode') !== 'flexible';
        const k2 = want ? sid + '|' + pkg.programme_id + '|' + fd.get('mode') : ''; if (box.dataset.k !== k2) { box.dataset.k = k2;
          box.innerHTML = want ? `<div class="f full"><span>${fd.get('mode') === 'parent' ? 'Masukkan ke kelas (jika ibu bapa pilih jadual tetap)' : 'Masukkan ke kelas'}</span>${classPicker(sid, pkg.programme_id)}<span class="hint">Pilih satu atau lebih (cth. Sabtu & Ahad) supaya nama pelajar terus ada dalam jadual sesi.</span></div>`
            : personal && sid ? `<div class="hint">Pakej personal: selepas simpan, anda akan diminta menjadualkan tarikh & coach.</div>` : '';
          box.querySelectorAll('input[name=cls]').forEach(x => { if ((keep.has(x.value) || x.value === f.dataset.ctxCls) && !x.disabled) x.checked = true; }); } }
      const po = f.querySelector('#priceOpts'), pk2 = (sid || '') + '|' + (pkg?.id || '');
      if (po && po.dataset.k !== pk2) { po.dataset.k = pk2; const pi = pkgPriceFor(sid, pkg);
        if (pi.def) f.elements.price.value = pi.def;
        po.innerHTML = pi.opts.length > 1 ? `<div class="chips" style="margin-top:-4px">${pi.opts.map(o => `<button type="button" class="chip ${Number(f.elements.price.value) === o.v ? 'on' : ''}" data-pv="${o.v}" title="${esc(o.why || '')}">${o.label}: ${RM(o.v)}</button>`).join('')}</div><div class="hint">${pi.isOld ? 'Pelajar sedia ada — harga lama dipilih secara automatik.' : 'Pelajar baru — harga baharu.'} Tekan untuk tukar.</div>` : '';
        po.querySelectorAll('[data-pv]').forEach(b => b.addEventListener('click', () => { f.elements.price.value = b.dataset.pv; po.querySelectorAll('[data-pv]').forEach(x => x.classList.toggle('on', x === b)); })); }
      f.querySelector('#sellNote').innerHTML = `${prev ? `<div class="hint warn">Pelajar masih ada pakej aktif ${esc(prev.name)} (baki ${pkgRemaining(prev)}). Pakej baharu akan aktif selepas bayaran dan dipakai selepas yang lama habis.</div>` : ''}Pakej aktif secara automatik apabila bayaran disahkan; tempoh sah bermula dari tarikh bayaran. Kadar boleh diubah untuk pelajar lama yang kekal harga lama.`;
    };
    const syncPkg = () => { const pkg = byId('packages', f.elements.package_id.value); if (pkg) { f.elements.price.value = pkgPriceFor(f.elements.student_id.value, pkg).def || pkg.price; const pol = pkg.mode_policy || 'choose';
      [...f.elements.mode.options].forEach(o => { o.disabled = pol !== 'choose' && o.value !== pol; }); f.elements.mode.value = pol === 'choose' ? 'parent' : pol; } };
    /* Senarai pakej ikut program yang ditapis; jika tiada tapisan, ikut program pelajar yang dipilih */
    const pkgFilter = () => {
      const E = f.elements, st = byId('students', E.student_id.value), fp = E.f_prog.value;
      const only = fp && fp !== 'none' ? new Set([fp]) : st ? stuProgs(st) : new Set();
      const key = [...only].sort().join(',') + '|' + (E.student_id.value || ''); if (f.dataset.pk === key) return note();
      f.dataset.pk = key; const cur = E.package_id.value;
      let html = pkgOptions(cur, only, E.student_id.value); if (!html) html = pkgOptions(cur, null, E.student_id.value);
      E.package_id.innerHTML = html;
      if (E.package_id.value !== cur) syncPkg();
      note();
    };
    f.elements.package_id.addEventListener('change', () => { syncPkg(); note(); });
    f.elements.mode.addEventListener('change', note);
    watchAdj(f); bindPicker(f, studs, preStudent, pkgFilter);
    /* Pelajar sudah dipilih (dari senarai pelajar / kelas): sembunyikan penapis lokasi & program — tunjuk ringkasan sahaja */
    if (preStudent && typeof preStudent === 'string') {
      const st = byId('students', preStudent), hideEls = ['f_venue', 'f_prog', 'f_q'].map(n => f.elements[n]?.closest('label, .f')).filter(Boolean);
      const cx = typeof ctxCls === 'string' && byId('classes', ctxCls);
      hideEls.forEach(x => { x.style.display = 'none'; }); f.elements.student_id.closest('label').style.display = 'none';
      const sum = document.createElement('div'); sum.className = 'full hint'; sum.id = 'sellWho';
      sum.innerHTML = `<b>${esc(st?.full_name || '')}</b> · ${esc([progName(st?.programme_id), venueName(st?.venue_id)].filter(x => x && x !== '—').join(' · '))}${cx ? `<br>Untuk kelas: <b>${esc(progName(cx.programme_id))} · ${DAYS[cx.weekday].slice(0, 3)} ${String(cx.start_time).slice(0, 5)} · ${esc(venueName(cx.venue_id))}</b>` : ''} <button type="button" class="btn sm" id="sellWhoChg" style="margin-left:8px">Tukar pelajar</button>`;
      hideEls[0]?.parentNode.insertBefore(sum, hideEls[0]);
      sum.querySelector('#sellWhoChg').addEventListener('click', () => { hideEls.forEach(x => { x.style.display = ''; }); f.elements.student_id.closest('label').style.display = ''; sum.remove(); });
      if (cx) f.dataset.ctxCls = cx.id;
    }
    /* Dari kelas group: tapis pakej ikut program kelas (kekalkan pelajar yang dipilih) */
    if (progId && typeof progId === 'string' && [...f.elements.f_prog.options].some(o => o.value === progId)) {
      const E = f.elements; E.f_prog.value = progId; E.f_prog.dispatchEvent(new Event('change'));
      if (preStudent && E.student_id.value !== preStudent) { E.f_prog.value = ''; E.f_prog.dispatchEvent(new Event('change')); }
    }
  },
});

/* =====================================================================
   PAKEJ  (tab: Pakej Pelajar | Katalog)
   ===================================================================== */
const SP_FILTERS = [['active', 'Aktif'], ['low', 'Hampir habis'], ['expiring', 'Hampir tamat'], ['pending', 'Menunggu bayaran'], ['done', 'Selesai / Tamat']];
const spMatch = (p, f) => f === 'active' ? p.status === 'active' : f === 'low' ? p.status === 'active' && pkgRemaining(p) <= 1 : f === 'expiring' ? p.status === 'active' && p.expires_on && daysLeft(p) <= 7 : f === 'pending' ? p.status === 'pending' : ['completed', 'expired', 'cancelled'].includes(p.status);

VIEWS.pakej = () => {
  const tab = UI.pkgTab || 'student';
  const all = T('student_packages');
  const un = unallocated();
  return `
  ${pageHead('Pakej', 'Katalog pakej dan baki sesi pelajar. Invois pembaharuan dikeluarkan automatik apabila baki tinggal 1 sesi — hanya untuk pakej bulanan (Auto bulanan ON).',
    tab === 'catalog' ? `<button class="btn primary" data-action="pkg-add">${ic('plus', 'sm')} Pakej Baharu</button>` : `<button class="btn primary" data-action="sell">${ic('tag', 'sm')} Jual Pakej</button>`)}
  <div class="chips">${[['student', 'Pakej Pelajar'], ['catalog', 'Katalog Pakej']].map(([k, l]) => `<button class="chip ${tab === k ? 'on' : ''}" data-action="pkg-tab" data-id="${k}">${l}</button>`).join('')}</div>
  ${tab === 'catalog' ? catalogView() : `
  <div class="grid kpis mb" style="grid-template-columns:repeat(4,minmax(0,1fr))">
    ${[['Aktif', all.filter(p => spMatch(p, 'active')).length, 't-ok', 'tag'], ['Hampir habis', lowPackages().length, 't-info', 'alert'], ['Tamat ≤ 7 hari', expiringPackages().length, 't-warn', 'clock'], ['Menunggu bayaran', all.filter(p => p.status === 'pending').length, 't-purple', 'wallet']].map(([l, v, tone, icon]) => `<div class="card kpi"><div class="kpi-top"><span class="kpi-label">${l}</span><span class="kpi-ico ${tone}">${ic(icon)}</span></div><div class="kpi-val">${v}</div></div>`).join('')}
  </div>
  ${un.length ? `<div class="card mb" style="border-color:var(--bad)"><div class="card-head"><div><h3>Kehadiran belum dipadankan dengan pakej</h3><div class="sub">Sesi dihadiri tetapi pelajar tiada pakej aktif. Jual pakej — kehadiran ini akan dipadankan secara automatik selepas bayaran.</div></div><span class="badge b-bad">${un.length}</span></div>
    <ul class="list">${[...new Set(un.map(a => a.student_id))].map(sid => `<li class="list-item">${avatar(studentName(sid))}<div class="li-main"><div class="li-title">${esc(studentName(sid))}</div><div class="li-sub">${un.filter(a => a.student_id === sid).length} sesi belum dipadankan</div></div>${T('student_packages').some(p => p.student_id === sid && ['active', 'pending'].includes(p.status)) ? `<button class="btn sm" data-action="att-link" data-id="${sid}">Pautkan ke pakej</button> ` : ''}<button class="btn sm primary" data-action="sell" data-id="${sid}">Jual Pakej</button></li>`).join('')}</ul></div>` : ''}
  ${studentView()}`}`;
};

/* Hadir terakhir / sesi seterusnya pelajar */
const lastSeen = sid => {
  const t0 = todayISO(), att = T('attendance').filter(a => a.student_id === sid);
  const last = att.filter(a => ['present', 'late'].includes(a.status) && (a.session_date || '') <= t0).map(a => a.session_date).sort().pop();
  const next = att.filter(a => a.status === 'booked' && (a.session_date || '') >= t0).map(a => a.session_date).sort()[0];
  return `${last ? 'Hadir terakhir ' + fmtShort(last) : 'Belum hadir'}${next ? ' · seterusnya ' + fmtShort(next) : ''}`;
};
/* Sesi yang sudah digunakan sedangkan invois pakej belum dibayar penuh */
const unpaidUsed = p => { const inv = byId('invoices', p.invoice_id); if (!inv || inv.status === 'paid' || inv.status === 'cancelled') return 0; return T('attendance').filter(a => a.student_package_id === p.id && ['present', 'late', 'absent', 'late_cancel'].includes(a.status)).length; };
function studentView() {
  const f = UI.spFilter || 'active', q = (UI.spQ || '').toLowerCase();
  const rows = T('student_packages').filter(p => spMatch(p, f) && !isOldPkg(p) && (!q || studentName(p.student_id).toLowerCase().includes(q)))
    .sort((a, b) => (a.status === 'active' ? pkgRemaining(a) : 99) - (b.status === 'active' ? pkgRemaining(b) : 99) || studentName(a.student_id).localeCompare(studentName(b.student_id)));
  return `<div class="card">
    <div class="toolbar"><label class="field grow">${ic('search', 'sm')}<input id="spSearch" data-on-input="sp-q" placeholder="Cari pelajar…" value="${esc(UI.spQ || '')}"></label></div>
    <div class="chips" style="padding:12px 20px 0;margin:0">${SP_FILTERS.map(([k, l]) => `<button class="chip ${f === k ? 'on' : ''}" data-action="sp-filter" data-id="${k}">${l}<span class="n">${T('student_packages').filter(p => spMatch(p, k)).length}</span></button>`).join('')}</div>
    <div class="table-wrap"><table>
      <thead><tr><th>Pelajar</th><th>Pakej</th><th>Baki sesi</th><th>Tamat</th><th>Status</th><th></th></tr></thead>
      <tbody>${rows.map(p => {
        const rem = pkgRemaining(p), used = Number(p.sessions_used || 0), pct = Math.round(used / p.sessions_total * 100), dl = daysLeft(p), inv = byId('invoices', p.invoice_id), s = byId('students', p.student_id);
        return `<tr>
          <td><div class="cell-person">${avatar(studentName(p.student_id))}<div><b><a href="javascript:void 0" data-action="student-view" data-id="${p.student_id}">${esc(studentName(p.student_id))}</a></b><span>${esc(s?.guardian_name || '')}</span><span style="font-size:11.5px">${lastSeen(p.student_id)}</span></div></div></td>
          <td>${esc(p.name)}<div class="muted" style="font-size:12px">${modeLabel(p)} · ${RM(p.price)}</div>${['pending', 'active', 'completed'].includes(p.status) ? `<button type="button" class="chip ${p.auto_renew ? 'on' : ''}" style="margin-top:4px;font-size:11.5px;padding:2px 10px" data-action="sp-autorenew" data-id="${p.id}" title="Pakej bulanan: invois pembaharuan dijana automatik bila baki tinggal 1 sesi">${p.auto_renew ? 'Auto bulanan: ON' : 'Auto bulanan: OFF'}</button>` : ''}</td>
          <td style="min-width:140px">${p.status === 'pending' ? '<span class="muted">—</span>' : `<div style="display:flex;align-items:center;gap:8px"><div class="bar" style="flex:1"><span style="width:${pct}%;background:${rem <= 1 ? 'var(--bad)' : 'var(--brand)'}"></span></div><b class="num" style="font-size:12.5px;color:${rem <= 1 ? 'var(--bad)' : 'var(--ink)'}">${rem}</b></div><div class="muted" style="font-size:11.5px">${used}/${p.sessions_total} digunakan</div>`}</td>
          <td class="num">${p.expires_on ? fmtShort(p.expires_on) + `<div class="muted" style="font-size:11.5px;color:${dl != null && dl <= 7 && p.status === 'active' ? 'var(--bad)' : ''}">${p.status === 'active' ? (dl < 0 ? 'lewat ' + -dl + ' hari' : dl + ' hari lagi') : ''}</div>` : '—'}</td>
          <td>${unpaidUsed(p) ? `<span class="badge b-bad" title="Sesi sudah dihadiri tetapi invois pakej belum dijelaskan">${unpaidUsed(p)} sesi hadir · belum bayar</span><br>` : ''}${badge(p.status === 'pending' ? 'pending' : p.status, p.status === 'pending' ? 'Menunggu bayaran' : p.status === 'completed' ? 'Sesi habis' : undefined)}${inv && inv.status === 'issued' ? `<div class="muted" style="font-size:11.5px">${esc(inv.number)}${invStatus(inv) === 'overdue' ? ' · lewat' : ''}</div>${p.status === 'active' ? `<span class="badge b-warn" style="margin-top:3px">Bayaran separa · baki ${RM(Number(inv.amount) - creditOf(inv) - paidOf(inv))}</span>` : ''}` : ''}</td>
          <td style="white-space:nowrap">${p.status === 'active' && rem <= 1 && s?.guardian_phone ? `<button class="btn sm" data-action="sp-remind" data-id="${p.id}" title="Peringatan WhatsApp">${ic('msg', 'sm')}</button> ` : ''}${(p.status !== 'active' || rem <= 3) && ['active', 'completed', 'expired'].includes(p.status) && !T('student_packages').some(x => x.renewal_of === p.id) && !T('student_packages').some(x => x.student_id === p.student_id && x.status === 'pending') ? `<button class="btn sm" data-action="sell" data-id="${p.student_id}">Perbaharui</button> ` : ''}<button class="btn sm" data-action="sp-edit" data-id="${p.id}" title="Laras pakej">${ic('edit', 'sm')}</button> ${['pending', 'active'].includes(p.status) ? `<button class="btn sm" data-action="sp-cancel" data-id="${p.id}" title="Batalkan pakej">${ic('x', 'sm')}</button>` : ''}</td></tr>`;
      }).join('') || `<tr><td colspan="6" class="empty">Tiada pakej dalam paparan ini.</td></tr>`}</tbody>
    </table></div></div>`;
}

function catalogView() {
  const progs = T('programmes').slice().sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0));
  return progs.map(pr => {
    const list = T('packages').filter(p => p.programme_id === pr.id).sort((a, b) => a.sort - b.sort || a.sessions - b.sessions);
    const hasClass = T('classes').some(c => c.programme_id === pr.id && c.active);
    return `<div class="card mb"><div class="card-head"><div><h3>${esc(pr.name)}</h3><div class="sub">${T('classes').filter(c => c.programme_id === pr.id && c.active).length} kelas · ${list.filter(p => p.active).length} pakej aktif</div></div><button class="btn sm" data-action="pkg-add" data-id="${pr.id}">${ic('plus', 'sm')} Pakej</button></div>
      ${list.length ? `<div class="table-wrap"><table><thead><tr><th>Pakej</th><th>Sesi</th><th>Harga baru</th><th>Pelajar lama</th><th>Per sesi</th><th>Sah</th><th>Cara</th><th></th></tr></thead><tbody>${list.map(p => `<tr>
        <td><b>${esc(p.name)}</b>${p.active ? '' : ' ' + badge('paused', 'Tidak aktif')}</td><td class="num">${p.sessions}</td><td class="num"><b>${RM(p.price)}</b></td><td class="num">${p.price_existing != null ? RM(p.price_existing) : '<span class="muted">sama</span>'}</td><td class="num muted">${RM(p.price / p.sessions)}</td><td class="num">${p.valid_days} hari</td><td>${MODE_POL[p.mode_policy || 'choose']}</td>
        <td><button class="btn sm" data-action="pkg-edit" data-id="${p.id}">${ic('edit', 'sm')}</button></td></tr>`).join('')}</tbody></table></div>`
      : `<div class="empty" style="padding:18px">${hasClass ? '<b style="color:var(--bad)">Program ini ada kelas tetapi belum ada pakej</b> — pelajar tidak boleh didaftarkan.' : 'Belum ada pakej.'}</div>`}</div>`;
  }).join('');
}

Object.assign(INPUTS, { 'sp-q': v => { UI.spQ = v; app.render(); } });
const MODE_POL = { fixed: 'Tetap sahaja', flexible: 'Fleksibel sahaja', choose: 'Ibu bapa pilih' };

const pkgForm = (p, progId) => `<div class="form-grid">
  ${F('Program', 'programme_id', { value: p?.programme_id || progId, req: true, opts: [['', '— Pilih —'], ...T('programmes').filter(x => x.active).map(x => [x.id, x.name])] })}
  ${F('Nama pakej', 'name', { value: p?.name, ph: 'cth. Foundation · 8 sesi (kosong = automatik)', full: true })}
  ${F('Bilangan', 'sessions', { type: 'number', min: 1, value: p?.sessions ?? 8, req: true })}
  ${F('Unit', 'unit', { value: p?.unit || 'sesi', opts: [['sesi', 'Sesi'], ['jam', 'Jam (pakej jam, cth. personal 30 jam)']] })}
  ${F('Harga pelajar baru (RM)', 'price', { type: 'number', step: '0.01', min: 0, value: p?.price, req: true })}
  ${F('Harga pelajar lama (RM)', 'price_existing', { type: 'number', step: '0.01', min: 0, value: p?.price_existing ?? '', ph: 'Kosongkan jika sama' })}
  ${F('Sah (hari)', 'valid_days', { type: 'number', min: 1, value: p?.valid_days ?? 62, req: true })}
  ${F('Cara latihan', 'mode_policy', { value: p?.mode_policy || 'choose', opts: [['choose', 'Ibu bapa pilih (tetap atau fleksibel)'], ['fixed', 'Jadual tetap sahaja'], ['flexible', 'Fleksibel sahaja (tempah sendiri)']] })}
  ${F('Lalai jika admin yang tetapkan', 'schedule_mode', { value: p?.schedule_mode || 'fixed', opts: [['fixed', 'Jadual tetap'], ['flexible', 'Fleksibel (tempah sendiri)']] })}
  ${p ? `<label class="f full" style="flex-direction:row;align-items:center;gap:8px"><input type="checkbox" name="active" value="1" ${p.active ? 'checked' : ''} style="width:auto;height:auto"> Pakej aktif (boleh dijual)</label>` : ''}
</div><p class="muted" style="font-size:12.5px;margin-top:10px">Pakej terpakai kepada semua kelas dalam program yang sama. Menukar harga tidak mengubah pakej yang sudah dijual.</p>`;
const pkgPatch = (d, edit) => ({ programme_id: d.programme_id, name: (d.name || '').trim() || `${progName(d.programme_id)} · ${d.sessions} ${d.unit || 'sesi'}`, sessions: Number(d.sessions), unit: d.unit || 'sesi', mode_policy: d.mode_policy || 'choose', schedule_mode: d.mode_policy === 'fixed' || d.mode_policy === 'flexible' ? d.mode_policy : (d.schedule_mode || 'fixed'), price: Number(d.price), price_existing: d.price_existing === '' || d.price_existing == null ? null : Number(d.price_existing), valid_days: Number(d.valid_days), schedule_mode: d.schedule_mode, active: edit ? d.active === '1' : true });

Object.assign(ACTIONS, {
  'pkg-tab': id => { UI.pkgTab = id; app.render(); },
  /* Pautkan sesi yang sudah dihadiri (tiada pakej) ke pakej pilihan — untuk invois yang lambat dikeluarkan */
  'att-link': async sid => {
    if (S.mode === 'supabase') { try { await loadStudentHistory(sid); } catch (_) {} }   // termasuk sesi lama di luar 90 hari
    const un = unallocated().filter(a => a.student_id === sid).sort((a, b) => (a.session_date || '').localeCompare(b.session_date || ''));
    // termasuk pakej lama (tamat tempoh / habis) yang masih ada baki — untuk sesi lama yang tertinggal dipautkan
    const pk = T('student_packages').filter(p => p.student_id === sid && (['active', 'pending'].includes(p.status) || (['expired', 'completed'].includes(p.status) && pkgRemaining(p) > 0)))
      .sort((a, b) => (['active', 'pending'].includes(b.status) - ['active', 'pending'].includes(a.status)) || (a.created_at || '').localeCompare(b.created_at || ''));
    if (!un.length) return toast('Tiada sesi yang belum dipadankan untuk pelajar ini.');
    if (!pk.length) return ACTIONS.sell(sid);
    const lbl = a => { const ses = byId('class_sessions', a.session_id), c = ses && byId('classes', ses.class_id); return `${fmtShort(a.session_date)} · ${c ? progName(c.programme_id) : ''} · ${LABEL[a.status]}`; };
    openModal({ title: `Pautkan sesi — ${esc(studentName(sid))}`, submit: 'Pautkan', body: `<p class="muted" style="font-size:13px;margin-bottom:10px">Sesi yang sudah dihadiri tanpa pakej. Tandakan sesi yang patut ditolak daripada pakej (contoh: invois dikeluarkan lambat). Tarikh sesi akan tertera dalam butiran invois pakej.</p>
      <label class="f full">Pakej<select name="sp">${pk.map(p => `<option value="${p.id}">${esc(p.name)} · ${p.status === 'pending' ? 'menunggu bayaran' : 'baki ' + pkgRemaining(p)}${['expired', 'completed'].includes(p.status) ? ' · ' + (p.status === 'expired' ? 'tamat tempoh' : 'habis') : ''}${p.expires_on ? ' · tamat ' + fmtShort(p.expires_on) : ''}</option>`).join('')}</select></label>
      <div class="langchk" style="flex-direction:column;gap:6px;margin-top:10px;max-height:300px;overflow:auto">${un.map(a => `<label><input type="checkbox" name="att" value="${a.id}" checked> ${esc(lbl(a))}</label>`).join('')}</div>`,
      onSubmit: async d => {
        const ids = [].concat(d.att || []).filter(Boolean); if (!ids.length) throw new Error('Tandakan sekurang-kurangnya satu sesi.');
        const sp = byId('student_packages', d.sp);
        if (Number(sp.sessions_total) - Number(sp.sessions_used || 0) < ids.length) throw new Error(`Baki pakej hanya ${Number(sp.sessions_total) - Number(sp.sessions_used || 0)} sesi. Kurangkan sesi yang ditanda.`);
        for (const id of ids) await update('attendance', id, { student_package_id: sp.id });
        const inv = byId('invoices', sp.invoice_id), dates = ids.map(id => byId('attendance', id)).map(a => fmtShort(a.session_date)).join(', ');
        if (inv) { const it = itemsOf(inv.id).find(i => i.kind === 'package'); if (it) await update('invoice_items', it.id, { details: [it.details, 'Termasuk sesi yang telah dihadiri: ' + dates].filter(Boolean).join('\n') }); }
        if (S.mode === 'supabase') await refresh(['student_packages', 'attendance']);
        toast(`${ids.length} sesi dipautkan ke ${sp.name}`); app.render();
      } });
  },
  'sp-filter': id => { UI.spFilter = id; app.render(); },
  'sp-autorenew': async id => {
    const p = byId('student_packages', id); if (!p) return;
    const on = !p.auto_renew, patch = { auto_renew: on };
    if (on && !T('student_packages').some(x => x.renewal_of === p.id)) patch.renewal_sent = false;   // boleh jana semula bila kehadiran seterusnya direkod
    await update('student_packages', id, patch);
    toast(on ? 'Auto bulanan ON — invois pembaharuan dijana bila baki tinggal 1 sesi' : 'Auto bulanan OFF — tiada invois pembaharuan automatik'); app.render();
  },
  'pkg-add': progId => openModal({ title: 'Pakej Baharu', submit: 'Tambah', body: pkgForm(null, progId), onSubmit: async d => { await insert('packages', { ...pkgPatch(d), sort: T('packages').filter(p => p.programme_id === d.programme_id).length + 1 }); toast('Pakej ditambah'); app.render(); } }),
  'pkg-edit': id => openModal({
    title: 'Edit Pakej', body: pkgForm(byId('packages', id)) + `<div style="margin-top:14px"><button type="button" class="btn sm danger-o" data-action="cat-pkg-del" data-id="${id}">${ic('trash', 'sm')} Padam pakej</button></div>`,
    onSubmit: async d => { await update('packages', id, pkgPatch(d, true)); toast('Pakej dikemas kini'); app.render(); },
  }),
  'cat-pkg-del': id => confirmModal({ title: 'Padam pakej?', message: 'Pakej yang sudah dijual kepada pelajar kekal (salinan disimpan). Pertimbangkan "Tidak aktif" sahaja.', ok: 'Padam', danger: true, onOk: async () => { await remove('packages', id); closeModal(); toast('Pakej dipadam'); app.render(); } }),
  'sp-remind': id => {
    const p = byId('student_packages', id), s = byId('students', p.student_id);
    msgModal({ title: 'Peringatan Pakej', student: s, build: () => msgPackageLow({ guardian: s.guardian_name, student: s.full_name, pkg: p.name, left: pkgRemaining(p), until: p.expires_on ? fmtDate(p.expires_on) : '', academy: academy().name }) });
  },
  'sp-cancel': id => confirmModal({ title: 'Batalkan pakej?', message: 'Pakej tidak lagi digunakan. Invois berkaitan perlu dibatalkan secara berasingan jika belum dibayar.', ok: 'Batalkan Pakej', danger: true, onOk: async () => { await update('student_packages', id, { status: 'cancelled' }); toast('Pakej dibatalkan'); app.render(); } }),
});

/** Nama pakej ikut bilangan sesi sebenar: "Performance · 4 sessions" + 3 sesi → "Performance · 3 sessions". */
export function nameForTotal(name, tot) { return String(name || '').replace(/\b\d+(\s*)(sessions?|sesi|kali|x)\b/i, (m, sp, u) => `${tot}${sp}${u}`); }
