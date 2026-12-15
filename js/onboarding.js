// v128: Onboarding WAJIB untuk ibu bapa & coach.
// Semua pengguna (baru atau lama) mesti lengkapkan sekali sebelum guna app. Kemajuan disimpan di pelayan
// (profiles.onboard_step) supaya boleh sambung — termasuk selepas app dibuka semula dari skrin utama.
// Langkah ditakrif oleh setiap portal (parent/onboard.js, coach/onboard.js); modul ini mengurus paparan,
// navigasi, simpanan kemajuan, langkah bersama (bahasa, pasang app, notifikasi) dan animasi tamat.
import { S, rpc, ensurePush } from './data.js';
import { esc, toast, app, friendlyError } from './ui.js';
import { t, langSwitch } from './i18n.js';
import { themeSwitch } from './theme.js';
import { isIOS, standalone } from './install.js';
import { LOGO_DATA } from './logo-data.js';
import { installRecoveryAvailable, notificationUnavailable, resumeIndex } from './onboarding-recovery.js';

export const OB_V = 1;          // naikkan untuk paksa semua pengguna lalu onboarding semula
export const POLICY_V = 1;      // naikkan bila polisi latihan berubah — hanya langkah polisi diulang

const inApp = () => /FBAN|FBAV|Instagram|Line\/|WhatsApp|wv\)/i.test(navigator.userAgent);
const mobile = () => /android|iphone|ipad|ipod|mobile/i.test(navigator.userAgent) || isIOS();
const device = () => ({ mobile: mobile(), embedded: inApp(), secure: window.isSecureContext,
  serviceWorker: 'serviceWorker' in navigator, push: 'PushManager' in window,
  notification: 'Notification' in window, permission: perm(), ios: isIOS(), installed: standalone() || !!window.__mxInstalled });
const maySkipInstall = () => installRecoveryAvailable(device());
const maySkipNotif = () => notificationUnavailable(device());
const platform = () => isIOS() ? 'ios' : /android/i.test(navigator.userAgent) ? 'android' : 'desktop';
const LS = k => `mx_ob_${S.profile?.id || 'x'}_${k}`;
const demo = () => S.mode !== 'supabase';
const forced = () => demo() && /[?&]onboard/.test(location.search);

/* ---------------------------------------------------------------- status */
/** Perlu onboarding penuh, polisi sahaja, atau tidak. */
export function obNeed(role, extraStale = false) {
  const p = S.profile || {};
  if (demo()) { if (!forced()) return null; try { if (localStorage.getItem(LS('done')) === String(OB_V)) return null; } catch { /* abaikan */ } return 'full'; }
  if (p.must_change_pw || Number(p.onboard_v || 0) < OB_V) return 'full';
  if (role === 'parent' && (Number(p.policy_v || 0) < POLICY_V || !p.policy_at)) return 'policy';
  if (extraStale) return 'policy';
  return null;
}

async function save(patch) {
  if (demo()) { try { if (patch.p_step) localStorage.setItem(LS('step'), patch.p_step); if (patch.p_done) localStorage.setItem(LS('done'), String(OB_V)); } catch { /* abaikan */ } return; }
  await rpc('onboard_save', { p_step: null, p_done: false, p_policy: null, p_installed: null, p_platform: null, p_notif: null, p_version: OB_V, ...patch });
}
const savedStep = () => { if (demo()) { try { return localStorage.getItem(LS('step')); } catch { return null; } } return S.profile?.onboard_step || null; };

/* ---------------------------------------------------------------- langkah bersama */
export const STEP_LANG = {
  id: 'lang', label: 'Bahasa',
  html: () => `<div class="ob-ico">🌐</div><h2>${t('Pilih bahasa anda')}</h2>
    <p class="ob-lead">${t('Semua langkah seterusnya dan app akan dipaparkan dalam bahasa ini. Anda boleh tukar bila-bila masa di Akaun.')}</p>
    <div class="ob-row"><span>${t('Bahasa')}</span>${langSwitch()}</div>
    <div class="ob-row"><span>${t('Tema')}</span>${themeSwitch()}</div>`,
};

