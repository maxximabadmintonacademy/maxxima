// v128: Langkah onboarding wajib — Portal Ibu Bapa.
// Kata laluan (jika sementara) → Bahasa → Cara guna app (gambar sebenar) → Perubahan penting → Profil anak
// → Polisi latihan (baca hingga habis + setuju) → Tambah ke skrin utama → Notifikasi → Selesai.
import { S, rpc, setPassword } from '../data.js';
import { esc, toast } from '../ui.js';
import { byId } from '../admin/helpers.js';
import { t } from '../i18n.js';
import { photoAvatar } from '../media.js';
import { STEP_LANG, STEP_INSTALL, STEP_NOTIF, STEP_DONE, slidesStep, POLICY_V } from '../onboarding.js';

const shot = n => `assets/onboard/{L}/${n}.webp`;   // {L} = bahasa pilihan (ms/en/zh)

/* ---------- Polisi latihan (versi POLICY_V) — juga dipaparkan di Akaun ---------- */
export const POLICY = [
  ['📱', 'Semua tempahan melalui app', 'Tempah, batal dan tukar jadual hanya melalui app Maxxima. Admin membuka slot latihan dalam app. Group WhatsApp tidak lagi digunakan untuk senarai kehadiran.'],
  ['💳', 'Bayar dahulu', 'Setiap latihan perlu dibayar dahulu. Slot hanya terjamin selepas bayaran atau dengan pakej aktif.'],
  ['⏰', 'Last call 72 jam, tempahan ditutup 48 jam', 'Peringatan last call dihantar 72 jam sebelum kelas. Tempahan ditutup 48 jam sebelum kelas kerana court ditempah pada masa itu dan tidak boleh dibatalkan selepasnya. Tempahlah awal.'],
  ['✅', 'Batal atau tukar jadual 48 jam lebih awal: percuma', 'Batal atau tukar jadual sekurang-kurangnya 48 jam sebelum sesi. Sesi dikembalikan ke pakej anda.'],
  ['🔥', 'Kelas group: batal lewat atau tidak hadir', 'Batal kurang daripada 48 jam sebelum sesi, atau tidak hadir, dikira sebagai sesi digunakan (hangus).'],
  ['🏸', 'Personal: batal lewat', 'Batal kurang daripada 48 jam sebelum sesi: kos court hangus dan dicaj 50% yuran latihan.'],
  ['🩺', 'Kecemasan atau sakit', 'Hantar bukti dalam app (contohnya surat doktor). Jika diluluskan akademi: kelas group — sesi tidak ditolak; personal — hanya kos court hangus, tiada caj 50% yuran latihan.'],
  ['🏛️', 'Dibatalkan oleh akademi', 'Jika akademi membatalkan sesi, tiada caj dan sesi dikembalikan ke pakej.'],
  ['👥', 'Minimum pelajar', 'Kelas group hanya berjalan jika cukup bilangan minimum pada 48 jam sebelum kelas. Jika tidak cukup, akademi akan memaklumkan anda dan sesi tidak ditolak.'],
];
export const policyHtml = () => `<div class="ob-pol" tabindex="0">${POLICY.map(([i, h, b]) => `<div class="ob-pol-i"><span>${i}</span><div><b>${t(h)}</b><p>${t(b)}</p></div></div>`).join('')}
  <div class="ob-pol-links"><a href="assets/terms/terma-syarat-maxxima.pdf" target="_blank" rel="noopener">${t('Terma & Syarat (penuh)')}</a> · <a href="assets/terms/terma-personal-training.pdf" target="_blank" rel="noopener">${t('Terma Personal Training')}</a> · <a href="privacy.html" target="_blank" rel="noopener">${t('Notis privasi')}</a></div>
  <div class="ob-pol-end">— ${t('Tamat polisi')} —</div></div>`;

const tempLogin = () => /@maxxima\.app$/i.test(S.profile?.email || S.session?.user?.email || '');

