// Penaja & galeri gambar kejohanan (admin). Muka dalam gambar dikesan di pelayar admin (face-api) — hanya deskriptor nombor disimpan.
import { ACTIONS, INPUTS } from '../registry.js';
import { S } from '../data.js';
import { esc, toast, confirmModal } from '../ui.js';
import { byId } from './helpers.js';
import { uploadMedia, publicUrl, shrinkImage } from '../media.js';
import { TIER } from '../tn-promo.js';

let TID = null, SP = [], PH = [], BUSY = '';
const FACE = 'https://cdn.jsdelivr.net/npm/@vladmandic/face-api@1.7.13';
let fa = null;
async function face() { if (fa) return fa; fa = await import(FACE + '/dist/face-api.esm.js');
  await fa.nets.tinyFaceDetector.loadFromUri(FACE + '/model'); await fa.nets.faceLandmark68Net.loadFromUri(FACE + '/model'); await fa.nets.faceRecognitionNet.loadFromUri(FACE + '/model'); return fa; }

export function tabMedia(t) { TID = t.id; setTimeout(load, 0);
  return `<div class="card card-pad mb"><div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:10px"><h3 style="font-size:15px;flex:1">🤝 Penaja</h3><a class="btn sm" href="ranking.html" target="_blank" rel="noopener">🏅 Ranking siri ↗</a></div>
    <form id="spf" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:8px;align-items:end">
      <label class="f">Nama penaja<input name="name" required></label>
      <label class="f">Pakej<select name="tier">${Object.entries(TIER).map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select></label>
      <label class="f">Laman web / Instagram (pilihan)<input name="url" placeholder="https://"></label>
      <label class="f">Logo (PNG lut sinar terbaik)<input type="file" name="logo" accept="image/*"></label>
      <label class="f">Papar di<select name="scope"><option value="t">Kejohanan ini sahaja</option><option value="all">Semua kejohanan</option></select></label>
      <button class="btn primary" style="height:42px">+ Tambah penaja</button></form>
    <div id="spl" style="margin-top:12px"><p class="muted" style="font-size:13px">Memuatkan…</p></div>
    <p class="muted" style="font-size:12px;margin-top:8px">Logo dipapar di halaman kejohanan, Skor Langsung, Akaun Pemain, ranking & galeri.</p></div>
  <div class="card card-pad"><div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:10px"><h3 style="font-size:15px;flex:1">📸 Galeri gambar</h3><a class="btn sm" href="galeri.html?t=${encodeURIComponent(t.slug)}" target="_blank" rel="noopener">Buka galeri awam ↗</a></div>
    <label class="btn primary" style="cursor:pointer">⬆ Muat naik gambar (boleh pilih banyak)<input type="file" accept="image/*" multiple hidden data-on-change="gal-up"></label>
    <div id="galst" class="muted" style="font-size:12.5px;margin:8px 0"></div>
    <div id="gall"></div>
    <p class="muted" style="font-size:12px;margin-top:8px">Muka dalam setiap gambar dikesan automatik di komputer ini supaya pemain boleh "Cari gambar saya" dengan selfie. Gambar yang diminta buang oleh ibu bapa disembunyikan serta-merta (tanda 🚫) — semak dan padam atau papar semula.</p></div>`; }