/** Langkah slaid bergambar (gambar sebenar app). slides: [{img, title, text}] */
export const slidesStep = (id, label, slides) => ({
  id, label,
  html: st => { const i = st.slide || 0, s = slides[i];
    return `<div class="ob-shot">${s.img ? `<img src="${s.img}" alt="" loading="eager" onerror="this.parentNode.classList.add('noimg')">` : ''}<div class="ob-shot-ico">${s.ico || '📱'}</div></div>
      <h2>${t(s.title)}</h2><p class="ob-lead">${t(s.text)}</p>
      <div class="ob-sdots">${slides.map((_, k) => `<button type="button" class="${k === i ? 'on' : ''}" data-ob="slide" data-n="${k}" aria-label="${k + 1}"></button>`).join('')}</div>
      <div class="ob-snav"><button type="button" class="btn sm" data-ob="slide" data-n="${i - 1}" ${i ? '' : 'disabled'}>← ${t('Sebelum')}</button><span class="muted">${i + 1} / ${slides.length}</span><button type="button" class="btn sm ${i < slides.length - 1 ? 'primary' : ''}" data-ob="slide" data-n="${i + 1}" ${i < slides.length - 1 ? '' : 'disabled'}>${t('Seterusnya')} →</button></div>`; },
  canNext: st => (st.seen || 0) >= slides.length - 1 || t('Sila lihat semua slaid dahulu.'),
  count: slides.length,
});

export const STEP_INSTALL = {
  id: 'install', label: 'Pasang app',
  html: () => {
    const ok = standalone() || window.__mxInstalled;
    if (ok) return `<div class="ob-ico">✅</div><h2>${t('App sudah dipasang')}</h2><p class="ob-lead">${t('Bagus! Maxxima kini ada di skrin utama telefon anda. Tekan Seterusnya untuk hidupkan notifikasi.')}</p>`;
    const ios = isIOS(), steps = inApp()
      ? `<div class="hint warn" style="text-align:left">${t('Anda membuka pautan dalam WhatsApp / Facebook. App tidak boleh dipasang di sini.')}</div>
         <ol class="ob-steps"><li>${t('Tekan butang salin di bawah')}</li><li>${t(ios ? 'Buka Safari dan tampal pautan' : 'Buka Chrome dan tampal pautan')}</li><li>${t('Log masuk, kemudian ikut langkah ini semula')}</li></ol>
         <button type="button" class="btn" data-ob="copy">📋 ${t('Salin pautan app')}</button>`
      : window.__installPrompt ? `<button type="button" class="btn primary lg" data-ob="install">📲 ${t('Pasang sekarang')}</button>`
      : ios ? `<ol class="ob-steps"><li>${t('Pastikan pautan ini dibuka dalam Safari')}</li><li>${t('Tekan butang Kongsi')} <b>⬆︎</b> ${t('di bawah skrin')}</li><li>${t('Pilih "Add to Home Screen" / "Tambah ke Skrin Utama", kemudian Add')}</li><li>${t('Tutup Safari dan buka app Maxxima dari skrin utama')}</li></ol>`
      : `<ol class="ob-steps"><li>${t('Tekan menu')} <b>⋮</b> ${t('di Chrome (atas kanan)')}</li><li>${t('Pilih "Install app" / "Tambah ke skrin utama"')}</li><li>${t('Buka app Maxxima dari skrin utama')}</li></ol>`;
    return `<div class="ob-ico">📲</div><h2>${t('Tambah app ke skrin utama')}</h2>
      <p class="ob-lead">${t('Maxxima digunakan seperti app biasa dari skrin utama. Ini juga diperlukan untuk notifikasi (terutama iPhone).')}</p>${steps}
      ${ios && !inApp() ? `<div class="hint" style="text-align:left;margin-top:12px">${t('Selepas membuka app dari skrin utama, log masuk sekali lagi. Anda akan sambung terus ke langkah seterusnya.')}</div>` : ''}
      <div class="ob-actions-sm"><button type="button" class="btn sm" data-ob="recheck">↻ ${t('Saya sudah pasang — semak semula')}</button>
      ${maySkipInstall() ? `<button type="button" class="btn sm" data-ob="skip-install">${t(mobile() ? 'Teruskan dalam pelayar' : 'Saya guna komputer — teruskan')}</button>` : ''}</div>`;
  },
  canNext: st => standalone() || window.__mxInstalled || (st.skipInstall && maySkipInstall()) || t('Sila tambah app ke skrin utama dahulu.'),
  next: async () => { await save({ p_installed: standalone() || !!window.__mxInstalled, p_platform: platform() }); return true; },
};

