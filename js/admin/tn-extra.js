// Tambahan kejohanan: keputusan & hadiah, bantahan, gabung kategori kecil, cadangan seed, imbas resit, cetak PDF.
import { ACTIONS } from '../registry.js';
import { S, update, rpc } from '../data.js';
import { esc, toast, app, openModal, confirmModal, F, RM, fmtShort } from '../ui.js';
import { T, byId, entryLabel } from './helpers.js';
import { openDoc } from '../docview.js';

const catsOf = tid => T('tournament_categories').filter(c => c.tournament_id === tid);
const entriesOf = cid => T('tournament_entries').filter(e => e.category_id === cid);
const koOf = cid => T('tournament_matches').filter(m => m.category_id === cid && (m.stage || 'ko') === 'ko');
const PL = { 1: '🥇 Juara', 2: '🥈 Naib juara', 3: '🥉 Separuh akhir' };

/* Kedudukan 1/2/3 daripada cabutan kalah mati */
export function placesOf(cid) {
  const ms = koOf(cid); if (!ms.length) return { done: false, list: [] };
  const mx = Math.max(...ms.map(m => m.round_no)), fin = ms.find(m => m.round_no === mx), out = [];
  if (fin && ['done', 'walkover'].includes(fin.status) && fin.winner) { out.push({ place: 1, id: fin.winner }); const ru = fin.winner === fin.entry_a ? fin.entry_b : fin.entry_a; if (ru) out.push({ place: 2, id: ru }); }
  if (mx > 1) ms.filter(m => m.round_no === mx - 1 && ['done', 'walkover'].includes(m.status) && m.winner).forEach(m => { const l = m.winner === m.entry_a ? m.entry_b : m.entry_a; if (l) out.push({ place: 3, id: l }); });
  return { done: !!(fin && fin.status !== 'pending'), list: out };
}
/* Amaun hadiah daripada jadual hadiah ("Kategori | Juara | Naib juara | Separuh akhir") */
function prizeFor(t, cat, place) {
  const rows = String(t.prizes || '').split('\n').filter(l => l.includes('|')).map(l => l.split('|').map(x => x.trim()));
  const nm = String(cat.name).toLowerCase(), r = rows.slice(1).find(x => { const k = x[0].toLowerCase(); return k && (nm.includes(k) || k.includes(nm)); });
  const v = r?.[place]; const n = v ? Number((String(v).match(/RM\s*([\d,]+)/i) || [])[1]?.replace(/,/g, '')) : null;
  return { text: v || '', amount: Number.isFinite(n) ? n : null };
}