export function parentSteps(kids) {
  return [
    {
      id: 'pw', label: 'Kata laluan', skip: () => !S.profile?.must_change_pw,
      html: () => `<div class="ob-ico">🔑</div><h2>${t('Tetapkan kata laluan anda')}</h2><p class="ob-lead">${t('Untuk keselamatan, sila tetapkan kata laluan anda sendiri (sekurang-kurangnya 8 aksara).')}</p>
        ${tempLogin() ? `<div class="hint" style="text-align:left;margin-bottom:10px">${t('Anda log masuk dengan no. telefon. Sila masukkan e-mel anda — selepas ini log masuk menggunakan e-mel ini, dan "Lupa kata laluan" akan dihantar ke e-mel ini.')}</div>
        <label class="f full">${t('E-mel anda')}<input type="email" id="obE1" autocomplete="email" inputmode="email" placeholder="nama@gmail.com"></label><label class="f full">${t('Ulang e-mel')}<input type="email" id="obE2" autocomplete="off" inputmode="email"></label>` : ''}
        <label class="f full">${t('Kata laluan baharu')}<input type="password" id="obP1" autocomplete="new-password"></label><label class="f full">${t('Ulang kata laluan')}<input type="password" id="obP2" autocomplete="new-password"></label>`,
      next: async () => {
        const a = document.getElementById('obP1').value, b = document.getElementById('obP2').value;
        if (a.length < 8) { toast(t('Kata laluan mesti sekurang-kurangnya 8 aksara.'), true); return false; }
        if (a !== b) { toast(t('Kata laluan tidak sepadan.'), true); return false; }
        let em = '';
        if (tempLogin()) {
          em = (document.getElementById('obE1').value || '').trim().toLowerCase();
          if (!/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/.test(em)) { toast(t('Sila masukkan e-mel yang sah.'), true); return false; }
          if (em !== (document.getElementById('obE2').value || '').trim().toLowerCase()) { toast(t('E-mel tidak sepadan.'), true); return false; }
        }
        if (S.mode === 'supabase') {
          if (em) { await rpc('set_my_login_email', { p_email: em }); S.profile.email = em; }
          try { await setPassword(a); } catch (e) { if (!(e?.code === 'same_password' || /different from the old password/i.test(e?.message || ''))) throw e; }
          try { await rpc('self_pw_changed'); } catch (e) { console.warn(e); }
        }
        S.profile.must_change_pw = false; if (em) toast(t('Disimpan. Log masuk seterusnya: ') + em);
        return true;
      },
    },
    STEP_LANG,
    slidesStep('tour', 'Cara guna app', [
      { img: shot('p-utama'), ico: '🏠', title: 'Utama', text: 'Sesi seterusnya anak anda, baki sesi pakej, tarikh tamat pakej dan pengumuman akademi — semua di halaman pertama.' },
      { img: shot('p-tempah'), ico: '📅', title: 'Slot latihan', text: 'Slot dibuka 2–3 minggu awal di tab Tempah. Setiap kad menunjukkan masa, coach, kumpulan umur, tempat kosong dan bila tempahan ditutup (48 jam sebelum sesi).' },
      { img: shot('p-slotbook'), ico: '✅', title: 'Tempah, senarai menunggu & Mohon slot', text: 'Tekan Tempah — sesi ditolak dari pakej. Slot penuh? Masuk senarai menunggu; anak ditempah automatik bila ada yang batal. Tiada masa sesuai? Tekan Mohon slot.' },
      { img: shot('p-personal'), ico: '🎯', title: 'Personal coaching', text: 'Pilih coach (lihat bintang & kepakaran), pilih 1-to-1, 2-to-1 atau 3-to-1, dan pilih masa lapang coach. Status Menunggu court sehingga admin tempah court.' },
      { img: shot('p-jadual'), ico: '🗓️', title: 'Jadual, batal & tukar jadual', text: 'Lihat semua sesi yang ditempah. Batal atau tukar jadual sekurang-kurangnya 48 jam sebelum sesi. Kecemasan? Hantar bukti dalam app.' },
      { img: shot('p-yuran'), ico: '💳', title: 'Yuran & bayaran', text: 'Lihat invois, bayar melalui QR atau FPX dan muat naik bukti bayaran. Resit dan invois boleh dimuat turun sebagai PDF.' },
      { img: shot('p-progres'), ico: '📈', title: 'Progres & laporan coach', text: 'Laporan coach selepas sesi, gambar dan video latihan, laporan bulanan dan sijil anak anda. Selepas sesi, beri rating kepada coach.' },
    ]),
    {
      id: 'change', label: 'Perubahan penting',
      html: st => `<div class="ob-ico">📢</div><h2>${t('Mulai sekarang, semua melalui app')}</h2>
        <ul class="ob-list">
          <li><b>${t('Tempahan hanya dalam app.')}</b> ${t('Admin membuka slot latihan dalam app, dan anda menempah sendiri.')}</li>
          <li><b>${t('Group WhatsApp tidak lagi digunakan')}</b> ${t('untuk mengisi senarai kehadiran. Nama yang hanya ditulis di WhatsApp tidak dikira sebagai tempahan.')}</li>
          <li><b>${t('Notifikasi app')}</b> ${t('memaklumkan slot baru, last call, perubahan jadual dan invois.')}</li>
          <li><b>${t('Perlu bantuan?')}</b> ${t('Admin masih boleh dihubungi melalui WhatsApp untuk pertanyaan.')}</li></ul>
        <label class="ob-agree"><input type="checkbox" data-ob-input="ok" ${st.ok ? 'checked' : ''}> <span>${t('Saya faham bahawa semua tempahan mesti dibuat dalam app.')}</span></label>`,
      input: (el, st) => { st.ok = el.checked; },
      canNext: st => !!st.ok || t('Sila tandakan kotak untuk meneruskan.'),
    },
    {
      id: 'kids', label: 'Profil anak',
      html: () => { const ks = kids();
        return `<div class="ob-ico">👧</div><h2>${t('Semak profil anak')}</h2><p class="ob-lead">${t('Tarikh lahir menentukan kumpulan umur slot (5–8, 9–12, 13–17). Maklumat kesihatan membantu coach menjaga keselamatan anak.')}</p>
        ${ks.map(k => `<div class="ob-kid" data-kid="${k.id}"><div class="ob-kid-h">${photoAvatar(k.full_name, k.photo_path, { priv: true, size: 44 })}<b>${esc(k.full_name)}</b>
          <label class="btn sm" style="cursor:pointer;margin-left:auto">📷 ${k.photo_path ? t('Tukar gambar') : t('Tambah gambar')}<input type="file" accept="image/*" style="display:none" data-on-change="p-kid-photo" data-key="${k.id}"></label></div>
          <div class="form-grid"><label class="f">${t('Tarikh lahir')} *<input type="date" name="birth" value="${esc(k.birth_date || '')}"></label>
          <label class="f">${t('Jantina')}<select name="gender"><option value="">—</option><option value="male" ${k.gender === 'male' ? 'selected' : ''}>${t('Lelaki')}</option><option value="female" ${k.gender === 'female' ? 'selected' : ''}>${t('Perempuan')}</option></select></label>
          <label class="f full">${t('Masalah kesihatan / alahan (jika ada)')}<input name="medical" maxlength="300" value="${esc(k.medical_notes || '')}" placeholder="${t('cth. asma')}"></label>
          <label class="f full">${t('Kenalan kecemasan (nama & no. telefon)')}<input name="emergency" maxlength="150" value="${esc(k.emergency_contact || '')}"></label></div></div>`).join('') || `<p class="muted">${t('Belum ada anak dipautkan. Hubungi admin akademi selepas ini.')}</p>`}
        <p class="muted" style="font-size:12.5px;margin-top:8px">${t('Gambar profil anak dipaparkan kecil dalam kad slot. Ibu bapa lain dan coach tidak boleh membuka atau memuat turun gambar dalam saiz penuh.')}</p>`; },
      next: async () => {
        for (const el of document.querySelectorAll('#obRoot [data-kid]')) {
          const id = el.dataset.kid, g = n => el.querySelector(`[name=${n}]`).value;
          if (!g('birth')) { toast(t('Sila isi tarikh lahir setiap anak.'), true); return false; }
        }
        for (const el of document.querySelectorAll('#obRoot [data-kid]')) {
          const id = el.dataset.kid, g = n => el.querySelector(`[name=${n}]`).value;
          if (S.mode === 'supabase') await rpc('parent_update_child', { p_student: id, p_birth: g('birth') || null, p_gender: g('gender') || null, p_medical: g('medical') || null, p_emergency: g('emergency') || null });
          const k = byId('students', id); if (k) Object.assign(k, { birth_date: g('birth') || k.birth_date, gender: g('gender') || k.gender, medical_notes: g('medical') || null, emergency_contact: g('emergency') || null });
        }
        return true;
      },
    },
    {
      id: 'policy', label: 'Polisi latihan', policy: true,
      html: st => `<div class="ob-ico">📜</div><h2>${t('Polisi latihan Maxxima')}</h2><p class="ob-lead">${t('Sila baca hingga habis. Kotak persetujuan aktif selepas anda skrol ke bawah.')}</p>
        ${policyHtml()}
        <label class="ob-agree ${st.end ? '' : 'off'}"><input type="checkbox" data-ob-input="agree" ${st.end ? '' : 'disabled'} ${st.agree ? 'checked' : ''}> <span>${t('Saya telah membaca dan bersetuju dengan polisi latihan Maxxima.')}</span></label>`,
      after: (el, st, draw) => { const box = el.querySelector('.ob-pol'); if (!box || st.end) return;
        const chk = () => { if (box.scrollTop + box.clientHeight >= box.scrollHeight - 12) { st.end = true; draw(); } };
        box.addEventListener('scroll', chk, { passive: true }); setTimeout(chk, 50); },
      input: (el, st) => { st.agree = el.checked; },
      canNext: st => (st.end && st.agree) || t(st.end ? 'Sila tandakan persetujuan polisi.' : 'Sila baca polisi hingga habis.'),
      next: async () => {
        if (S.mode === 'supabase') { await rpc('onboard_save', { p_step: 'install', p_done: false, p_policy: POLICY_V, p_installed: null, p_platform: null, p_notif: null, p_version: 1 }); try { await rpc('parent_onboard', { p_accept: true }); } catch (e) { console.warn(e); } }
        Object.assign(S.profile, { policy_v: POLICY_V, policy_at: new Date().toISOString(), tc_accepted_at: S.profile.tc_accepted_at || new Date().toISOString() });
        return true;
      },
    },
    STEP_INSTALL, STEP_NOTIF, STEP_DONE,
  ];
}