const perm = () => ('Notification' in window ? Notification.permission : 'na');
export const STEP_NOTIF = {
  id: 'notif', label: 'Notifikasi',
  html: st => {
    const P = perm();
    if (P === 'granted' && !maySkipNotif()) return `<div class="ob-ico">🔔</div><h2>${t('Notifikasi sudah dihidupkan')}</h2><p class="ob-lead">${t('Anda akan menerima makluman slot dibuka, last call, perubahan jadual, invois dan laporan coach.')}</p>`;
    const body = P === 'denied' && !maySkipNotif()
      ? `<div class="hint warn" style="text-align:left">${t('Notifikasi telah disekat untuk app ini.')}</div><ol class="ob-steps">${isIOS()
        ? `<li>${t('Buka Settings iPhone → Notifications → Maxxima')}</li><li>${t('Hidupkan "Allow Notifications"')}</li>`
        : `<li>${t('Tekan ikon')} <b>🔒</b> / <b>⋮</b> ${t('di sebelah alamat, atau buka Tetapan telefon → Apps → Chrome / Maxxima → Notifikasi')}</li><li>${t('Benarkan notifikasi')}</li>`}<li>${t('Kembali ke app dan tekan Semak semula')}</li></ol>
        <button type="button" class="btn" data-ob="recheck">↻ ${t('Semak semula')}</button>`
      : P === 'na' || maySkipNotif()
        ? (isIOS() && !standalone() ? `<div class="hint warn" style="text-align:left">${t('Di iPhone, notifikasi hanya boleh dihidupkan selepas app dibuka dari skrin utama. Sila kembali ke langkah sebelum.')}</div>`
          : `<div class="hint warn" style="text-align:left">${t('Telefon atau pelayar ini tidak menyokong notifikasi. Anda masih boleh guna app, tetapi tidak akan menerima makluman segera — sila semak app setiap hari.')}</div>
             <button type="button" class="btn" data-ob="notif-na">${t('Saya faham — teruskan tanpa notifikasi')}</button>`)
        : `<button type="button" class="btn primary lg" data-ob="notif">🔔 ${t('Hidupkan notifikasi')}</button><p class="muted" style="font-size:12.5px;margin-top:8px">${t('Tekan "Allow" / "Benarkan" apabila diminta.')}</p>`;
    return `<div class="ob-ico">🔔</div><h2>${t('Hidupkan notifikasi')}</h2>
      <p class="ob-lead">${t('Slot latihan, last call 72 jam, perubahan jadual dan invois dimaklumkan melalui notifikasi app — bukan lagi group WhatsApp.')}</p>${body}`;
  },
  canNext: st => (perm() === 'granted' && !maySkipNotif()) || (st.notifNA && maySkipNotif()) || t('Sila hidupkan notifikasi dahulu.'),
  next: async st => {
    const skipped = st.notifNA && maySkipNotif();
    const ok = !skipped && perm() === 'granted' && (demo() || await ensurePush());
    if (!ok && !skipped) throw new Error(t('Notifikasi belum berjaya. Semak tetapan dan cuba lagi.'));
    await save({ p_notif: ok });
    return true;
  },
};

export const STEP_DONE = { id: 'done', label: 'Selesai', html: () => '', final: true };

/* ---------------------------------------------------------------- enjin */
let cur = null;
/**
 * Mulakan onboarding. steps: senarai langkah (lihat di atas). onFinish dipanggil selepas animasi.
 * mode 'policy': hanya langkah dengan policy:true + selesai.
 */