export function tabResults(t) {
  const cats = catsOf(t.id); setTimeout(() => loadProtests(t.id), 0);
  const all = cats.map(c => ({ c, p: placesOf(c.id) }));
  const done = all.filter(x => x.p.done).length, owe = all.flatMap(x => x.p.list).filter(x => !byId('tournament_entries', x.id)?.prize_paid_at).length;
  return `<div class="card card-pad mb" style="display:flex;gap:10px;flex-wrap:wrap;align-items:center"><div style="flex:1;min-width:220px"><b style="font-size:15px">🏆 Keputusan & hadiah</b><div class="muted" style="font-size:12.5px">${done}/${cats.length} kategori selesai · ${owe} pemenang belum terima hadiah. Pemenang dikemas kini automatik bila umpire sahkan perlawanan akhir.</div></div>
      <button class="btn" data-action="tx-print" data-id="${t.id}" data-key="winners">🖨 Senarai pemenang</button><button class="btn" data-action="tx-print" data-id="${t.id}" data-key="counter">🖨 Senarai kaunter</button><button class="btn" data-action="tx-print" data-id="${t.id}" data-key="sheets">🖨 Borang skor umpire</button><button class="btn" data-action="tx-print" data-id="${t.id}" data-key="draws">🖨 Carta cabutan</button></div>
    <div class="grid g-2 mb">${all.filter(x => x.p.list.length).map(({ c, p }) => `<div class="card card-pad"><div style="display:flex;gap:8px;align-items:center;margin-bottom:6px"><b style="flex:1">${esc(c.name)}</b>${p.done ? '<span class="badge b-ok">Selesai</span>' : '<span class="badge">Berlangsung</span>'}</div>
      ${p.list.sort((a, b) => a.place - b.place).map(x => { const e = byId('tournament_entries', x.id), pz = prizeFor(t, c, x.place);
        return `<div style="display:flex;gap:8px;align-items:center;padding:7px 0;border-top:1px solid var(--line);font-size:13px"><div style="flex:1"><b>${PL[x.place]}</b> · ${esc(entryLabel(e))}<div class="muted" style="font-size:11.5px">${esc(e?.club || '')}${e?.guardian_phone ? ' · ' + esc(e.guardian_phone) : ''}${pz.text ? ' · hadiah: ' + esc(pz.text) : ''}</div></div>
          ${e?.prize_paid_at ? `<button class="btn sm" data-action="tx-prize" data-id="${x.id}" data-key="0" title="Batal">✓ Diserah ${fmtShort(e.prize_paid_at.slice(0, 10))}${e.prize_amount ? ' · ' + RM(e.prize_amount) : ''}</button>` : `<button class="btn sm primary" data-action="tx-prize" data-id="${x.id}" data-key="1" data-amt="${pz.amount ?? ''}">Hadiah diserah</button>`}</div>`; }).join('')}</div>`).join('') || '<div class="card empty">Belum ada keputusan. Pemenang muncul di sini sebaik perlawanan separuh akhir & akhir disahkan.</div>'}</div>
    <div class="card card-pad"><h3 style="font-size:14.5px;margin-bottom:8px">⚖️ Bantahan</h3><div id="txprot"><p class="muted" style="font-size:13px">Memuatkan…</p></div></div>`;
}
const PST = { baru: ['Baru', '#dc2626'], disiasat: ['Disiasat', '#d97706'], diterima: ['Diterima', '#16a34a'], ditolak: ['Ditolak', '#64748b'] };
let PROT = [];
async function loadProtests(tid) {
  const el = document.getElementById('txprot'); if (!el) return;
  try { PROT = (await rpc('tn_protests', { p_t: tid })) || []; } catch (e) { el.innerHTML = `<p class="muted" style="font-size:13px">${esc(e.message)}</p>`; return; }
  el.innerHTML = PROT.length ? PROT.map(p => { const [l, c] = PST[p.status] || PST.baru; return `<div style="border:1px solid var(--line);border-radius:12px;padding:10px 12px;margin-bottom:8px"><div style="display:flex;gap:8px;align-items:center"><span class="badge" style="background:${c};color:#fff">${l}</span><b style="flex:1;font-size:13px">${esc(p.against || 'Bantahan')}</b><span class="muted" style="font-size:11.5px">${fmtShort(String(p.at).slice(0, 10))}</span></div>
    <div style="font-size:13px;margin-top:6px">${esc(p.reason)}</div><div class="muted" style="font-size:11.5px;margin-top:4px">Oleh ${esc(p.by || '')} · ${esc(p.phone || '')} · ${esc(p.ref || '')} ${esc(p.cat || '')}</div>${p.decision ? `<div style="font-size:12.5px;margin-top:6px"><b>Keputusan:</b> ${esc(p.decision)}</div>` : ''}
    <div style="margin-top:8px"><button class="btn sm" data-action="tx-protest" data-id="${p.id}">Putuskan</button></div></div>`; }).join('') : '<p class="muted" style="font-size:13px">Tiada bantahan. Pemain menghantar bantahan dari Akaun Pemain; anda akan terima notifikasi.</p>';
}

