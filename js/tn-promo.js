// Penaja (logo) & promosi kelas percubaan percuma — dikongsi oleh halaman kejohanan, Skor Langsung, Akaun Pemain & galeri.
import { CONFIG } from './config.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const pub = p => !p ? '' : /^https?:/.test(p) ? p : `${CONFIG.SUPABASE_URL}/storage/v1/object/public/public-media/${String(p).split('/').map(encodeURIComponent).join('/')}`;
export const TIER = { title: 'Rakan Utama', gold: 'Gold', equipment: 'Peralatan Rasmi', silver: 'Silver', sleeve: 'Jersi', community: 'Komuniti', voucher: 'Hadiah' };

export async function loadSponsors(client, slug) {
  try { const { data } = await client.rpc('public_tn_sponsors', { p_slug: slug || '' }); return data || []; } catch { return []; }
}
// Jalur logo penaja; dark = latar gelap
export function sponsorStrip(list, t = s => s, dark = false) {
  if (!list?.length) return '';
  const big = list.filter(s => ['title', 'gold', 'equipment'].includes(s.tier)), small = list.filter(s => !['title', 'gold', 'equipment'].includes(s.tier));
  const logo = (s, h) => { const img = s.logo ? `<img src="${esc(pub(s.logo))}" alt="${esc(s.name)}" style="height:${h}px;max-width:${h * 3.2}px;object-fit:contain;display:block">` : `<b style="font-size:${h / 3}px">${esc(s.name)}</b>`;
    return `<a ${s.url ? `href="${esc(s.url)}" target="_blank" rel="noopener sponsored"` : ''} title="${esc(s.name)} · ${esc(TIER[s.tier] || '')}" style="display:flex;align-items:center;justify-content:center;background:#fff;border-radius:12px;padding:8px 12px;text-decoration:none;color:#0f1b2d;border:1px solid #e3e8f3">${img}</a>`; };
  return `<div style="margin:16px 0;padding:14px;border-radius:16px;background:${dark ? '#0d2558' : '#fff'};border:1px solid ${dark ? '#1e3a8a' : '#e3e8f3'}">
    <div style="font-size:11.5px;font-weight:800;letter-spacing:.08em;color:${dark ? '#c6f432' : '#64748b'};margin-bottom:10px;text-align:center">${esc(t('DITAJA OLEH'))}</div>
    ${big.length ? `<div style="display:flex;flex-wrap:wrap;gap:10px;justify-content:center;margin-bottom:${small.length ? 10 : 0}px">${big.map(s => logo(s, 46)).join('')}</div>` : ''}
    ${small.length ? `<div style="display:flex;flex-wrap:wrap;gap:8px;justify-content:center">${small.map(s => logo(s, 28)).join('')}</div>` : ''}</div>`;
}
// Kad kelas percubaan percuma akademi
export function trialCard(t = s => s, src = '') {
  return `<a href="home.html${src ? '?utm_source=' + encodeURIComponent(src) : ''}#trial" style="display:flex;gap:12px;align-items:center;text-decoration:none;color:#071637;background:linear-gradient(120deg,#c6f432,#e8ff9a);border-radius:18px;padding:16px;margin:12px 0">
    <span style="font-size:30px">🎁</span><span style="flex:1"><b style="font-size:15.5px">${esc(t('Kelas percubaan PERCUMA'))}</b><br><span style="font-size:12.5px">${esc(t('Latihan bersama jurulatih Maxxima Badminton Academy — tingkatkan prestasi untuk kejohanan seterusnya.'))}</span></span><b style="font-size:13px;white-space:nowrap">${esc(t('Tempah'))} →</b></a>`;
}
