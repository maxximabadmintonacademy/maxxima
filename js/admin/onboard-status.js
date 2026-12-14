// v128: Status onboarding wajib ibu bapa & coach (untuk admin).
import { ACTIONS } from '../registry.js';
import { esc, openModal, fmtShort } from '../ui.js';
import { T } from './helpers.js';
import { OB_V } from '../onboarding.js';

const STEP = { pw: 'Kata laluan', lang: 'Bahasa', tour: 'Cara guna app', change: 'Perubahan penting', kids: 'Profil anak', policy: 'Polisi latihan', sop: 'SOP & penalti', profile: 'Profil coach', avail: 'Hari & masa', howto: 'Check in & laporan', install: 'Pasang app', notif: 'Notifikasi', done: 'Selesai' };
const users = role => T('profiles').filter(p => p.role === role && p.active !== false);
const done = p => Number(p.onboard_v || 0) >= OB_V;

export function obCard() {
  const P = users('parent'), C = users('coach'); if (!P.length && !C.length) return '';
  const pd = P.filter(done).length, cd = C.filter(done).length;
  const bar = (a, b) => `<div style="height:6px;border-radius:9px;background:var(--line);overflow:hidden;margin-top:6px"><div style="height:100%;width:${b ? Math.round(a / b * 100) : 0}%;background:var(--ok)"></div></div>`;
  return `<div class="card card-pad mb"><div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap"><div><h3 style="font-size:15px">Onboarding app (wajib)</h3><div class="muted" style="font-size:12.5px">Polisi, pasang app & notifikasi — pengguna tidak boleh guna app sebelum selesai</div></div><button class="btn sm" data-action="ob-status">Lihat senarai</button></div>
    <div class="grid g-2" style="margin-top:10px;gap:12px"><div><b>${pd}/${P.length}</b> <span class="muted" style="font-size:12.5px">ibu bapa selesai</span>${bar(pd, P.length)}</div><div><b>${cd}/${C.length}</b> <span class="muted" style="font-size:12.5px">coach selesai</span>${bar(cd, C.length)}</div></div></div>`;
}

ACTIONS['ob-status'] = () => {
  const row = p => `<tr><td>${esc(p.full_name || p.email || '—')}</td><td>${p.role === 'coach' ? 'Coach' : 'Ibu bapa'}</td><td>${done(p) ? '<span class="badge b-ok">Selesai</span>' : `<span class="badge b-warn">${esc(STEP[p.onboard_step] || 'Belum mula')}</span>`}</td>
    <td>${p.policy_at ? fmtShort(p.policy_at.slice(0, 10)) : '—'}</td><td>${p.app_installed ? '✓' : '—'}</td><td>${p.notif_ok ? '✓' : p.notif_ok === false ? '✗' : '—'}</td><td class="muted">${p.last_seen_at ? fmtShort(p.last_seen_at.slice(0, 10)) : '—'}</td></tr>`;
  const L = [...users('coach'), ...users('parent')].sort((a, b) => done(a) - done(b) || (a.full_name || '').localeCompare(b.full_name || ''));
  openModal({ title: 'Status onboarding', wide: true, cancel: 'Tutup', body: `<p class="muted" style="font-size:12.5px;margin-bottom:10px">Belum selesai disusun di atas. "Polisi" = tarikh setuju polisi latihan / SOP.</p>
    <div class="table-wrap"><table class="table"><thead><tr><th>Nama</th><th>Peranan</th><th>Status</th><th>Polisi</th><th>App</th><th>Notif</th><th>Last seen</th></tr></thead><tbody>${L.map(row).join('')}</tbody></table></div>` });
};