/* Cadangan seed: pemain negeri, BAM ID, keputusan terkini (teks borang) & kedudukan dalam kejohanan lalu */
function seedScore(e) {
  let s = 0; const why = [];
  if (e.state_player) { s += 40; why.push('pemain negeri'); }
  if (e.bam_id) { s += 10; why.push('BAM ID'); }
  const a = String(e.achievements || '').toLowerCase();
  const kw = [[/johan|juara|champion|winner|冠军/g, 30, 'juara'], [/naib|runner|finalist|亚军/g, 20, 'naib juara'], [/separuh|semi|3rd|third|季军|四强/g, 10, 'separuh akhir'], [/suku|quarter/g, 5, 'suku akhir']];
  kw.forEach(([re, pts, l]) => { const n = (a.match(re) || []).length; if (n) { s += pts * Math.min(n, 3); why.push(`${n}× ${l} (borang)`); } });
  const nm = String(e.player_name || '').trim().toLowerCase();
  if (nm) T('tournament_entries').filter(x => x.id !== e.id && String(x.player_name || '').trim().toLowerCase() === nm).forEach(x => { const p = placesOf(x.category_id).list.find(y => y.id === x.id); if (p) { s += { 1: 30, 2: 20, 3: 10 }[p.place]; why.push(`${PL[p.place]} ${byId('tournament_categories', x.category_id)?.name || ''} (rekod Maxxima)`); } });
  return { s, why };
}

/* Imbas resit: OCR (gambar) / teks (PDF) → amaun, tarikh, akaun penerima, no. rujukan */
async function readProof(url, isPdf) {
  if (isPdf) { const pdfjs = await import('https://cdn.jsdelivr.net/npm/pdfjs-dist@4.4.168/build/pdf.min.mjs'); pdfjs.GlobalWorkerOptions.workerSrc = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.4.168/build/pdf.worker.min.mjs';
    const doc = await pdfjs.getDocument(url).promise; let txt = ''; for (let i = 1; i <= Math.min(doc.numPages, 3); i++) { const p = await doc.getPage(i); txt += (await p.getTextContent()).items.map(x => x.str).join(' ') + '\n'; } return txt; }
  const Tess = (await import('https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.esm.min.js')).default;
  const w = await Tess.createWorker('eng'); const r = await w.recognize(url); await w.terminate(); return r.data.text || '';
}
const MON = { jan: 1, feb: 2, mar: 3, mac: 3, apr: 4, may: 5, mei: 5, jun: 6, jul: 7, aug: 8, ogo: 8, sep: 9, oct: 10, okt: 10, nov: 11, dec: 12, dis: 12 };
function analyse(txt, e) {
  const T0 = String(txt || ''), low = T0.toLowerCase(), digits = T0.replace(/\D/g, '');
  const grp = e.group_id ? T('tournament_entries').filter(x => x.group_id === e.group_id) : [e];
  const want = grp.reduce((n, x) => n + Number(x.amount || 0), 0);
  const amts = [...T0.matchAll(/(?:RM|MYR)\s*:?\s*([0-9]{1,3}(?:,[0-9]{3})*(?:\.[0-9]{2})?|[0-9]+(?:\.[0-9]{2})?)/gi)].map(m => Number(m[1].replace(/,/g, ''))).filter(n => n > 0);
  const dates = [];
  for (const m of T0.matchAll(/\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})\b/g)) dates.push(new Date(Number(m[3].length === 2 ? '20' + m[3] : m[3]), Number(m[2]) - 1, Number(m[1])));
  for (const m of T0.matchAll(/\b(\d{1,2})\s+([A-Za-z]{3})[a-z]*\.?\s+(\d{4})\b/g)) { const mo = MON[m[2].toLowerCase()]; if (mo) dates.push(new Date(Number(m[3]), mo - 1, Number(m[1]))); }
  for (const m of T0.matchAll(/\b(\d{4})-(\d{2})-(\d{2})\b/g)) dates.push(new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  const times = [...T0.matchAll(/\b(\d{1,2}):(\d{2})(?::\d{2})?\s*(am|pm|AM|PM)?/g)].map(m => m[0]);
  const reg = new Date((e.created_at || '').slice(0, 10) + 'T00:00:00'), now = new Date(Date.now() + 864e5);
  const okDate = dates.find(d => !isNaN(d) && d >= new Date(reg - 864e5) && d <= now);
  const acct = digits.includes('164061778217') || digits.includes('1131615648') || /mardhiah|deodoryn/.test(low);
  const refs = [e.ref_code, e.group_id ? null : null].filter(Boolean), ref = refs.some(r => low.replace(/\s/g, '').includes(String(r).toLowerCase().replace(/[\s-]/g, '')) || low.includes(String(r).toLowerCase()));
  return { at: new Date().toISOString(), want, amounts: amts.slice(0, 6), amount_ok: amts.some(a => Math.abs(a - want) < 0.01), date: okDate ? okDate.toISOString().slice(0, 10) : (dates[0] && !isNaN(dates[0]) ? dates[0].toISOString().slice(0, 10) : null), date_ok: !!okDate,
    time: times[0] || null, acct_ok: acct, ref_ok: ref, sig: `${amts[0] ?? ''}|${okDate ? okDate.toISOString().slice(0, 10) : ''}|${times[0] || ''}`, empty: T0.trim().length < 15 };
}
export function proofBadge(e) {
  const c = e.proof_check; if (!c) return '';
  const dup = c.sig && c.sig !== '||' && T('tournament_entries').some(x => x.id !== e.id && x.proof_check?.sig === c.sig && (!e.group_id || x.group_id !== e.group_id) && x.proof_path !== e.proof_path);
  const bad = [!c.amount_ok && `amaun ${c.amounts?.length ? c.amounts.map(a => RM(a)).join('/') : 'tidak dibaca'} (jangka ${RM(c.want)})`, !c.date_ok && `tarikh ${c.date || 'tidak dibaca'}`, !c.acct_ok && 'akaun penerima tidak dijumpai', dup && 'RESIT SAMA dengan pendaftaran lain'].filter(Boolean);
  return c.empty ? '<span class="badge b-warn" title="Gambar kabur / tiada teks">⚠️ Resit tidak dapat dibaca</span>' : bad.length ? `<span class="badge b-warn" title="${esc(bad.join(' · '))}">⚠️ Semak: ${esc(bad.join(' · '))}</span>` : `<span class="badge b-ok" title="${esc(c.date || '')} ${esc(c.time || '')}">✅ Resit sepadan ${RM(c.want)}${c.date ? ' · ' + esc(c.date) : ''}</span>`;
}

