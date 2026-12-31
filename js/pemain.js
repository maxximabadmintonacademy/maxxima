// Akaun Pemain: pemain.html
// Nama pengguna = no. telefon yang didaftar; kata laluan dicipta sendiri. Semua pendaftaran dengan no. telefon itu muncul di sini:
// status, bayaran, kelayakan & pengambilan jersi, resit, sijil digital, kejohanan akan datang.
import { CONFIG } from './config.js';
import { t, setLang, getLang, LANGS, docShell } from './i18n.js';
import { certDoc } from './cert.js';
import { openDoc } from './docview.js';
import { loadSponsors, sponsorStrip, trialCard } from './tn-promo.js';
let SPONS = [];

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const toast = (m, bad) => { const e = $('#toast'); e.textContent = m; e.className = 'toast show' + (bad ? ' bad' : ''); clearTimeout(e._t); e._t = setTimeout(() => (e.className = 'toast'), 4500); };
const RM = n => 'RM' + Number(n || 0).toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const MON = () => getLang() === 'zh' ? [...Array(12)].map((_, i) => (i + 1) + '月') : getLang() === 'en' ? ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] : ['Jan', 'Feb', 'Mac', 'Apr', 'Mei', 'Jun', 'Jul', 'Ogo', 'Sep', 'Okt', 'Nov', 'Dis'];
const fd = d => { if (!d) return ''; const x = new Date(String(d).length > 10 ? d : d + 'T00:00:00'); return `${x.getDate()} ${MON()[x.getMonth()]} ${x.getFullYear()}`; };
const pubUrl = p => !p ? '' : /^https?:/.test(p) ? p : `${CONFIG.SUPABASE_URL}/storage/v1/object/public/public-media/${p}`;
const tn = T => T?.i18n?.[getLang()]?.name || T?.name || '';
let client, ME = null, MODE = 'login';
const tok = () => { try { return localStorage.getItem('mx_pl_tok') || ''; } catch { return ''; } };
const setTok = v => { try { v ? localStorage.setItem('mx_pl_tok', v) : localStorage.removeItem('mx_pl_tok'); } catch { /* abaikan */ } };
const rpc = async (fn, args) => { const { data, error } = await client.rpc(fn, args); if (error) throw error; return data; };

const head = () => `<div class="hd"><div class="in"><img src="assets/logo.png" alt="" style="width:34px;height:34px;border-radius:8px;background:#fff"><h1>${t('Akaun Pemain')}<small>${ME ? esc(ME.player.name || '') + ' · ' + esc(ME.player.phone) : t('Kejohanan badminton')}</small></h1>
  <div class="lsw">${LANGS.map(([c, l]) => `<button class="${c === getLang() ? 'on' : ''}" data-lang="${c}">${l}</button>`).join('')}</div></div></div>`;

function authView() {
  const tabs = `<div class="tabs">${[['login', t('Log masuk')], ['signup', t('Cipta akaun')], ['reset', t('Lupa kata laluan')]].map(([k, l]) => `<button class="${MODE === k ? 'on' : ''}" data-mode="${k}">${l}</button>`).join('')}</div>`;
  const body = MODE === 'login' ? `<form id="fl"><label class="f">${t('No. telefon (nama pengguna)')}<input name="phone" inputmode="tel" autocomplete="username" placeholder="012-3456789" required></label>
      <label class="f">${t('Kata laluan')}<input name="pass" type="password" autocomplete="current-password" required></label><button class="b w">${t('Log masuk')}</button></form>
      <p class="muted" style="font-size:12.5px;margin:12px 0 0">${t('Nama pengguna ialah no. telefon (WhatsApp) yang digunakan semasa mendaftar kejohanan.')}</p>`
    : MODE === 'signup' ? `<form id="fs"><p class="muted" style="font-size:13px;margin:0 0 12px">${t('Sudah mendaftar kejohanan? Cipta akaun dengan no. rujukan pendaftaran dan no. telefon yang sama.')}</p>
      <label class="f">${t('No. rujukan pendaftaran')}<input name="ref" style="text-transform:uppercase" placeholder="FLYT-7K2Q9M" required></label>
      <label class="f">${t('No. telefon (nama pengguna)')}<input name="phone" inputmode="tel" autocomplete="username" required></label>
      <label class="f">${t('Kata laluan (min. 6 aksara)')}<input name="p1" type="password" minlength="6" autocomplete="new-password" required></label>
      <label class="f">${t('Ulang kata laluan')}<input name="p2" type="password" minlength="6" autocomplete="new-password" required></label>
      <label class="f" style="flex-direction:row;gap:8px;align-items:center;font-weight:500"><input type="checkbox" name="optin" checked style="width:auto;height:auto"> ${t('Saya mahu terima info kejohanan seterusnya')}</label>
      <button class="b w">${t('Cipta akaun')}</button></form>`
    : `<form id="fr"><p class="muted" style="font-size:13px;margin:0 0 12px">${t('Tetapkan kata laluan baharu dengan no. rujukan mana-mana pendaftaran anda dan no. telefon yang sama.')}</p>
      <label class="f">${t('No. rujukan pendaftaran')}<input name="ref" style="text-transform:uppercase" required></label>
      <label class="f">${t('No. telefon (nama pengguna)')}<input name="phone" inputmode="tel" required></label>
      <label class="f">${t('Kata laluan baharu (min. 6 aksara)')}<input name="p1" type="password" minlength="6" autocomplete="new-password" required></label>
      <label class="f">${t('Ulang kata laluan')}<input name="p2" type="password" minlength="6" autocomplete="new-password" required></label>
      <button class="b w">${t('Tetapkan kata laluan')}</button></form>`;
  return `${head()}<div class="wrap"><div class="box">${tabs}${body}</div></div>`;
}