export function startOnboarding({ role, steps, mode = 'full', onFinish, needsConsent = false }) {
  if (cur) return;
  const list = (mode === 'policy' ? steps.filter(s => s.policy || s.final) : steps).filter(s => !s.skip?.());
  const at = resumeIndex(list, savedStep(), { needsPassword: S.profile?.must_change_pw, needsConsent: needsConsent || role === 'parent' && (Number(S.profile?.policy_v || 0) < POLICY_V || !S.profile?.policy_at) });
  cur = { role, list, i: mode === 'policy' ? 0 : at, st: {}, onFinish, mode };
  document.body.classList.add('ob-on');
  const background = document.getElementById('root'); if (background) background.inert = true;
  const el = document.createElement('div'); el.id = 'obRoot'; el.className = 'ob'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true');
  document.body.appendChild(el); cur.el = el;
  el.addEventListener('click', onClick);
  el.tabIndex = -1; el.focus();
  el.addEventListener('keydown', e => {
    if (e.key !== 'Tab') return;
    const controls = [...el.querySelectorAll('button:not([disabled]),a[href],input:not([disabled]):not([type=hidden]),select:not([disabled]),textarea:not([disabled]),[tabindex="0"]')].filter(n => n.getClientRects().length > 0);
    if (!controls.length) { e.preventDefault(); return; }
    if (e.shiftKey && (document.activeElement === controls[0] || document.activeElement === el)) { e.preventDefault(); controls.at(-1).focus(); }
    else if (!e.shiftKey && document.activeElement === controls.at(-1)) { e.preventDefault(); controls[0].focus(); }
  });
  el.addEventListener('change', e => { if (e.target.matches('[data-ob-input]')) cur.list[cur.i].input?.(e.target, cur.st, draw); });
  window.addEventListener('beforeinstallprompt', () => { if (cur) setTimeout(draw, 0); });
  window.addEventListener('appinstalled', () => { window.__mxInstalled = true; if (cur) draw(); });
  document.addEventListener('visibilitychange', () => { if (cur && !document.hidden) draw(); });
  draw();
}
export const obActive = () => !!cur;

function draw() {
  if (!cur) return;
  const { el, list, i } = cur, s = list[i], st = cur.st;
  if (s.final) return finish();
  const total = list.filter(x => !x.final).length;
  el.innerHTML = `<div class="ob-card"><div class="ob-top"><img src="${LOGO_DATA}" alt="Maxxima" class="ob-logo"><div class="ob-prog"><div style="width:${Math.round(i / total * 100)}%"></div></div><span class="ob-count">${i + 1}/${total}</span></div>
    <div class="ob-label">${esc(t(s.label))}</div>
    <div class="ob-body">${s.html(st)}</div>
    <div class="ob-nav">${i && !s.noBack ? `<button type="button" class="btn" data-ob="prev">← ${t('Kembali')}</button>` : `<button type="button" class="btn" data-ob="sign-out">${t('Log keluar')}</button>`}
      <button type="button" class="btn primary" data-ob="next">${list[i + 1]?.final ? t('Selesai') + ' ✓' : t('Seterusnya') + ' →'}</button></div></div>`;
  if (['install','notif'].includes(s.id) && i > 0) { const exit = document.createElement('button'); exit.type = 'button'; exit.className = 'btn ghost sm'; exit.dataset.ob = 'sign-out'; exit.textContent = t('Log keluar'); el.querySelector('.ob-body')?.append(exit); }
  s.after?.(el, st, draw);
  el.querySelector('.ob-body').scrollTop = 0;
}

