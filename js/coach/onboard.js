// v128: Langkah onboarding wajib — Portal Coach.
// Kata laluan (jika sementara) → Bahasa → Cara guna portal → SOP + kadar penalti ikut jenis kerja → Profil (gambar, kelayakan,
// pengkhususan, bio) → Hari & masa tersedia → Check in, kehadiran & laporan → Tambah ke skrin utama → Notifikasi → Selesai.
import { S, rpc, setPassword, setting } from '../data.js';
import { esc, toast } from '../ui.js';
import { T } from '../admin/helpers.js';
import { t } from '../i18n.js';
import { photoAvatar } from '../media.js';
import { LANGS_ALL } from '../admin/sessions.js';
import { availForm, availFromForm, slotsText } from '../staffpriv.js';
import { sop, sopHtml } from './v26.js';
import { STEP_LANG, STEP_INSTALL, STEP_NOTIF, STEP_DONE, slidesStep } from '../onboarding.js';

const shot = n => `assets/onboard/{L}/${n}.webp`;   // {L} = bahasa pilihan (ms/en/zh)
export const meStaff = () => T('staff').find(s => s.profile_id === S.profile?.id) || (S.mode === 'demo' ? (T('staff').find(s => /alvi/i.test(s.full_name)) || T('staff')[0]) : null);
const part = () => meStaff()?.employment_type === 'part_time';
export const sopStale = () => { const m = meStaff(); return !!m && Number(m.sop_ack_version || 0) < Number(sop().version || 1); };

/** Kadar penalti untuk jenis kerja coach ini SAHAJA. */
export function penaltyRates() {
  const P = setting('penalty', {}), k = part() ? 'part_time' : 'full_time', r = P[k] || {};
  const rows = [['Lewat check in', r.late], ['Tidak hadir tanpa notis', r.no_show], ['Batal lewat', r.late_cancel]].filter(([, v]) => Number(v) > 0);
  return `<div class="ob-pen"><b>${t(part() ? 'Kadar penalti — coach part time' : 'Kadar penalti — coach full time')}</b>
    <table>${rows.map(([l, v]) => `<tr><td>${t(l)}</td><td><b>RM${Number(v)}</b> ${t('setiap kali')}</td></tr>`).join('') || `<tr><td colspan="2">${t('Tiada penalti ditetapkan.')}</td></tr>`}</table>
    ${P.warn_first ? `<p>${t('Kesalahan pertama diberi amaran dahulu. Penalti boleh dirayu dalam app dengan bukti.')}</p>` : `<p>${t('Penalti boleh dirayu dalam app dengan bukti.')}</p>`}</div>`;
}