const PAY = { unpaid: ['Belum bayar', 'bad'], pending: ['Resit diterima — menunggu pengesahan', 'warn'], paid: ['Dibayar ✓', 'ok'], waived: ['Percuma', 'ok'], refunded: ['Dipulangkan', 'warn'] };
const PLACE = { 1: '🥇 Juara', 2: '🥈 Naib juara', 3: '🥉 Separuh akhir' };
function jersey(e) {
  if (!e.t.shirt_free && !e.shirt) return '';
  const sz = [e.shirt, e.partner_shirt].filter(Boolean).join(' / ');
  if (e.jersey) return e.shirt_given_at ? `<div class="ch ok"><small>${t('Jersi')}</small><b>✓ ${t('Sudah diambil')}</b><div class="muted">${esc(sz)} · ${fd(e.shirt_given_at)}</div></div>`
    : `<div class="ch ok"><small>${t('Jersi')}</small><b>${t('Layak — percuma')} ✓</b><div class="muted">${t('Saiz')} ${esc(sz)} · ${t('ambil di kaunter urus setia pada hari kejohanan')}</div></div>`;
  if (e.t.shirt_free && ['unpaid', 'pending'].includes(e.pay_status) && e.t.early_deadline && new Date(e.t.early_deadline + 'T23:59:59+08:00') > new Date())
    return `<div class="ch warn"><small>${t('Jersi')}</small><b>${t('Belum layak')}</b><div class="muted">${t('Bayar penuh sebelum {d} untuk jersi percuma.', { d: fd(e.t.early_deadline) })}</div></div>`;
  return e.t.shirt_free ? `<div class="ch"><small>${t('Jersi')}</small><b>${t('Tidak layak')}</b><div class="muted">${t('Jersi percuma untuk 200 pemain early bird yang bayar penuh.')}</div></div>` : '';
}
function entryCard(e, i) {
  const [pl, pk] = PAY[e.pay_status] || PAY.unpaid, live = ['ongoing', 'closed'].includes(e.t.status), wd = e.status === 'withdrawn';
  return `<div class="ev"><div class="eh"><b>${esc(tn(e.t))}</b>${e.place ? `<span class="medal">${t(PLACE[e.place])}</span>` : ''}<small>${fd(e.t.start_date)}${e.t.venue ? ' · ' + esc(e.t.venue) : ''}</small></div><div class="eb">
    <div style="display:flex;gap:10px;align-items:flex-start;flex-wrap:wrap"><div style="flex:1;min-width:200px"><b style="font-size:16px">${esc(e.player)}${e.partner ? ' / ' + esc(e.partner) : ''}</b><div class="muted" style="font-size:12.5px">${esc(e.category)} · ${esc(e.ref)}${e.club ? ' · ' + esc(e.club) : ''}</div></div></div>
    <div class="chs"><div class="ch ${wd ? 'bad' : e.status === 'confirmed' ? 'ok' : ''}"><small>${t('Status')}</small><b>${wd ? t('Tarik diri') : e.status === 'confirmed' ? t('Disahkan ✓') : t('Berdaftar')}</b></div>
      <div class="ch ${pk}"><small>${t('Bayaran')}</small><b>${t(pl)}</b><div class="muted">${RM(e.amount)}${e.paid_at ? ' · ' + fd(e.paid_at) : ''}</div></div>${jersey(e)}</div>
    <div class="acts">${['paid', 'waived'].includes(e.pay_status) ? `<button class="b sm" data-rcpt="${i}">🧾 ${t('Resit')}</button>` : `<a class="b sm lime" href="tournament.html?t=${encodeURIComponent(e.t.slug)}#semak">${t('Bayar & muat naik resit')}</a>`}
      ${e.t.cert_ready && !wd ? `<button class="b sm" data-cert="${i}">🎖️ ${t('Sijil digital')}</button>` : ''}
      ${live || e.t.status === 'open' ? `<a class="b sm out" href="live.html?t=${encodeURIComponent(e.t.slug)}#saya">${live ? '🔴 ' + t('Perlawanan saya') : t('Jadual & panggilan')}</a>` : ''}
      ${e.t.group_link && !wd ? `<a class="b sm out" href="${esc(e.t.group_link)}" target="_blank" rel="noopener">WhatsApp</a>` : ''}
      <a class="b sm out" href="tournament.html?t=${encodeURIComponent(e.t.slug)}">${t('Halaman kejohanan')}</a>${['open', 'closed', 'ongoing'].includes(e.t.status) && !wd ? `<button class="b sm out" data-prot="${i}">⚖️ ${t('Bantahan')}</button>` : ''}</div>
    <form class="pf" data-pform="${i}" hidden style="margin-top:12px;border-top:1px solid #e3e8f3;padding-top:12px"><label class="f">${t('Bantahan terhadap (pemain / perlawanan / keputusan)')}<input name="against" maxlength="200" required></label>
      <label class="f">${t('Sebab & bukti (cth. tahun lahir, BAM ID, skor)')}<textarea name="reason" rows="4" maxlength="1500" required style="border:1px solid #cbd5e1;border-radius:12px;padding:10px;font:inherit"></textarea></label>
      <p class="muted" style="font-size:12px;margin:0 0 8px">${t('Bantahan diputuskan oleh Pengarah Kejohanan. Keputusan adalah muktamad.')}</p><button class="b w">${t('Hantar bantahan')}</button></form></div></div>`;
}
function homeView() {
  const es = ME.entries || [], up = (ME.upcoming || []).filter(u => !es.some(e => e.t.slug === u.slug));
  return `${head()}<div class="wrap">
    <h2 style="font-size:16px;margin:4px 0 10px">${t('Pendaftaran saya')} (${es.length})</h2>
    ${es.length ? es.map(entryCard).join('') : `<div class="box muted">${t('Belum ada pendaftaran dengan no. telefon ini.')}</div>`}
    ${up.length ? `<h2 style="font-size:16px;margin:18px 0 10px">${t('Kejohanan akan datang')}</h2>${up.map(u => `<div class="box"><a class="up" href="tournament.html?t=${encodeURIComponent(u.slug)}">${u.poster ? `<img src="${esc(pubUrl(u.poster))}" alt="">` : ''}<div style="flex:1"><b>${esc(tn(u))}</b><div class="muted" style="font-size:12.5px">${fd(u.start_date)}${u.venue ? ' · ' + esc(u.venue) : ''}</div><div style="font-size:12.5px;font-weight:800;color:#16357a;margin-top:4px">${u.status === 'open' ? t('Pendaftaran dibuka — daftar sekarang') + ' →' : t('Akan dibuka tidak lama lagi')}</div></div></a></div>`).join('')}` : ''}
    ${trialCard(t, 'akaun')}
    <div class="box" style="display:flex;gap:8px;flex-wrap:wrap"><a class="b sm out" href="ranking.html">🏅 ${t('Ranking siri')}</a>${es[0] ? `<a class="b sm out" href="galeri.html?t=${encodeURIComponent(es[0].t.slug)}">📸 ${t('Galeri gambar')}</a>` : ''}</div>
    <div class="box"><label style="display:flex;gap:10px;align-items:center;font-size:13.5px;cursor:pointer"><input type="checkbox" data-optin ${ME.player.marketing_ok ? 'checked' : ''} style="width:20px;height:20px"> ${t('Saya mahu terima info kejohanan seterusnya')}</label></div>
    <button class="b out w" data-logout>${t('Log keluar')}</button>${sponsorStrip(SPONS, t)}</div>`;
}