async function onClick(e) {
  const b = e.target.closest('[data-ob],[data-action="set-lang"],[data-action="set-theme"]'); if (!b || !cur) return;
  if (cur.busy) return;
  if (b.dataset.action) return setTimeout(draw, 30);   // tindakan global (bahasa/tema) — lukis semula
  const k = b.dataset.ob, s = cur.list[cur.i], st = cur.st;
  if (k === 'slide') { const n = Number(b.dataset.n); if (n < 0 || n >= (s.count || 1)) return; st.slide = n; st.seen = Math.max(st.seen || 0, n); return draw(); }
  if (k === 'prev') { cur.i = Math.max(0, cur.i - 1); cur.st = {}; return draw(); }
  if (k === 'recheck') return draw();
  if (k === 'sign-out') { const { signOut } = await import('./data.js'); try { await signOut(); } catch (e) { toast(friendlyError(e), true); } return; }
  if (k === 'install') { const p = window.__installPrompt; if (!p) return draw(); try { await p.prompt(); await p.userChoice; } catch (e) { toast(friendlyError(e), true); } window.__installPrompt = null; return draw(); }
  if (k === 'skip-install' && s.id === 'install' && maySkipInstall()) { st.skipInstall = true; return go(b); }
  if (k === 'notif-na' && s.id === 'notif' && maySkipNotif()) { st.notifNA = true; return go(b); }
  if (k === 'copy') { try { await navigator.clipboard.writeText(location.origin + location.pathname); toast(t('Pautan disalin')); } catch { toast(location.origin + location.pathname); } return; }
  if (k === 'notif') { try { const r = await Notification.requestPermission(); if (r !== 'granted') toast(t('Notifikasi tidak dibenarkan. Ikut langkah untuk membenarkannya.'), true); } catch { /* abaikan */ } return draw(); }
  if (k === 'next') return go(b);
  if (s.on?.[k]) { try { await s.on[k](b, st, draw); } catch (err) { toast(friendlyError(err), true); } }
}

async function go(btn) {
  if (!cur || cur.busy) return;
  const flow = cur, s = flow.list[flow.i], st = flow.st;
  const ok = s.canNext ? s.canNext(st) : true;
  if (ok !== true) return toast(typeof ok === 'string' ? ok : t('Sila lengkapkan langkah ini dahulu.'), true);
  flow.busy = true;
  if (btn) { btn.disabled = true; btn.textContent = t('Menyimpan…'); }
  try {
    if (s.next && (await s.next(st)) === false) { if (btn) btn.disabled = false; return draw(); }
    const nx = flow.list[flow.i + 1];
    if (nx && !nx.final && flow.mode === 'full') await save({ p_step: nx.id });
    if (nx?.final) { await persistCompletion(flow); }
    flow.i++; flow.st = {};
    draw();
  } catch (e) { console.error(e); toast(friendlyError(e), true); if (btn) { btn.disabled = false; btn.textContent = t('Seterusnya') + ' →'; } }
  finally { flow.busy = false; }
}

async function persistCompletion(flow) {
  if (S.profile?.must_change_pw) throw new Error(t('Sila tetapkan kata laluan terlebih dahulu.'));
  if (flow.role === 'parent' && !demo() && Number(S.profile?.policy_v || 0) < POLICY_V) throw new Error(t('Sila tandakan persetujuan polisi.'));
  await save({ p_done: flow.mode === 'full', p_step: 'done' });
  if (!demo()) {
    const id = S.session?.user.id;
    if (!id) throw new Error(t('Sila log masuk semula.'));
    const { data, error } = await S.client.from('profiles').select('onboard_step,onboard_v,policy_v,policy_at,onboard_done_at,must_change_pw').eq('id', id).maybeSingle();
    if (error) throw error;
    if (!data || data.onboard_step !== 'done' || (flow.mode === 'full' && Number(data.onboard_v || 0) < OB_V) ||
      (flow.role === 'parent' && (Number(data.policy_v || 0) < POLICY_V || !data.policy_at)) || data.must_change_pw)
      throw new Error(t('Kemajuan belum disahkan. Cuba simpan sekali lagi.'));
    Object.assign(S.profile, data);
  }
}
function finish() {
  const { el, role, onFinish } = cur;
  try { localStorage.setItem(`mx_tour_${role}_v1`, '1'); } catch { /* panduan lama tidak perlu lagi */ }
  celebrate(el, () => { el.remove(); document.body.classList.remove('ob-on'); const background = document.getElementById('root'); if (background) background.inert = false; cur = null; onFinish?.(); app.render?.(); });
}