/* ---- Cetak PDF ---- */
const docCss = 'body{font-family:Arial,sans-serif;color:#111;margin:0;padding:18px}h1{font-size:18px;margin:0 0 4px}h2{font-size:14px;margin:16px 0 6px}table{width:100%;border-collapse:collapse;font-size:11.5px}th,td{border:1px solid #bbb;padding:5px 6px;text-align:left;vertical-align:top}th{background:#eef1f7}.pg{page-break-after:always}.box{display:inline-block;width:14px;height:14px;border:1.5px solid #333}.grid30 td{width:3.2%;text-align:center;height:22px;padding:0;font-size:9px;color:#999}@media print{.np{display:none}}';
const shell = (title, body) => `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>${docCss}</style></head><body><button class="np" onclick="print()" style="padding:8px 14px;margin-bottom:10px">Cetak / PDF</button>${body}</body></html>`;
function printDoc(t, kind) {
  const cats = catsOf(t.id).sort((a, b) => a.name.localeCompare(b.name)), head = `<h1>${esc(t.name)}</h1><div style="font-size:12px;color:#555">${esc(t.start_date || '')}</div>`;
  if (kind === 'winners') return shell('Pemenang', head + cats.map(c => { const p = placesOf(c.id).list.sort((a, b) => a.place - b.place); if (!p.length) return ''; return `<h2>${esc(c.name)}</h2><table><tr><th>Kedudukan</th><th>Pemain</th><th>Kelab</th><th>Hadiah</th><th>Diserah</th><th>Tandatangan</th></tr>${p.map(x => { const e = byId('tournament_entries', x.id); return `<tr><td>${PL[x.place]}</td><td>${esc(entryLabel(e))}</td><td>${esc(e?.club || '')}</td><td>${esc(prizeFor(t, c, x.place).text)}</td><td>${e?.prize_paid_at ? '✓' : '<span class="box"></span>'}</td><td style="width:22%"></td></tr>`; }).join('')}</table>`; }).join(''));
  if (kind === 'counter') { const es = cats.flatMap(c => entriesOf(c.id).filter(e => e.status !== 'withdrawn').map(e => ({ e, c }))).sort((a, b) => entryLabel(a.e).localeCompare(entryLabel(b.e)));
    return shell('Senarai kaunter', head + `<h2>Senarai pemain (${es.length}) — kaunter pendaftaran & jersi</h2><table><tr><th>#</th><th>Pemain</th><th>No. rujukan</th><th>Kategori</th><th>Bayaran</th><th>Saiz jersi</th><th>Layak</th><th>Ambil</th></tr>${es.map(({ e, c }, i) => `<tr><td>${i + 1}</td><td>${esc(entryLabel(e))}</td><td>${esc(e.ref_code || '')}</td><td>${esc(c.name)}</td><td>${esc(e.pay_status)}</td><td>${esc(e.shirt_size || '')}${e.partner_shirt_size ? ' / ' + esc(e.partner_shirt_size) : ''}</td><td>${e.jersey_eligible ? 'Ya' : '—'}</td><td>${e.shirt_given_at ? '✓' : e.jersey_eligible ? '<span class="box"></span>' : ''}</td></tr>`).join('')}</table>`); }
  if (kind === 'sheets') { const P = Number(t.points_to || 21); const ms = cats.flatMap(c => T('tournament_matches').filter(m => m.category_id === c.id && m.status === 'pending' && m.entry_a && m.entry_b).map(m => ({ m, c }))).sort((a, b) => (a.m.seq ?? 9999) - (b.m.seq ?? 9999)).slice(0, 60);
    const grid = `<table class="grid30"><tr>${Array.from({ length: P }, (_, i) => `<td>${i + 1}</td>`).join('')}</tr><tr>${Array.from({ length: P }, () => '<td></td>').join('')}</tr><tr>${Array.from({ length: P }, () => '<td></td>').join('')}</tr></table>`;
    return shell('Borang skor', (ms.length ? ms : [{ m: {}, c: { name: '' } }]).map(({ m, c }, i) => `<div class="${i % 3 === 2 ? 'pg' : ''}" style="border:1.5px solid #333;border-radius:8px;padding:10px;margin-bottom:12px"><div style="display:flex;justify-content:space-between;font-size:12px"><b>${esc(t.name)}</b><span>#${m.seq ?? ''} · Court ____ · Masa mula ____</span></div><div style="font-size:12px;margin:4px 0">${esc(c.name)} · ${esc(m.round_label || '')}</div>
      <table style="margin:6px 0"><tr><th style="width:50%">A: ${esc(entryLabel(byId('tournament_entries', m.entry_a)) || '')}</th><th>B: ${esc(entryLabel(byId('tournament_entries', m.entry_b)) || '')}</th></tr></table>${grid}<div style="font-size:11px;margin-top:6px">Baris 1 = mata A, baris 2 = mata B (tanda / setiap mata). ${P} mata menang, tiada setting. Pemenang: ______________ Skor: ____–____ Tandatangan umpire: ______________</div></div>`).join('')); }
  if (kind === 'draws') return shell('Carta cabutan', head + cats.map(c => { const ms = koOf(c.id); if (!ms.length) return ''; const R = Math.max(...ms.map(m => m.round_no));
    return `<div class="pg"><h2>${esc(c.name)}</h2><div style="display:flex;gap:10px;align-items:stretch">${Array.from({ length: R }, (_, r) => `<div style="flex:1;display:flex;flex-direction:column;justify-content:space-around;gap:6px"><b style="font-size:11px">${esc(ms.find(m => m.round_no === r + 1)?.round_label || '')}</b>${ms.filter(m => m.round_no === r + 1).sort((a, b) => a.match_no - b.match_no).map(m => `<div style="border:1px solid #999;border-radius:6px;padding:4px 6px;font-size:10.5px"><div>${m.winner === m.entry_a && m.winner ? '<b>' : ''}${esc(entryLabel(byId('tournament_entries', m.entry_a)) || (m.status === 'walkover' && !m.entry_a ? 'BYE' : '—'))}${m.winner === m.entry_a && m.winner ? '</b>' : ''}</div><div>${m.winner === m.entry_b && m.winner ? '<b>' : ''}${esc(entryLabel(byId('tournament_entries', m.entry_b)) || (m.status === 'walkover' && !m.entry_b ? 'BYE' : '—'))}${m.winner === m.entry_b && m.winner ? '</b>' : ''}</div>${m.score_text ? `<div style="color:#555">${esc(m.score_text)}</div>` : ''}</div>`).join('')}</div>`).join('')}</div></div>`; }).join(''));
  return '';
}