function receipt(e) {
  const css = 'body{font-family:Arial,sans-serif;color:#111;margin:0;padding:24px}.r{max-width:640px;margin:0 auto;border:1px solid #ddd;border-radius:12px;padding:28px}h1{font-size:22px;margin:0}table{width:100%;border-collapse:collapse;margin-top:16px}td{padding:8px 0;border-bottom:1px solid #eee;font-size:14px}td:last-child{text-align:right;font-weight:700}.tot td{font-size:17px;border:0;padding-top:14px}.btns{max-width:640px;margin:0 auto 12px;display:flex;gap:8px}.btns button{padding:10px 14px;border:0;border-radius:8px;background:#16357a;color:#fff;font-weight:700}.paid{display:inline-block;margin-top:10px;background:#16a34a;color:#fff;border-radius:6px;padding:4px 10px;font-weight:700;font-size:12px}@media print{.btns{display:none}body{padding:0}.r{border:0}}';
  const L = { ms: ['RESIT RASMI', 'No. resit', 'Tarikh bayaran', 'Diterima daripada', 'Kejohanan', 'Kategori', 'Pemain', 'Yuran penyertaan', 'JUMLAH DIBAYAR', 'DIBAYAR', 'Resit ini dijana secara digital dan sah tanpa tandatangan.'],
    en: ['OFFICIAL RECEIPT', 'Receipt no.', 'Payment date', 'Received from', 'Tournament', 'Category', 'Player', 'Entry fee', 'TOTAL PAID', 'PAID', 'This receipt is digitally generated and valid without a signature.'],
    zh: ['正式收据', '收据编号', '付款日期', '付款人', '赛事', '组别', '球员', '报名费', '已付总额', '已付款', '此收据为电子生成，无需签名即有效。'] };
  const html = docShell({ title: 'Resit ' + e.ref, css, def: getLang(), printLabel: { ms: 'Cetak / PDF', en: 'Print / PDF', zh: '打印 / PDF' }, render: l => { const x = L[l];
    return `<div class="r"><div style="display:flex;justify-content:space-between;gap:12px;align-items:flex-start"><div><h1>${esc(e.t.brand_name || 'Maxxima Badminton Academy')}</h1><div style="color:#666;font-size:13px">${esc(e.t.contact_phone || '')}</div></div><div style="text-align:right"><b style="font-size:16px">${x[0]}</b><br><span class="paid">${x[9]}</span></div></div>
      <table><tr><td>${x[1]}</td><td>${esc(e.ref)}</td></tr><tr><td>${x[2]}</td><td>${esc(fd(e.paid_at || e.created_at))}</td></tr><tr><td>${x[3]}</td><td>${esc(e.guardian || e.player)}</td></tr>
      <tr><td>${x[4]}</td><td>${esc(e.t.i18n?.[l]?.name || e.t.name)}</td></tr><tr><td>${x[5]}</td><td>${esc(e.category)}</td></tr><tr><td>${x[6]}</td><td>${esc(e.player)}${e.partner ? ' / ' + esc(e.partner) : ''}</td></tr>
      <tr><td>${x[7]}</td><td>${RM(e.amount)}</td></tr><tr class="tot"><td>${x[8]}</td><td>${RM(e.amount)}</td></tr></table><p style="color:#888;font-size:12px;margin-top:18px">${x[10]}</p></div>`; } });
  openDoc(html, `resit-${e.ref}.html`);
}
async function cert(e) {
  let cfg = {}; try { cfg = (await rpc('public_cert_info')) || {}; } catch { /* abaikan */ }
  const plain = e.place && (cfg.winner_mode || 'plain') === 'plain';
  const names = [e.player, e.partner].filter(Boolean);
  openDoc(certDoc(names.map(n => ({ name: n, cat: e.category, place: plain ? 0 : (e.place || 0), ref: e.ref })), { event: tn(e.t), dates: fd(e.t.start_date), venue: e.t.venue, academy: e.t.brand_name || 'Maxxima Badminton Academy',
    logo: new URL('assets/logo.png', location.href).href, cfg, imgUrl: p => (/^https?:/.test(p) ? p : `${CONFIG.SUPABASE_URL}/storage/v1/object/public/public-media/${p.split('/').map(encodeURIComponent).join('/')}`) }), `sijil-${e.ref}.html`);
}