/* ---------------------------------------------------------------- animasi tamat */
function celebrate(el, done) {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches, name = esc((S.profile?.full_name || '').split(' ')[0]);
  el.innerHTML = `<div class="ob-fin"><canvas></canvas><div class="ob-fin-c"><img src="${LOGO_DATA}" alt="Maxxima" class="ob-fin-logo"><h2>${t('Tahniah')}${name ? ', ' + name : ''}! 🏸</h2><p>${t('Anda sudah sedia. Selamat berlatih bersama Maxxima.')}</p>
    <button type="button" class="btn primary lg" data-fin>${t('Mula guna app')}</button></div></div>`;
  const end = () => { el.removeEventListener('click', h); done(); }, h = e => { if (e.target.closest('[data-fin]')) end(); };
  el.addEventListener('click', h);
  if (reduce) return;
  const cv = el.querySelector('canvas'), dpr = Math.min(2, devicePixelRatio || 1), W = cv.width = innerWidth * dpr, H = cv.height = innerHeight * dpr, c = cv.getContext('2d');
  cv.style.width = innerWidth + 'px'; cv.style.height = innerHeight + 'px';
  const COL = ['#0B2545', '#1D4173', '#F4B400', '#E63946', '#2A9D8F', '#ffffff'];
  const bits = Array.from({ length: 140 }, () => ({ x: W / 2, y: H * .42, vx: (Math.random() - .5) * 16 * dpr, vy: (-Math.random() * 15 - 4) * dpr, r: (3 + Math.random() * 5) * dpr, a: Math.random() * 6.28, va: (Math.random() - .5) * .3, c: COL[Math.random() * COL.length | 0], born: 32 + Math.random() * 10 }));
  const trail = [], T0 = performance.now(), FLY = 900;
  const shuttle = (x, y, ang, s) => { c.save(); c.translate(x, y); c.rotate(ang); c.scale(s, s);
    c.fillStyle = '#fff'; c.strokeStyle = '#0B2545'; c.lineWidth = 1.6;
    c.beginPath(); c.moveTo(0, -9); c.lineTo(-26, -15); c.lineTo(-26, 15); c.lineTo(0, 9); c.closePath(); c.fill(); c.stroke();
    for (let k = -2; k <= 2; k++) { c.beginPath(); c.moveTo(-2, k * 3.5); c.lineTo(-26, k * 6.5); c.stroke(); }
    c.fillStyle = '#F4B400'; c.beginPath(); c.arc(4, 0, 9, 0, 6.28); c.fill(); c.stroke(); c.restore(); };
  let raf;
  const tick = now => {
    const tt = now - T0; c.clearRect(0, 0, W, H);
    if (tt < FLY) {   // bulu tangkis terbang dalam lengkung ke tengah
      const p = tt / FLY, e = 1 - Math.pow(1 - p, 3), x = -60 * dpr + (W / 2 + 60 * dpr) * e, y = H * .85 - Math.sin(e * Math.PI * .9) * H * .55 + (H * .42 - H * .85) * e * .2;
      trail.push([x, y]); if (trail.length > 18) trail.shift();
      trail.forEach(([tx, ty], k) => { c.globalAlpha = k / trail.length * .5; c.fillStyle = '#F4B400'; c.beginPath(); c.arc(tx, ty, 4 * dpr * k / trail.length, 0, 6.28); c.fill(); });
      c.globalAlpha = 1; const [px, py] = trail.at(-2) || [x, y]; shuttle(x, y, Math.atan2(y - py, x - px), dpr * 1.4);
    } else {
      bits.forEach(b => { if (tt - FLY < 0) return; b.x += b.vx; b.y += b.vy; b.vy += .35 * dpr; b.vx *= .99; b.a += b.va;
        c.save(); c.translate(b.x, b.y); c.rotate(b.a); c.globalAlpha = Math.max(0, 1 - (tt - FLY) / 2600); c.fillStyle = b.c; c.fillRect(-b.r, -b.r / 2, b.r * 2, b.r); c.restore(); });
    }
    if (tt < 3600) raf = requestAnimationFrame(tick); else c.clearRect(0, 0, W, H);
  };
  el.querySelector('.ob-fin').classList.add('go');
  raf = requestAnimationFrame(tick);
}