Object.assign(ACTIONS, {
  'tx-print': (id, el) => { const t = byId('tournaments', id); openDoc(printDoc(t, el.dataset.key), `${el.dataset.key}-${t.slug || 'kejohanan'}.html`); },
  'tx-prize': (id, el) => { const on = el.dataset.key === '1', e = byId('tournament_entries', id);
    if (!on) return confirmModal({ title: 'Batal rekod hadiah?', message: esc(entryLabel(e)), ok: 'Batal rekod', danger: true, onOk: async () => { await rpc('tn_prize_give', { p_entry: id, p_on: false, p_amount: null }); e.prize_paid_at = null; app.render(); } });
    openModal({ title: 'Hadiah diserah', submit: 'Simpan', body: `<p style="margin-bottom:10px"><b>${esc(entryLabel(e))}</b></p><div class="form-grid">${F('Hadiah tunai diserah (RM)', 'amt', { type: 'number', min: 0, step: '0.01', value: el.dataset.amt || '', full: true })}</div><p class="muted" style="font-size:12px;margin-top:8px">Pastikan pemenang tunjuk IC / no. rujukan dan tandatangan senarai pemenang.</p>`,
      onSubmit: async d => { const at = await rpc('tn_prize_give', { p_entry: id, p_on: true, p_amount: d.amt === '' ? null : Number(d.amt) }); e.prize_paid_at = at; e.prize_amount = d.amt === '' ? null : Number(d.amt); toast('Hadiah ditanda diserah ✓'); app.render(); } }); },
  'tx-protest': id => { const p = PROT.find(x => x.id === id); if (!p) return;
    openModal({ title: 'Putuskan bantahan', submit: 'Simpan keputusan', body: `<p style="font-size:13px;margin-bottom:10px">${esc(p.reason)}</p><div class="form-grid">${F('Status', 'st', { value: p.status, opts: [['baru', 'Baru'], ['disiasat', 'Sedang disiasat'], ['diterima', 'Diterima'], ['ditolak', 'Ditolak']], full: true })}${F('Keputusan / tindakan (dimaklumkan kepada pemain)', 'dec', { type: 'textarea', value: p.decision || '', full: true })}</div>`,
      onSubmit: async d => { await rpc('tn_protest_decide', { p_id: id, p_status: d.st, p_decision: d.dec }); toast('Keputusan bantahan disimpan'); loadProtests(UI_TID()); } }); },
  'tx-merge': tid => { const cats = catsOf(tid).map(c => ({ c, n: entriesOf(c.id).filter(e => e.status !== 'withdrawn').length, drawn: koOf(c.id).length > 0 })).sort((a, b) => a.n - b.n);
    const min = byId('tournaments', tid)?.prize_rules?.medal || 5, small = cats.filter(x => x.n < min && !x.drawn);
    openModal({ title: 'Gabung kategori kecil', submit: 'Gabung', body: `<p class="muted" style="font-size:12.5px;margin-bottom:10px">Kategori kurang ${min} peserta: ${small.length ? small.map(x => `<b>${esc(x.c.name)}</b> (${x.n})`).join(', ') : 'tiada'}. Semua peserta dipindah ke kategori sasaran; kategori asal dipadam. Maklumkan pemain terlibat.</p>
      <div class="form-grid">${F('Gabung kategori ini', 'from', { opts: cats.filter(x => !x.drawn).map(x => [x.c.id, `${x.c.name} (${x.n})`]), value: small[0]?.c.id, full: true })}${F('ke dalam kategori', 'into', { opts: cats.filter(x => !x.drawn).map(x => [x.c.id, `${x.c.name} (${x.n})`]), full: true })}</div>`,
      onSubmit: async d => { if (d.from === d.into) throw new Error('Pilih dua kategori berbeza.'); const n = await rpc('tn_merge_cat', { p_from: d.from, p_into: d.into }); toast(`${n} peserta dipindah — muat semula untuk lihat`); setTimeout(() => location.reload(), 900); } }); },
  'tx-seed': cid => { const cat = byId('tournament_categories', cid), es = entriesOf(cid).filter(e => e.status !== 'withdrawn'), n = es.length, k = n >= 32 ? 8 : n >= 16 ? 4 : n >= 6 ? 2 : 0;
    const sc = es.map(e => ({ e, ...seedScore(e) })).filter(x => x.s > 0).sort((a, b) => b.s - a.s);
    openModal({ title: `Cadangan seed — ${esc(cat.name)}`, submit: k ? `Tetapkan ${Math.min(k, sc.length)} seed teratas` : 'Tutup', wide: true,
      body: `<p class="muted" style="font-size:12.5px;margin-bottom:10px">${n} peserta → ${k} seed disyorkan. Markah: pemain negeri 40, BAM ID 10, setiap juara/naib/separuh dalam borang 30/20/10, keputusan kejohanan Maxxima lalu 30/20/10. Semak sebelum tetapkan.</p>
      <div class="table-wrap"><table><thead><tr><th>#</th><th>Pemain</th><th>Markah</th><th>Sebab</th></tr></thead><tbody>${sc.slice(0, 12).map((x, i) => `<tr style="${i < k ? 'background:#f0fdf4' : ''}"><td>${i + 1}</td><td>${esc(entryLabel(x.e))}</td><td><b>${x.s}</b></td><td style="font-size:12px">${esc(x.why.join(', '))}${x.e.achievements ? `<div class="muted">${esc(x.e.achievements)}</div>` : ''}</td></tr>`).join('') || '<tr><td colspan="4" class="empty">Tiada maklumat tahap — seed boleh ditetapkan manual.</td></tr>'}</tbody></table></div>`,
      onSubmit: async () => { if (!k) return; for (const e of es) if (e.seed != null) await update('tournament_entries', e.id, { seed: null }); for (const [i, x] of sc.slice(0, k).entries()) await update('tournament_entries', x.e.id, { seed: i + 1 }); toast('Seed ditetapkan'); app.render(); } }); },
  'tx-scan': async (id, el) => { const e = byId('tournament_entries', id); if (S.mode !== 'supabase' || !e?.proof_path) return toast('Tiada fail resit', true);
    el.disabled = true; el.textContent = '⏳ Membaca resit…';
    try { const { data, error } = await S.client.storage.from('payment-proofs').createSignedUrl(e.proof_path, 300); if (error) throw error;
      const txt = await readProof(data.signedUrl, /\.pdf($|\?)/i.test(e.proof_path)); const c = analyse(txt, e);
      await rpc('tn_proof_check_save', { p_entry: id, p_check: c }); e.proof_check = c; toast(c.amount_ok && c.date_ok && c.acct_ok ? '✅ Resit sepadan' : '⚠️ Resit perlu disemak'); app.render(); }
    catch (err) { toast(err.message || String(err), true); el.disabled = false; el.textContent = '🔍 Imbas resit'; } },
});
const UI_TID = () => location.hash.split('/')[1];