function render() {
  $('#app').innerHTML = ME ? homeView() : authView();
  document.querySelectorAll('[data-lang]').forEach(b => b.addEventListener('click', () => { setLang(b.dataset.lang); if (ME && tok()) rpc('public_pl_pref', { p_token: tok(), p_optin: null, p_lang: b.dataset.lang }).catch(() => {}); render(); }));
  document.querySelectorAll('[data-mode]').forEach(b => b.addEventListener('click', () => { MODE = b.dataset.mode; render(); }));
  const sub = (id, fn) => $(id)?.addEventListener('submit', async e => { e.preventDefault(); const d = Object.fromEntries(new FormData(e.target)); const btn = e.target.querySelector('button'); btn.disabled = true;
    try { await fn(d); } catch (err) { const m = err.message || String(err); toast(/ACCOUNT_EXISTS/.test(m) ? t('No. telefon ini sudah ada akaun — sila log masuk.') : t(m), true); btn.disabled = false; } });
  sub('#fl', async d => { const r = await rpc('public_pl_login', { p_phone: d.phone, p_pass: d.pass }); setTok(r.token); await load(); });
  sub('#fs', async d => { if (d.p1 !== d.p2) throw new Error(t('Kata laluan tidak sama.'));
    const r = await rpc('public_pl_signup', { p_ref: d.ref, p_phone: d.phone, p_pass: d.p1, p_name: null, p_optin: !!d.optin, p_lang: getLang() }); setTok(r.token); toast(t('Akaun dicipta ✓')); await load(); });
  sub('#fr', async d => { if (d.p1 !== d.p2) throw new Error(t('Kata laluan tidak sama.'));
    const r = await rpc('public_pl_reset', { p_ref: d.ref, p_phone: d.phone, p_pass: d.p1 }); setTok(r.token); toast(t('Kata laluan baharu disimpan ✓')); await load(); });
  document.querySelectorAll('[data-prot]').forEach(b => b.addEventListener('click', () => { const f = document.querySelector(`[data-pform="${b.dataset.prot}"]`); f.hidden = !f.hidden; }));
  document.querySelectorAll('[data-pform]').forEach(f => f.addEventListener('submit', async ev => { ev.preventDefault(); const d = Object.fromEntries(new FormData(f)), e = ME.entries[+f.dataset.pform], btn = f.querySelector('button'); btn.disabled = true;
    try { await rpc('public_tn_protest', { p_ref: e.ref, p_phone: ME.player.phone, p_against: d.against, p_reason: d.reason }); toast(t('Bantahan dihantar ✓ — urus setia akan menghubungi anda.')); f.hidden = true; f.reset(); } catch (err) { toast(t(err.message || String(err)), true); } btn.disabled = false; }));
  document.querySelectorAll('[data-rcpt]').forEach(b => b.addEventListener('click', () => receipt(ME.entries[+b.dataset.rcpt])));
  document.querySelectorAll('[data-cert]').forEach(b => b.addEventListener('click', () => cert(ME.entries[+b.dataset.cert])));
  $('[data-optin]')?.addEventListener('change', async e => { try { await rpc('public_pl_pref', { p_token: tok(), p_optin: e.target.checked, p_lang: null }); ME.player.marketing_ok = e.target.checked; toast(t('Tetapan disimpan')); } catch (err) { toast(err.message, true); } });
  $('[data-logout]')?.addEventListener('click', async () => { try { await rpc('public_pl_logout', { p_token: tok() }); } catch { /* abaikan */ } setTok(''); ME = null; MODE = 'login'; render(); });
}
async function load() {
  if (!tok()) { ME = null; render(); return; }
  try { ME = await rpc('public_pl_me', { p_token: tok() }); if (ME?.player?.lang && !localStorage.getItem('mx_lang')) setLang(ME.player.lang); }
  catch (e) { if (/SESSION_EXPIRED/.test(e.message || '')) { setTok(''); toast(t('Sesi tamat — sila log masuk semula.'), true); } else toast(e.message || String(e), true); ME = null; }
  render();
}
(async () => {
  try { const q = new URLSearchParams(location.search).get('lang'); if (q) setLang(q); } catch { /* abaikan */ }
  const { createClient } = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm');
  client = createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_ANON_KEY, { auth: { persistSession: false } });
  if (new URLSearchParams(location.search).get('m') === 'signup') MODE = 'signup';
  SPONS = await loadSponsors(client, '');
  await load();
})();