async function load() {
  if (S.mode !== 'supabase') return;
  const [a, b] = await Promise.all([S.client.from('tournament_sponsors').select('*').or(`tournament_id.eq.${TID},tournament_id.is.null`).order('sort'),
    S.client.from('tournament_photos').select('id,path,hidden,faces,created_at').eq('tournament_id', TID).order('created_at', { ascending: false })]);
  SP = a.data || []; PH = b.data || []; paint();
  document.getElementById('spf')?.addEventListener('submit', addSponsor);
}
function paint() {
  const l = document.getElementById('spl'); if (l) l.innerHTML = SP.length ? `<div style="display:flex;flex-wrap:wrap;gap:8px">${SP.map(s => `<div style="border:1px solid var(--line);border-radius:12px;padding:8px 10px;display:flex;gap:8px;align-items:center">${s.logo_path ? `<img src="${esc(publicUrl(s.logo_path))}" style="height:32px;max-width:90px;object-fit:contain">` : ''}<div style="font-size:12.5px"><b>${esc(s.name)}</b><div class="muted">${esc(TIER[s.tier] || s.tier)}${s.tournament_id ? '' : ' · semua kejohanan'}</div></div><button class="btn sm danger-o" data-action="sp-del" data-id="${s.id}">✕</button></div>`).join('')}</div>` : '<p class="muted" style="font-size:13px">Belum ada penaja.</p>';
  const g = document.getElementById('gall'); if (g) g.innerHTML = PH.length ? `<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(110px,1fr));gap:6px">${PH.map(p => `<div style="position:relative;border-radius:10px;overflow:hidden;${p.hidden ? 'outline:3px solid #dc2626' : ''}"><img loading="lazy" src="${esc(publicUrl(p.path))}" style="width:100%;height:110px;object-fit:cover;display:block;${p.hidden ? 'opacity:.4' : ''}">
    <div style="position:absolute;left:4px;top:4px;background:rgba(0,0,0,.6);color:#fff;font-size:10.5px;border-radius:6px;padding:1px 6px">${p.hidden ? '🚫 disembunyi' : '👤 ' + (p.faces || []).length}</div>
    <div style="position:absolute;right:4px;bottom:4px;display:flex;gap:3px"><button class="btn sm" style="padding:2px 6px" data-action="gal-hide" data-id="${p.id}" title="${p.hidden ? 'Papar semula' : 'Sembunyi'}">${p.hidden ? '👁' : '🙈'}</button><button class="btn sm danger-o" style="padding:2px 6px" data-action="gal-del" data-id="${p.id}">✕</button></div></div>`).join('')}</div>` : '<p class="muted" style="font-size:13px">Belum ada gambar.</p>';
}
async function addSponsor(e) { e.preventDefault(); const f = e.target, d = Object.fromEntries(new FormData(f)), btn = f.querySelector('button'); btn.disabled = true;
  try { const logo = f.logo.files[0] ? await uploadMedia('public-media', 'sponsors', f.logo.files[0], { maxMB: 5 }) : null;
    const { error } = await S.client.from('tournament_sponsors').insert({ name: d.name.trim(), tier: d.tier, url: d.url.trim() || null, logo_path: logo, tournament_id: d.scope === 'all' ? null : TID, sort: SP.length }); if (error) throw error;
    toast('Penaja ditambah'); f.reset(); await load(); } catch (err) { toast(err.message || String(err), true); } btn.disabled = false; }

INPUTS['gal-up'] = async (_v, el) => {
  const files = [...(el.files || [])]; if (!files.length || BUSY) return; const st = document.getElementById('galst');
  let api = null; try { st.textContent = 'Memuatkan pengesan muka…'; api = await face(); } catch { st.textContent = 'Pengesan muka gagal dimuatkan — gambar tetap dimuat naik tanpa carian muka.'; }
  let ok = 0;
  for (const [i, f0] of files.entries()) { BUSY = 'up'; st.textContent = `Memproses ${i + 1}/${files.length}…`;
    try { const f = await shrinkImage(f0, 1800, 0.85); const url = URL.createObjectURL(f); const img = new Image(); img.src = url; await img.decode();
      let faces = []; if (api) { const ds = await api.detectAllFaces(img, new api.TinyFaceDetectorOptions({ inputSize: 608, scoreThreshold: 0.35 })).withFaceLandmarks().withFaceDescriptors(); faces = ds.map(x => Array.from(x.descriptor, v => Math.round(v * 1e4) / 1e4)); }
      const path = await uploadMedia('public-media', `gallery/${TID}`, new File([f], f0.name || 'foto.jpg', { type: f.type || 'image/jpeg' }), { maxMB: 8 });
      const { error } = await S.client.from('tournament_photos').insert({ tournament_id: TID, path, w: img.naturalWidth, h: img.naturalHeight, faces }); if (error) throw error;
      URL.revokeObjectURL(url); ok++; } catch (err) { toast(`${f0.name}: ${err.message || err}`, true); } }
  BUSY = ''; st.textContent = `${ok}/${files.length} gambar dimuat naik.`; el.value = ''; await load(); };

Object.assign(ACTIONS, {
  'sp-del': id => confirmModal({ title: 'Buang penaja?', message: esc(SP.find(s => s.id === id)?.name || ''), ok: 'Buang', danger: true, onOk: async () => { await S.client.from('tournament_sponsors').delete().eq('id', id); await load(); } }),
  'gal-hide': async id => { const p = PH.find(x => x.id === id); await S.client.from('tournament_photos').update({ hidden: !p.hidden }).eq('id', id); await load(); },
  'gal-del': id => confirmModal({ title: 'Padam gambar?', message: 'Gambar dipadam daripada galeri.', ok: 'Padam', danger: true, onOk: async () => { const p = PH.find(x => x.id === id); await S.client.from('tournament_photos').delete().eq('id', id); if (p) await S.client.storage.from('public-media').remove([p.path]).catch(() => {}); await load(); } }),
});