export function coachSteps() {
  return [
    {
      id: 'pw', label: 'Kata laluan', skip: () => !S.profile?.must_change_pw,
      html: () => `<div class="ob-ico">🔑</div><h2>${t('Tetapkan kata laluan anda')}</h2><p class="ob-lead">${t('Untuk keselamatan, sila tetapkan kata laluan anda sendiri (sekurang-kurangnya 8 aksara).')}</p>
        <label class="f full">${t('Kata laluan baharu')}<input type="password" id="obP1" autocomplete="new-password"></label><label class="f full">${t('Ulang kata laluan')}<input type="password" id="obP2" autocomplete="new-password"></label>`,
      next: async () => {
        const a = document.getElementById('obP1').value, b = document.getElementById('obP2').value;
        if (a.length < 8) { toast(t('Kata laluan mesti sekurang-kurangnya 8 aksara.'), true); return false; }
        if (a !== b) { toast(t('Kata laluan tidak sepadan.'), true); return false; }
        if (S.mode === 'supabase') { try { await setPassword(a); } catch (e) { if (!(e?.code === 'same_password' || /different from the old password/i.test(e?.message || ''))) throw e; } try { await rpc('self_pw_changed'); } catch (e) { console.warn(e); } }
        S.profile.must_change_pw = false; return true;
      },
    },
    STEP_LANG,
    slidesStep('tour', 'Cara guna portal coach', [
      { img: shot('c-hariini'), ico: '🏸', title: 'Hari Ini', text: 'Sesi anda hari ini dan minggu ini: masa, venue, court, kumpulan umur dan bilangan pelajar. Bila slot hampir penuh, anda ditanya di sini sama ada boleh ajar sesi sambungan.' },
      { img: shot('c-sesi'), ico: '✅', title: 'Buka sesi & tanda kehadiran', text: 'Senarai pelajar yang ditempah untuk sesi. Tanda kehadiran setiap pelajar dan tulis nota latihan selepas sesi.' },
      { img: shot('c-pelajar'), ico: '👧', title: 'Pelajar', text: 'Profil pelajar, nota kesihatan ⚕ dan progres. Tambah gambar atau video — ibu bapa nampak di portal mereka.' },
      { img: shot('c-akaun'), ico: '🗓️', title: 'Akaun', text: 'Kemas kini hari & masa tersedia, cuti atau masa tambahan ikut tarikh, gambar profil dan kelayakan. Admin buka slot berdasarkan ketersediaan anda.' },
    ]),
    {
      id: 'sop', label: 'SOP & penalti', policy: true,
      html: st => `<div class="ob-ico">📋</div><h2>${t('SOP sesi coach Maxxima')}</h2><p class="ob-lead">${t('Sila baca hingga habis. Kotak persetujuan aktif selepas anda skrol ke bawah.')}</p>
        <div class="ob-pol" tabindex="0">${sopHtml()}${penaltyRates()}<div class="ob-pol-end">— ${t('Tamat SOP')} —</div></div>
        <label class="ob-agree ${st.end ? '' : 'off'}"><input type="checkbox" data-ob-input="agree" ${st.end ? '' : 'disabled'} ${st.agree ? 'checked' : ''}> <span>${t('Saya faham dan akan mematuhi SOP serta kadar penalti di atas.')}</span></label>`,
      after: (el, st, draw) => { const box = el.querySelector('.ob-pol'); if (!box || st.end) return;
        const chk = () => { if (box.scrollTop + box.clientHeight >= box.scrollHeight - 12) { st.end = true; draw(); } };
        box.addEventListener('scroll', chk, { passive: true }); setTimeout(chk, 50); },
      input: (el, st) => { st.agree = el.checked; },
      canNext: st => (st.end && st.agree) || t(st.end ? 'Sila tandakan persetujuan SOP.' : 'Sila baca SOP hingga habis.'),
      next: async () => { const m = meStaff(), v = sop().version; if (S.mode === 'supabase') await rpc('coach_ack_sop', { p_version: v }); if (m) Object.assign(m, { sop_ack_version: v, sop_ack_at: new Date().toISOString() }); return true; },
    },
    {
      id: 'profile', label: 'Profil coach',
      html: () => { const m = meStaff() || {};
        return `<div class="ob-ico">🪪</div><h2>${t('Profil coach anda')}</h2><p class="ob-lead">${t('Ibu bapa melihat profil ini semasa memilih slot dan coach. Profil yang lengkap dan menarik membantu ibu bapa memilih kelas anda.')}</p>
        <div class="ob-kid-h" style="margin-bottom:10px">${photoAvatar(m.full_name || '', m.photo_path, { size: 56 })}<label class="btn sm ${m.photo_path ? '' : 'primary'}" style="cursor:pointer">📷 ${m.photo_path ? t('Tukar gambar profil') : t('Tambah gambar profil')} *<input type="file" accept="image/*" style="display:none" data-on-change="c-photo"></label></div>
        <div class="f full">${t('Bahasa pertuturan')}<div class="langchk">${LANGS_ALL.map(([k, l]) => `<label><input type="checkbox" name="obLang" value="${k}" ${(m.languages || []).includes(k) ? 'checked' : ''}> ${l}</label>`).join('')}</div></div>
        <label class="f full">${t('Kelayakan & sijil')} *<textarea id="obQual" rows="2" placeholder="${t('cth. BAM Level 2, bekas pemain negeri')}">${esc(m.qualifications || '')}</textarea></label>
        <label class="f full">${t('Pengkhususan')}<input id="obSpec" maxlength="200" value="${esc(m.specialty || '')}" placeholder="${t('cth. kanak-kanak 5–8, footwork, pemain kompetitif')}"></label>
        <label class="f full">${t('Bio ringkas')}<textarea id="obBio" rows="3" maxlength="600" placeholder="${t('Pengalaman, gaya latihan, pencapaian')}">${esc(m.bio || '')}</textarea></label>
        <label class="f full">${t('No. telefon')}<input id="obPhone" value="${esc(m.phone || '')}"></label>`; },
      next: async () => {
        const m = meStaff(); if (!m) return true;
        if (!m.photo_path) { toast(t('Sila tambah gambar profil.'), true); return false; }
        const langs = [...document.querySelectorAll('#obRoot [name=obLang]:checked')].map(x => x.value), q = document.getElementById('obQual').value.trim(),
          sp = document.getElementById('obSpec').value.trim(), bio = document.getElementById('obBio').value.trim(), ph = document.getElementById('obPhone').value.trim();
        if (!q) { toast(t('Sila isi kelayakan & sijil.'), true); return false; }
        if (!langs.length) { toast(t('Sila pilih sekurang-kurangnya satu bahasa.'), true); return false; }
        if (S.mode === 'supabase') { await rpc('coach_update_self', { p_langs: langs, p_quals: q, p_phone: ph }); await rpc('coach_set_bio', { p_bio: bio, p_specialty: sp }); }
        Object.assign(m, { languages: langs, qualifications: q, specialty: sp || null, bio: bio || null, phone: ph || m.phone });
        return true;
      },
    },
    {
      id: 'avail', label: 'Hari & masa tersedia',
      html: () => { const m = meStaff() || {};
        return `<div class="ob-ico">🗓️</div><h2>${t('Hari & masa anda tersedia')}</h2>
        <p class="ob-lead">${t(part() ? 'Wajib untuk coach part time. Admin dan agen hanya membuka slot latihan pada masa anda tersedia — slot anda kemudian dipaparkan kepada ibu bapa.' : 'Isi masa anda tersedia untuk kelas dan sesi personal. Admin membuka slot latihan berdasarkan maklumat ini.')}</p>
        <div class="hint" style="text-align:left;margin-bottom:10px">${t('Jadual tetap mingguan diisi di sini. Tarikh khusus (cuti atau masa tambahan) boleh dikemas kini bila-bila masa di Akaun → Hari & masa tersedia. Sila kemas kini setiap minggu.')}</div>
        <form id="obAv" onsubmit="return false">${availForm(m)}</form>`; },
      next: async () => {
        const m = meStaff(); if (!m) return true;
        const d = Object.fromEntries(new FormData(document.getElementById('obAv')).entries()), slots = availFromForm(d), max = d.max === '' || d.max == null ? null : Number(d.max);
        if (part() && !slots.length) { toast(t('Sila isi sekurang-kurangnya satu hari & masa tersedia.'), true); return false; }
        if (S.mode === 'supabase') await rpc('coach_set_availability', { p_slots: slots, p_note: d.note || '', p_max: max });
        Object.assign(m, { availability: slots, avail_note: d.note || null, max_hours_week: max, avail_updated_at: new Date().toISOString() });
        if (slots.length) toast(t('Disimpan: ') + slotsText(slots));
        return true;
      },
    },
    slidesStep('howto', 'Check in, kehadiran & laporan', [
      { img: shot('c-checkin'), ico: '📍', title: 'Check in 10 minit sebelum sesi', text: 'Tekan Check in dan ambil gambar di court sambil memakai kasut badminton. Sampai awal tetapi menunggu di luar tidak dikira. Lewat direkod dan dikenakan penalti.' },
      { img: shot('c-kehadiran'), ico: '✅', title: 'Tanda kehadiran setiap pelajar', text: 'Hadir dan Lewat: sesi ditolak dari pakej. Tidak hadir: sesi hangus. Dimaklumkan: ibu bapa sudah memaklumkan awal. Tanda dengan tepat — ia menentukan baki pakej pelajar.' },
      { img: shot('c-laporan'), ico: '📝', title: 'Laporan selepas sesi (dalam 24 jam)', text: 'Di Hari Ini, tekan Isi laporan: fokus latihan, nota ringkas setiap pelajar, gambar atau video. Ibu bapa menerimanya dan memberi rating; komen dipaparkan selepas disemak admin.' },
    ]),
    STEP_INSTALL, STEP_NOTIF, STEP_DONE,
  ];
}
