// Laman web akademi (home.html): maklumat ringkas untuk ibu bapa, jadual langsung dari sistem,
// borang trial / personal / kem / antarabangsa terus ke Leads admin (+ notifikasi), 3 bahasa (BM / EN / 中文).
import { CONFIG } from './config.js';

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const demo = !(CONFIG.SUPABASE_URL && CONFIG.SUPABASE_ANON_KEY);
const WA = '60124965324';
const IMG = n => `assets/site/${n}`, IMG2 = n => `https://maxxima-academy.doryn96.chatgpt.site/academy/${n}`;
const img = (n, alt, cls = '') => `<img src="${IMG(n)}" alt="${esc(alt)}" class="${cls}" loading="lazy" onerror="if(!this.dataset.r){this.dataset.r=1;this.src='${IMG2(n)}'}else{this.remove()}">`;
let client = null, TT = null, LANG = 'ms', VENUE = null, PROG = '', KIND = 'group_trial', SENT = null, BUSY = false;
const F = {};   // nilai borang (kekal semasa tukar bahasa)

/* ======================= TEKS (BM / EN / 中文) ======================= */
const T = {
  ms: {
    nav: ['Program', 'Jadual & lokasi', 'Coach', 'Soalan lazim'], login: 'Log masuk ibu bapa', trialBtn: 'Trial percuma',
    h1: 'Belajar badminton dengan betul, dari pukulan pertama.',
    sub: 'Kelas kumpulan dan personal untuk umur 5 tahun hingga dewasa, di 9 lokasi sekitar Klang, Setia Alam, Puchong, Cyberjaya, Selayang dan Batu Caves.',
    ctaTrial: 'Mohon trial percuma 2 jam', ctaWa: 'WhatsApp admin',
    facts: ['Diketuai bekas pemain kebangsaan', '9 lokasi di Selangor', 'Umur 5 hingga dewasa', 'BM · English · 中文'],
    hcFree: 'RM0', hcTitle: 'Trial kumpulan 2 jam', hcList: ['Untuk pelajar baharu, semua tahap', 'Coach letakkan anak dalam kumpulan yang sesuai', 'Tiada bayaran, tiada komitmen', 'Admin sahkan tarikh melalui WhatsApp'], hcBtn: 'Isi borang (1 minit)',
    findT: 'Cari kelas berdekatan', findL: 'Pilih lokasi untuk lihat hari dan masa kelas. Tekan mana-mana slot untuk terus mohon trial.',
    all: 'Semua', sessions: n => `${n} kelas seminggu`, open: 'Ada tempat', few: 'Hampir penuh', full: 'Penuh (senarai menunggu)',
    noClass: 'Jadual lokasi ini sedang dikemas kini. Isi borang dan admin akan cadangkan slot terbaik.',
    days: ['Ahad', 'Isnin', 'Selasa', 'Rabu', 'Khamis', 'Jumaat', 'Sabtu'],
    pathT: 'Satu laluan yang jelas', pathL: 'Setiap pelajar bermula di tahap yang sesuai dan naik bila bersedia. Coach menilai setiap bulan dan ibu bapa nampak progres dalam app.',
    stages: [['Foundation', 'Pemula, umur 5 ke atas', ['Cara pegang raket & pukulan asas', 'Footwork dan koordinasi', 'Yakin bermain dalam kumpulan']],
             ['Performance', 'Sudah boleh rally', ['Pukulan lebih konsisten', 'Pergerakan & taktik', 'Latihan perlawanan berpandu']],
             ['Elite', 'Pemain kejohanan', ['Latihan intensiti tinggi', 'Persediaan pertandingan', 'Teknikal & taktikal mendalam']]],
    extras: [['Personal coaching', '1-ke-1, 2-ke-1 atau 3-ke-1. Pilih coach, lokasi dan masa. Sesi penilaian 60 minit untuk bermula.', 'Minta sesi personal', 'personal'],
             ['Kelas dewasa', 'Untuk pemula dan pemain rekreasi yang mahu teknik betul dan stamina lebih baik.', 'Daftar minat', 'adult'],
             ['Kem cuti sekolah', 'Program intensif semasa cuti: teknik, fizikal dan perlawanan setiap hari.', 'Dapatkan jadual kem', 'holiday']],
    coachT: 'Barisan coach', coachL: 'Pengalaman bermain di peringkat kebangsaan dan antarabangsa, mengajar dalam BM, English dan Bahasa Indonesia.',
    coaches: [['Muhaimin', 'Ketua Jurulatih', 'Bekas pemain perseorangan kebangsaan. Mengetuai hala tuju teknikal akademi.'], ['Alvi', 'Coach', 'Pemain dan coach dari Indonesia.'],
              ['Fiqri', 'Coach', 'Pengalaman melatih di Indonesia dan China.'], ['Zamry', 'Coach', 'Bekas wakil Kuala Lumpur.'], ['Doryn', 'Pengurus Akademi', 'Urus operasi dan komunikasi dengan ibu bapa.']],
    winT: 'Kemenangan pelajar kami', winL: 'Hasil latihan yang konsisten — daripada kejohanan sekolah hingga pertandingan terbuka.',
    wins: [['2026', 'Teo Ming Xuan, 12', 'Juara Perseorangan Lelaki B12, MSSD Gombak'], ['2025', 'Gan Giap Han, 13', 'Juara Perseorangan & Beregu Lelaki, MSSD Kuala Langat'],
           ['2026', 'Dashayni, 13', 'Juara Perseorangan Perempuan B13, Four Seasons (Pusingan 6 & 7); gangsa & naib juara Allianz Junior'], ['2026', 'Aydan Naufal, 6', 'Juara B7 Allstarz; Juara Perseorangan Lelaki B6, Kumpoo K1 Cup Malaysia–China']],
    appT: 'Ibu bapa sentiasa tahu', appL: 'Setiap pelajar mendapat akaun portal ibu bapa. Tiada lagi bertanya di WhatsApp untuk perkara asas.',
    feats: [['🔔', 'Peringatan sebelum sesi', '50 jam sebelum (sempat tukar atau cuti) dan 2 jam sebelum latihan.'], ['📈', 'Progres & laporan bulanan', 'Nota coach, gambar & video latihan, sijil kejohanan.'],
            ['📅', 'Tempah, tukar sesi & cuti sendiri', 'Ikut peraturan notis 48 jam, terus dari telefon.'], ['💳', 'Invois & bayaran', 'Bayar dengan QR atau FPX, resit tersedia serta-merta.'], ['⭐', 'Maklum balas setiap sesi', 'Penilaian anda dibaca oleh coach dan pengurusan.']],
    ntf: [['📅 Sesi Aiman — Ahd 3:00 PTG', 'Tidak dapat hadir? Tukar sebelum Jum 1:00 PTG.'], ['🏸 Latihan jam 3:00 PTG', 'Bawa raket, kasut, air & tuala.'], ['✅ Aiman hadir hari ini', 'Nota coach: footwork semakin baik!'], ['⭐ Bagaimana sesi hari ini?', 'Beri penilaian 1–5 bintang.']],
    stepsT: 'Cara bermula', steps: [['Isi borang trial', 'Pilih lokasi dan masa yang sesuai. Tiada bayaran.'], ['Admin hubungi anda', 'Melalui WhatsApp untuk sahkan tarikh, masa dan kumpulan.'], ['Datang trial 2 jam', 'Coach nilai tahap anak dan cadangkan program.'], ['Pilih pakej & mula', 'Invois dalam app. Slot disahkan selepas bayaran.']],
    intlT: 'Berlatih di Malaysia', intlL: 'Untuk pemain dari luar negara: kem intensif jangka pendek dan program bulanan bersama coach berpengalaman antarabangsa.',
    intlList: ['Kem 1–4 minggu: 2 sesi sehari, fizikal & perlawanan', 'Arahan dalam English, BM, 中文 dan Bahasa Indonesia', 'Bantuan penginapan berdekatan dan pengangkutan ke dewan', 'Laporan prestasi & video analisis di akhir program'],
    intlBox: 'Rancang program anda', intlBoxL: 'Beritahu kami tarikh, umur dan tahap pemain. Kami balas dengan cadangan jadual dan anggaran kos dalam 2 hari bekerja.', intlBtn: 'Hantar pertanyaan',
    faqT: 'Soalan lazim',
    faq: [['Siapa layak untuk trial percuma?', 'Pelajar baharu yang belum pernah berlatih dengan Maxxima. Satu trial kumpulan 2 jam bagi setiap pelajar. Personal coaching tidak termasuk.'],
          ['Anak saya tidak pernah main. Boleh sertai?', 'Boleh. Kelas Foundation dibina untuk pemula. Coach akan letakkan anak dalam kumpulan ikut tahap dan umur.'],
          ['Berapa yuran bulanan?', 'Yuran bergantung pada lokasi, program dan bilangan hari seminggu. Admin akan kongsi pakej yang tepat selepas trial.'],
          ['Apa perlu dibawa?', 'Raket (jika ada), kasut sukan tapak tidak berbekas, air, tuala dan baju tambahan. Sila tiba 10–15 minit awal.'],
          ['Bagaimana jika tidak dapat hadir?', 'Mohon cuti atau tukar sesi dalam app sekurang-kurangnya 48 jam sebelum. Pembatalan lewat biasanya dikira sebagai sesi digunakan.'],
          ['Dewasa boleh sertai?', 'Boleh. Kami ada kelas dewasa dan personal coaching. Pilih "Kelas dewasa" dalam borang.'],
          ['Boleh daftar adik-beradik sekali?', 'Boleh. Tulis nama adik-beradik dalam ruang catatan atau hantar borang berasingan.']],
    formT: 'Mohon trial atau maklumat', formL: 'Isi borang ini. Permintaan anda terus masuk ke sistem admin dan kami akan WhatsApp anda — biasanya pada hari yang sama.',
    sidePts: ['Tiada bayaran untuk trial kumpulan', 'Admin sahkan slot melalui WhatsApp', 'Maklumat anda hanya digunakan untuk urusan akademi'],
    kinds: [['group_trial', 'Trial kumpulan percuma'], ['personal', 'Personal coaching'], ['adult', 'Kelas dewasa'], ['holiday', 'Kem cuti'], ['intl', 'Antarabangsa']],
    fl: { child: 'Nama pelajar', age: 'Umur', gender: 'Jantina', g: ['', 'Lelaki', 'Perempuan'], guardian: 'Nama ibu / bapa / penjaga', guardianAdult: 'Nama anda (jika pelajar sendiri, ulang nama)', phone: 'No. WhatsApp', email: 'E-mel', emailOpt: 'E-mel (pilihan)', venue: 'Lokasi pilihan', venueAny: 'Belum pasti — cadangkan', level: 'Tahap sekarang',
      levels: [['new', 'Baru belajar / tidak pernah main'], ['rally', 'Boleh rally, mahu lebih konsisten'], ['match', 'Sudah main pertandingan'], ['unsure', 'Tidak pasti — minta coach nilai']],
      times: 'Hari & masa sesuai', timesPh: 'cth. Sabtu pagi, atau hari biasa selepas 5 petang', country: 'Negara', dates: 'Tarikh dirancang', datesPh: 'cth. 1–21 Disember 2026', notes: 'Catatan / keadaan kesihatan', notesPh: 'cth. adik-beradik, asma, kecederaan lutut',
      consent: 'Saya setuju maklumat ini digunakan oleh Maxxima Badminton Academy untuk menghubungi saya tentang latihan.', submit: 'Hantar permintaan', sending: 'Menghantar…' },
    errs: { child: 'Isi nama pelajar.', phone: 'Isi no. WhatsApp yang betul (cth. 012-345 6789).', consent: 'Tandakan persetujuan di bawah.', email: 'Isi e-mel untuk pertanyaan antarabangsa.', net: 'Tidak dapat menghantar. Semak internet atau WhatsApp admin.' },
    doneT: 'Permintaan diterima', doneL: 'Admin akan WhatsApp anda untuk sahkan tarikh dan masa. Simpan nombor rujukan ini.', doneWa: 'Hantar juga di WhatsApp', doneNew: 'Hantar borang lain',
    waMsg: (r, f) => `Salam admin Maxxima, saya baru hantar borang (Ruj ${r}). Pelajar: ${f.child_name}${f.child_age ? ', ' + f.child_age + ' thn' : ''}. Lokasi: ${f.venue || '-'}.`,
    footTag: 'Asas yang kukuh. Laluan yang jelas.', footLinks: 'Pautan', footContact: 'Hubungi', portal: 'Portal ibu bapa & coach', tn: 'Kejohanan', terms: 'Terma & syarat', privacy: 'Notis privasi', privLink: 'Baca notis privasi',
    slotPick: (d, t, v) => `Slot dipilih: ${d} ${t}, ${v}`,
  },
  en: {
    nav: ['Programmes', 'Timetable & locations', 'Coaches', 'FAQ'], login: 'Parent login', trialBtn: 'Free trial',
    h1: 'Learn badminton the right way, from the first stroke.',
    sub: 'Group and personal training for ages 5 to adults, at 9 venues around Klang, Setia Alam, Puchong, Cyberjaya, Selayang and Batu Caves.',
    ctaTrial: 'Request a free 2-hour trial', ctaWa: 'WhatsApp us',
    facts: ['Led by a former national player', '9 venues in Selangor', 'Ages 5 to adult', 'BM · English · 中文'],
    hcFree: 'RM0', hcTitle: '2-hour group trial', hcList: ['For new students of every level', 'Coaches place your child in the right group', 'No payment, no commitment', 'Admin confirms the date on WhatsApp'], hcBtn: 'Fill in the form (1 min)',
    findT: 'Find a class near you', findL: 'Choose a venue to see class days and times. Tap any slot to request a trial for it.',
    all: 'All', sessions: n => `${n} classes a week`, open: 'Places available', few: 'Almost full', full: 'Full (waitlist)',
    noClass: 'This venue’s timetable is being updated. Send the form and admin will suggest the best slot.',
    days: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
    pathT: 'One clear pathway', pathL: 'Every student starts at the right level and moves up when ready. Coaches assess monthly and parents see progress in the app.',
    stages: [['Foundation', 'Beginners, age 5+', ['Grip and basic strokes', 'Footwork and coordination', 'Confidence in a group']],
             ['Performance', 'Can already rally', ['More consistent strokes', 'Movement and tactics', 'Guided match practice']],
             ['Elite', 'Tournament players', ['High-intensity training', 'Competition preparation', 'Advanced technique and tactics']]],
    extras: [['Personal coaching', '1-to-1, 2-to-1 or 3-to-1. Choose the coach, venue and time. Start with a 60-minute assessment.', 'Ask for personal coaching', 'personal'],
             ['Adult classes', 'For beginners and social players who want proper technique and better fitness.', 'Register interest', 'adult'],
             ['School holiday camps', 'Intensive holiday programme: technique, fitness and matches every day.', 'Get the camp schedule', 'holiday']],
    coachT: 'Our coaches', coachL: 'National and international playing experience, coaching in English, Malay and Indonesian.',
    coaches: [['Muhaimin', 'Head Coach', 'Former national singles player. Leads the academy’s technical direction.'], ['Alvi', 'Coach', 'Player and coach from Indonesia.'],
              ['Fiqri', 'Coach', 'Coaching experience in Indonesia and China.'], ['Zamry', 'Coach', 'Former Kuala Lumpur state player.'], ['Doryn', 'Academy Manager', 'Runs operations and parent communication.']],
    winT: 'Our students’ wins', winL: 'The result of consistent training, from school championships to open tournaments.',
    wins: [['2026', 'Teo Ming Xuan, 12', 'Boys’ Singles U12 Champion, MSSD Gombak'], ['2025', 'Gan Giap Han, 13', 'Boys’ Singles & Doubles Champion, MSSD Kuala Langat'],
           ['2026', 'Dashayni, 13', 'Girls’ Singles U13 Champion, Four Seasons (Rounds 6 & 7); bronze and runner-up, Allianz Junior'], ['2026', 'Aydan Naufal, 6', 'U7 Champion, Allstarz; Boys’ Singles U6 Champion, Kumpoo K1 Cup Malaysia–China']],
    appT: 'Parents always know', appL: 'Every student gets a parent portal account. No more chasing basic updates on WhatsApp.',
    feats: [['🔔', 'Reminders before each session', '50 hours before (time to reschedule or take leave) and 2 hours before training.'], ['📈', 'Progress & monthly reports', 'Coach notes, training photos & videos, tournament certificates.'],
            ['📅', 'Book, reschedule and request leave yourself', 'With a 48-hour notice rule, straight from your phone.'], ['💳', 'Invoices & payment', 'Pay by QR or FPX, with instant receipts.'], ['⭐', 'Feedback after every session', 'Your rating is read by coaches and management.']],
    ntf: [['📅 Aiman’s session — Sun 3:00 PM', 'Can’t make it? Reschedule before Fri 1:00 PM.'], ['🏸 Training at 3:00 PM', 'Bring racket, shoes, water & towel.'], ['✅ Aiman attended today', 'Coach note: footwork is improving!'], ['⭐ How was today’s session?', 'Rate it 1–5 stars.']],
    stepsT: 'How to start', steps: [['Send the trial form', 'Choose a venue and time. No payment.'], ['Admin contacts you', 'On WhatsApp to confirm the date, time and group.'], ['Come for a 2-hour trial', 'The coach assesses the level and recommends a programme.'], ['Choose a package & start', 'Invoice in the app. Your slot is confirmed after payment.']],
    intlT: 'Train in Malaysia', intlL: 'For overseas players: short intensive camps and monthly programmes with internationally experienced coaches.',
    intlList: ['1–4 week camps: 2 sessions a day, fitness & match play', 'Instruction in English, Malay, Chinese and Indonesian', 'Help with nearby accommodation and transport to the hall', 'Performance report & video analysis at the end'],
    intlBox: 'Plan your programme', intlBoxL: 'Tell us the dates, age and level. We’ll reply with a suggested schedule and cost estimate within 2 working days.', intlBtn: 'Send an enquiry',
    faqT: 'Frequently asked questions',
    faq: [['Who can take the free trial?', 'New students who haven’t trained with Maxxima before. One 2-hour group trial per student. Personal coaching is not included.'],
          ['My child has never played. Can they join?', 'Yes. Foundation classes are built for beginners. Coaches group children by level and age.'],
          ['How much are the monthly fees?', 'Fees depend on the venue, programme and days per week. Admin will share the exact packages after the trial.'],
          ['What should we bring?', 'A racket (if you have one), non-marking sports shoes, water, a towel and a spare shirt. Please arrive 10–15 minutes early.'],
          ['What if we can’t attend?', 'Request leave or reschedule in the app at least 48 hours before. Late cancellations normally count as a used session.'],
          ['Can adults join?', 'Yes. We run adult classes and personal coaching. Choose “Adult classes” in the form.'],
          ['Can siblings register together?', 'Yes. Add the siblings’ names in the notes or send separate forms.']],
    formT: 'Request a trial or information', formL: 'Fill in this form. It goes straight into our admin system and we’ll WhatsApp you, usually the same day.',
    sidePts: ['No payment for the group trial', 'Admin confirms your slot on WhatsApp', 'Your details are only used for academy matters'],
    kinds: [['group_trial', 'Free group trial'], ['personal', 'Personal coaching'], ['adult', 'Adult classes'], ['holiday', 'Holiday camp'], ['intl', 'International']],
    fl: { child: 'Student name', age: 'Age', gender: 'Gender', g: ['', 'Male', 'Female'], guardian: 'Parent / guardian name', guardianAdult: 'Your name (repeat if you are the student)', phone: 'WhatsApp number', email: 'Email', emailOpt: 'Email (optional)', venue: 'Preferred venue', venueAny: 'Not sure — please suggest', level: 'Current level',
      levels: [['new', 'New / never played'], ['rally', 'Can rally, wants more consistency'], ['match', 'Already plays tournaments'], ['unsure', 'Not sure — ask a coach to assess']],
      times: 'Suitable days & times', timesPh: 'e.g. Saturday mornings, or weekdays after 5 pm', country: 'Country', dates: 'Planned dates', datesPh: 'e.g. 1–21 December 2026', notes: 'Notes / health conditions', notesPh: 'e.g. siblings, asthma, knee injury',
      consent: 'I agree that Maxxima Badminton Academy may use these details to contact me about training.', submit: 'Send request', sending: 'Sending…' },
    errs: { child: 'Enter the student’s name.', phone: 'Enter a valid WhatsApp number (e.g. +60 12-345 6789).', consent: 'Tick the consent box below.', email: 'Enter an email for international enquiries.', net: 'Could not send. Check your connection or WhatsApp us.' },
    doneT: 'Request received', doneL: 'Admin will WhatsApp you to confirm the date and time. Keep this reference number.', doneWa: 'Also send on WhatsApp', doneNew: 'Send another form',
    waMsg: (r, f) => `Hi Maxxima admin, I just sent the form (Ref ${r}). Student: ${f.child_name}${f.child_age ? ', ' + f.child_age + ' yrs' : ''}. Venue: ${f.venue || '-'}.`,
    footTag: 'Strong fundamentals. A clear path forward.', footLinks: 'Links', footContact: 'Contact', portal: 'Parent & coach portal', tn: 'Tournaments', terms: 'Terms & conditions', privacy: 'Privacy notice', privLink: 'Read the privacy notice',
    slotPick: (d, t, v) => `Chosen slot: ${d} ${t}, ${v}`,
  },
  zh: {
    nav: ['课程', '时间表与地点', '教练', '常见问题'], login: '家长登录', trialBtn: '免费试课',
    h1: '从第一拍开始，学对的羽球。',
    sub: '为5岁至成人提供小组及私人训练，9个场地遍布巴生、Setia Alam、蒲种、赛城、士拉央及黑风洞。',
    ctaTrial: '申请2小时免费试课', ctaWa: 'WhatsApp 联系我们',
    facts: ['前国家队球员领军', '雪兰莪9个场地', '5岁至成人', 'BM · English · 中文'],
    hcFree: 'RM0', hcTitle: '2小时小组试课', hcList: ['适合所有程度的新学员', '教练按程度安排合适小组', '无需付费，无需承诺', '管理员通过 WhatsApp 确认日期'], hcBtn: '填写表格（1分钟）',
    findT: '寻找附近的课程', findL: '选择场地查看上课日期与时间。点击任何时段即可申请试课。',
    all: '全部', sessions: n => `每周 ${n} 堂`, open: '有名额', few: '名额不多', full: '已满（候补）',
    noClass: '此场地时间表正在更新。请填写表格，管理员会推荐最合适的时段。',
    days: ['周日', '周一', '周二', '周三', '周四', '周五', '周六'],
    pathT: '清晰的进阶路线', pathL: '每位学员从合适的程度开始，准备好就晋级。教练每月评估，家长可在应用中查看进度。',
    stages: [['Foundation 基础班', '初学者，5岁以上', ['握拍与基本击球', '步法与协调', '在小组中建立信心']],
             ['Performance 提升班', '已能对打', ['击球更稳定', '移动与战术', '有指导的比赛练习']],
             ['Elite 精英班', '比赛选手', ['高强度训练', '比赛准备', '深入技术与战术']]],
    extras: [['私人教练', '1对1、2对1或3对1。自选教练、场地和时间。从60分钟评估课开始。', '申请私人课', 'personal'],
             ['成人班', '适合初学者与休闲球友，学习正确技术、提升体能。', '登记兴趣', 'adult'],
             ['学校假期营', '假期密集训练：每天技术、体能与比赛。', '索取训练营时间表', 'holiday']],
    coachT: '教练团队', coachL: '具国家级及国际比赛经验，可用英语、马来语和印尼语授课。',
    coaches: [['Muhaimin', '总教练', '前国家队单打球员，负责学院技术方向。'], ['Alvi', '教练', '来自印尼的球员与教练。'],
              ['Fiqri', '教练', '曾在印尼和中国执教。'], ['Zamry', '教练', '前吉隆坡州代表。'], ['Doryn', '学院经理', '负责运营与家长沟通。']],
    winT: '学员佳绩', winL: '持续训练的成果——从学校比赛到公开赛。',
    wins: [['2026', 'Teo Ming Xuan，12岁', 'MSSD 鹅唛 男单U12 冠军'], ['2025', 'Gan Giap Han，13岁', 'MSSD 瓜拉冷岳 男单及男双冠军'],
           ['2026', 'Dashayni，13岁', 'Four Seasons 女单U13 冠军（第6、7站）；Allianz 青少年赛 铜牌及亚军'], ['2026', 'Aydan Naufal，6岁', 'Allstarz U7 冠军；Kumpoo K1 杯 马中资格赛 男单U6 冠军']],
    appT: '家长随时掌握', appL: '每位学员都有家长门户账户，基本事项无需再在 WhatsApp 追问。',
    feats: [['🔔', '课前提醒', '课前50小时（可换课或请假）及2小时提醒。'], ['📈', '进度与月度报告', '教练笔记、训练照片与视频、比赛证书。'],
            ['📅', '自行预约、换课与请假', '遵守48小时通知规则，手机直接操作。'], ['💳', '发票与付款', '二维码或 FPX 付款，即时收据。'], ['⭐', '每堂课的反馈', '您的评分由教练与管理层阅读。']],
    ntf: [['📅 Aiman 的课程 — 周日 3:00 PM', '无法出席？请在周五 1:00 PM 前换课。'], ['🏸 3:00 PM 训练', '请带球拍、球鞋、水和毛巾。'], ['✅ Aiman 今天已出席', '教练笔记：步法进步了！'], ['⭐ 今天的课怎么样？', '请给1–5星评分。']],
    stepsT: '如何开始', steps: [['填写试课表格', '选择场地和时间，无需付费。'], ['管理员联系您', '通过 WhatsApp 确认日期、时间和小组。'], ['参加2小时试课', '教练评估程度并推荐课程。'], ['选择配套开始训练', '应用内发票，付款后确认名额。']],
    intlT: '来马来西亚训练', intlL: '为海外球员提供短期密集训练营及月度课程，由具国际经验的教练指导。',
    intlList: ['1–4周训练营：每天2堂，体能与比赛', '英语、马来语、中文及印尼语授课', '协助安排附近住宿及往返球场交通', '课程结束提供表现报告与视频分析'],
    intlBox: '规划您的课程', intlBoxL: '告诉我们日期、年龄和程度。我们会在2个工作日内回复建议时间表与费用预估。', intlBtn: '发送询问',
    faqT: '常见问题',
    faq: [['谁可以免费试课？', '从未在 Maxxima 训练过的新学员，每人一次2小时小组试课。私人课不包括在内。'],
          ['孩子从未打过球，可以参加吗？', '可以。基础班专为初学者设计，教练会按程度和年龄分组。'],
          ['每月学费多少？', '学费视场地、课程和每周次数而定。试课后管理员会提供准确配套。'],
          ['需要带什么？', '球拍（如有）、不留痕运动鞋、水、毛巾和备用衣服。请提早10–15分钟到达。'],
          ['无法出席怎么办？', '请至少提前48小时在应用中请假或换课。迟取消通常算作已使用一堂课。'],
          ['成人可以参加吗？', '可以。我们有成人班和私人教练。请在表格中选择“成人班”。'],
          ['兄弟姐妹可以一起报名吗？', '可以。请在备注写上兄弟姐妹姓名，或分别填写表格。']],
    formT: '申请试课或咨询', formL: '填写此表格，资料会直接进入管理系统，我们通常当天通过 WhatsApp 联系您。',
    sidePts: ['小组试课免费', '管理员通过 WhatsApp 确认时段', '您的资料仅用于学院事务'],
    kinds: [['group_trial', '免费小组试课'], ['personal', '私人教练'], ['adult', '成人班'], ['holiday', '假期营'], ['intl', '海外学员']],
    fl: { child: '学员姓名', age: '年龄', gender: '性别', g: ['', '男', '女'], guardian: '家长/监护人姓名', guardianAdult: '您的姓名（如本人报名请重复填写）', phone: 'WhatsApp 号码', email: '电邮', emailOpt: '电邮（可选）', venue: '首选场地', venueAny: '不确定——请推荐', level: '目前程度',
      levels: [['new', '新手/从未打过'], ['rally', '能对打，想更稳定'], ['match', '已参加比赛'], ['unsure', '不确定——请教练评估']],
      times: '合适的日期与时间', timesPh: '例如：周六上午，或平日下午5点后', country: '国家', dates: '计划日期', datesPh: '例如：2026年12月1–21日', notes: '备注/健康状况', notesPh: '例如：兄弟姐妹、哮喘、膝伤',
      consent: '我同意 Maxxima Badminton Academy 使用这些资料就训练事宜联系我。', submit: '发送申请', sending: '发送中…' },
    errs: { child: '请填写学员姓名。', phone: '请填写正确的 WhatsApp 号码。', consent: '请勾选下方同意框。', email: '海外咨询请填写电邮。', net: '无法发送，请检查网络或 WhatsApp 联系我们。' },
    doneT: '申请已收到', doneL: '管理员会通过 WhatsApp 联系您确认日期和时间。请保存此参考号码。', doneWa: '同时通过 WhatsApp 发送', doneNew: '再填写一份',
    waMsg: (r, f) => `您好 Maxxima，我刚提交了表格（参考号 ${r}）。学员：${f.child_name}${f.child_age ? '，' + f.child_age + '岁' : ''}。场地：${f.venue || '-'}。`,
    footTag: '扎实基础，清晰路线。', footLinks: '链接', footContact: '联系', portal: '家长与教练门户', tn: '比赛', terms: '条款与条件', privacy: '隐私声明', privLink: '阅读隐私声明',
    slotPick: (d, t, v) => `已选时段：${d} ${t}，${v}`,
  },
};

/* ---- Kandungan ikut maklumat rasmi akademi (profil 2026) ---- */
Object.assign(T.ms, {
  tag: 'TRAIN. IMPROVE. ACHIEVE.',
  sub: 'Latihan badminton untuk semua tahap — kelas kumpulan dan personal coaching di 9 lokasi sekitar Klang, Setia Alam, Puchong, Cyberjaya, Selayang dan Batu Caves.',
  facts: ['Diketuai bekas pemain kebangsaan', '9 lokasi latihan', 'Foundation · Performance · Elite', 'Kelas kumpulan & personal'],
  hcList: ['Satu sesi kumpulan 2 jam untuk setiap pelajar baharu', 'Tidak perlu beli pas latihan', 'Admin sahkan kelayakan, kumpulan, lokasi & tarikh', 'Tidak termasuk personal coaching'],
  offersT: 'Tawaran semasa', offersL: 'Yuran bergantung pada lokasi, program dan bilangan sesi seminggu — dipaparkan selepas memilih lokasi.',
  offers: [['Pengambilan baharu · November 2026', 'Pelan bulanan', 'Pelan kumpulan ikut bulan kalendar untuk pelajar baharu. Pelajar sedia ada kekal dengan kadar yang telah dipersetujui.', 'Tanya pelan bulanan', 'group_trial'],
           ['Trial kumpulan percuma', 'RM0', 'Satu sesi kumpulan 2 jam bagi setiap pelajar baharu. Tidak perlu beli pas latihan.', 'Mohon trial percuma', 'group_trial'],
           ['Sesi pengenalan personal', 'Berbayar · 60 minit', 'Penilaian 1-ke-1. Latihan personal 1-ke-1, 2-ke-1 atau 3-ke-1 — admin maklumkan coach, court dan jumlah yuran sebelum tempahan.', 'Minta sebut harga', 'personal']],
  pathL: 'Laluan berstruktur: Foundation, kemudian Performance, kemudian Elite. Ibu bapa boleh lihat progres dalam app.',
  stages: [['Foundation', 'Pemula semua umur yang belajar asas', ['Cara pegang raket & pukulan asas yang betul', 'Footwork dan koordinasi', 'Yakin melalui latihan berpandu']],
           ['Performance', 'Pemain yang sedia berkembang melepasi asas', ['Pukulan lebih konsisten', 'Pergerakan dan kesedaran taktikal', 'Latihan perlawanan berpandu']],
           ['Elite', 'Pemain berpengalaman dengan matlamat pertandingan', ['Latihan intensiti lebih tinggi', 'Tabiat & persediaan perlawanan', 'Pembangunan teknikal dan taktikal']]],
  trainT: 'Struktur setiap sesi',
  train: [['Bersedia untuk bergerak', 'Memanaskan badan, koordinasi dan pergerakan.'], ['Belajar teknik', 'Latihan pukulan dan footwork dengan maklum balas coach.'], ['Bina konsistensi', 'Latihan berstruktur dan multi-shuttle.'], ['Guna dalam permainan', 'Permainan berpandu dan kesedaran perlawanan.']],
  coachL: 'Gabungan pengalaman pemain kebangsaan, negeri dan antarabangsa.',
  winL: 'Pencapaian daripada profil akademi 2026.', winNote: 'Progres setiap pemain adalah berbeza.',
  wins: [['2026', 'Teo Ming Xuan, 12', 'Juara Perseorangan Lelaki B12, MSSD Gombak 2026'], ['2025', 'Gan Giap Han, 13', 'Juara Perseorangan & Beregu Lelaki, MSSD Kuala Langat 2025'],
         ['2026', 'Dashayni, 13', 'Juara Perseorangan Perempuan B13, Four Seasons 2026 (Pusingan 6 & 7). Gangsa Perseorangan & naib juara Beregu Perempuan B13, Allianz Junior Badminton Championship 2026'],
         ['2026', 'Aydan Naufal, 6', 'Juara Perseorangan B7, Allstarz Badminton Tournament 2026. Juara Perseorangan Lelaki B6, Kumpoo K1 Cup Malaysia–China Qualifying Tournament, Perak 2026']],
  stepsT: 'Cara tempahan',
  steps: [['Pilih latihan', 'Isi maklumat, program, lokasi dan tarikh.'], ['Hantar permintaan', 'Anda terima nombor rujukan. Tiada bayaran diambil.'], ['Semakan admin', 'Admin semak tarikh, coach, court dan yuran, kemudian hubungi anda di WhatsApp.'], ['Invois & bayaran', 'Admin keluarkan invois. Slot disahkan selepas bayaran penuh disemak.']],
  stepsNote: 'Permintaan yang dihantar belum lagi tempahan yang disahkan.',
  faq: [['Siapa layak untuk trial percuma?', 'Pelajar baharu sahaja — satu sesi kumpulan 2 jam bagi setiap pelajar. Selepas mengisi borang, tekan Hantar di WhatsApp supaya admin dapat sahkan kelayakan dan slot.'],
        ['Apa perlu dibawa?', 'Raket, kasut sukan, air, tuala dan baju-T tambahan. Sila tiba 10–15 minit awal.'],
        ['Bagaimana jika tidak dapat hadir? (Foundation)', 'Hubungi admin sekurang-kurangnya 48 jam sebelum sesi. Pembatalan lewat atau tidak hadir biasanya dikira sebagai sesi digunakan. Latihan personal mempunyai terma berasingan.'],
        ['Berapa lama pas sah?', 'Pelan bulanan meliputi bulan kalendar yang dipilih. Pas 4 sesi 31 hari yang dibeli lebih awal kekal dengan tarikh luput asalnya.'],
        ['Saya pelajar sedia ada — perlu beli pas baharu?', 'Hubungi admin dahulu untuk semak baki sesi dan kadar pembaharuan sebelum membeli pas baharu.'],
        ['Boleh daftar adik-beradik sekali?', 'Boleh. Setiap anak mempunyai pas dan rekod kehadiran sendiri. Tulis nama adik-beradik dalam catatan borang.'],
        ['Dewasa boleh sertai?', 'Dialu-alukan dalam sesi yang bertanda "Semua tahap & umur".'],
        ['Berapa yuran?', 'Yuran bergantung pada lokasi, program dan bilangan sesi seminggu. Yuran personal coaching dimaklumkan oleh admin.']],
  formL: 'Isi borang ini. Permintaan anda terus masuk ke sistem admin dan kami akan hubungi anda di WhatsApp.',
  sidePts: ['Tiada bayaran untuk trial kumpulan', 'Permintaan bukan tempahan yang disahkan — admin sahkan slot di WhatsApp', 'Maklumat anda hanya digunakan untuk urusan akademi'],
  kinds: [['group_trial', 'Trial kumpulan percuma'], ['personal', 'Personal coaching (berbayar)']],
});
Object.assign(T.en, {
  tag: 'TRAIN. IMPROVE. ACHIEVE.',
  sub: 'Badminton coaching for every level — group classes and personal coaching at 9 training locations around Klang, Setia Alam, Puchong, Cyberjaya, Selayang and Batu Caves.',
  facts: ['Led by a former national player', '9 training locations', 'Foundation · Performance · Elite', 'Group & personal coaching'],
  hcList: ['One 2-hour group session per new student', 'No training pass purchase needed', 'Admin confirms eligibility, group, venue & date', 'Does not apply to personal coaching'],
  offersT: 'Current offers', offersL: 'Rates depend on venue, programme and weekly frequency — shown after you choose a location.',
  offers: [['New intake · November 2026', 'Monthly plans', 'Calendar-month group plans for new students. Existing students keep their earlier agreed rates.', 'Ask about monthly plans', 'group_trial'],
           ['Free group trial', 'RM0', 'One 2-hour group session per new student. No training pass purchase needed.', 'Request a free trial', 'group_trial'],
           ['Personal introductory session', 'Paid · 60 min', 'A one-to-one assessment. Personal training 1-to-1, 2-to-1 or 3-to-1 — admin quotes the coach, court and total fee before booking.', 'Ask for a quote', 'personal']],
  pathL: 'A structured pathway: Foundation, then Performance, then Elite. Parents can follow progress in the app.',
  stages: [['Foundation', 'Beginners of all ages learning the fundamentals', ['Correct grip and basic strokes', 'Footwork and coordination', 'Confidence through guided practice']],
           ['Performance', 'Players ready to develop beyond the basics', ['More consistent strokes', 'Movement and tactical awareness', 'Guided match practice']],
           ['Elite', 'Experienced players with competitive goals', ['Higher-intensity training', 'Match habits and preparation', 'Technical and tactical development']]],
  trainT: 'How every session runs',
  train: [['Prepare to move', 'Warm-up, coordination and movement.'], ['Learn the technique', 'Stroke and footwork practice with feedback.'], ['Build consistency', 'Structured drills and multi-shuttle exercises.'], ['Put it into play', 'Guided gameplay and match awareness.']],
  coachL: 'A mix of national, state and international playing experience.',
  winL: 'Achievements from the 2026 academy profile.', winNote: 'Each player’s progress is individual.',
  wins: [['2026', 'Teo Ming Xuan, 12', 'Champion, Boys’ Singles U12, MSSD Gombak 2026'], ['2025', 'Gan Giap Han, 13', 'Boys’ Singles and Boys’ Doubles Champion, MSSD Kuala Langat 2025'],
         ['2026', 'Dashayni, 13', 'Champion, Girls’ Singles U13, Four Seasons 2026 (Rounds 6 & 7). Girls’ Singles U13 bronze and Girls’ Doubles U13 runner-up, Allianz Junior Badminton Championship 2026'],
         ['2026', 'Aydan Naufal, 6', 'Champion, U7 Singles, Allstarz Badminton Tournament 2026. Champion, Boys’ Singles U6, Kumpoo K1 Cup Malaysia–China Qualifying Tournament, Perak 2026']],
  stepsT: 'How booking works',
  steps: [['Choose training', 'Enter your details, programme, location and dates.'], ['Send request', 'You receive a request reference. No payment is taken.'], ['Admin review', 'Admin checks dates, coach, court and fees, then follows up on WhatsApp.'], ['Invoice & payment', 'Admin issues an invoice. The slot is secured after full payment is verified.']],
  stepsNote: 'A submitted request is not a confirmed booking.',
  faq: [['Who can join the free trial?', 'New students only — one 2-hour group session per student. After completing the form, press Send on WhatsApp so admin can confirm eligibility and the slot.'],
        ['What should we bring?', 'A racket, sports shoes, water, a towel and an extra T-shirt. Please arrive 10–15 minutes early.'],
        ['What if we can’t attend? (Foundation)', 'Contact admin at least 48 hours in advance. Later cancellations or no-shows normally count as a used session. Personal training has separate terms.'],
        ['How long is a pass valid?', 'Monthly plans cover the selected calendar month. Earlier 31-day four-session passes keep their stored expiry.'],
        ['I’m an existing student — do I buy a new pass?', 'Contact admin first to verify your remaining sessions and renewal rates before buying a new pass.'],
        ['Can siblings join together?', 'Yes. Each child keeps an individual pass and attendance record. Add sibling names in the form notes.'],
        ['Can adults join?', 'Adults are welcome in sessions marked “All levels & ages”.'],
        ['How much are the fees?', 'Fees depend on the venue, programme and weekly frequency. Personal coaching fees are confirmed by admin.']],
  formL: 'Fill in this form. Your request goes straight to our admin system and we will contact you on WhatsApp.',
  sidePts: ['No payment for the group trial', 'A request is not a confirmed booking — admin confirms the slot on WhatsApp', 'Your details are only used for academy matters'],
  kinds: [['group_trial', 'Free group trial'], ['personal', 'Personal coaching (paid)']],
});
Object.assign(T.zh, {
  tag: 'TRAIN. IMPROVE. ACHIEVE.',
  sub: '适合各水平的羽毛球训练——小组课程与私人教练，9个训练地点遍布巴生、Setia Alam、蒲种、赛城、士拉央及黑风洞。',
  facts: ['前国家队球员领军', '9个训练地点', 'Foundation · Performance · Elite', '小组课与私人课'],
  hcList: ['每位新学员一次2小时小组课', '无需购买训练配套', '管理员确认资格、小组、场地与日期', '不适用于私人教练课'],
  offersT: '当前优惠', offersL: '收费视场地、课程及每周次数而定——选择地点后显示。',
  offers: [['2026年11月新生招收', '月度配套', '新学员按自然月计算的小组配套。现有学员维持原定收费。', '询问月度配套', 'group_trial'],
           ['免费小组试课', 'RM0', '每位新学员一次2小时小组课，无需购买训练配套。', '申请免费试课', 'group_trial'],
           ['私人课体验', '收费 · 60分钟', '一对一评估。私人训练可选一对一、二对一或三对一——预订前管理员会告知教练、场地及总费用。', '索取报价', 'personal']],
  pathL: '清晰的进阶路线：Foundation → Performance → Elite。家长可在 app 中查看进度。',
  stages: [['Foundation 基础班', '各年龄初学者，学习基本功', ['正确握拍与基本击球', '步法与协调', '在指导练习中建立信心']],
           ['Performance 进阶班', '准备超越基础的球员', ['击球更稳定', '移动与战术意识', '指导下的比赛练习']],
           ['Elite 精英班', '有比赛目标的资深球员', ['更高强度训练', '比赛习惯与准备', '技术与战术提升']]],
  trainT: '每节课的结构',
  train: [['热身准备', '热身、协调与移动。'], ['学习技术', '击球与步法练习，教练即时反馈。'], ['建立稳定性', '结构化练习与多球训练。'], ['实战运用', '指导下的对打与比赛意识。']],
  coachL: '结合国家级、州级及国际比赛经验。',
  winL: '摘自学院2026年简介。', winNote: '每位球员的进步因人而异。',
  wins: [['2026', 'Teo Ming Xuan，12岁', 'MSSD 鹅唛 2026 男单U12冠军'], ['2025', 'Gan Giap Han，13岁', 'MSSD 瓜拉冷岳 2025 男单及男双冠军'],
         ['2026', 'Dashayni，13岁', 'Four Seasons 2026（第6及第7轮）女单U13冠军；Allianz Junior Badminton Championship 2026 女单U13铜牌及女双U13亚军'],
         ['2026', 'Aydan Naufal，6岁', 'Allstarz Badminton Tournament 2026 U7单打冠军；Kumpoo K1 Cup 马中资格赛（霹雳 2026）男单U6冠军']],
  stepsT: '预订流程',
  steps: [['选择训练', '填写资料、课程、地点及日期。'], ['提交申请', '您会收到申请编号，不收取任何费用。'], ['管理员审核', '管理员核对日期、教练、场地及费用，并通过 WhatsApp 联系您。'], ['发票与付款', '管理员开出发票，全额付款核实后名额即确认。']],
  stepsNote: '提交的申请并非已确认的预订。',
  faq: [['谁可以参加免费试课？', '仅限新学员——每人一次2小时小组课。填写表格后请在 WhatsApp 按发送，以便管理员确认资格及时段。'],
        ['需要带什么？', '球拍、运动鞋、水、毛巾及替换T恤。请提前10–15分钟到达。'],
        ['无法出席怎么办？（Foundation）', '请至少提前48小时联系管理员。较迟取消或缺席通常算作已使用一节。私人训练另有条款。'],
        ['配套有效期多久？', '月度配套涵盖所选的自然月。之前购买的31天4节配套保持原有到期日。'],
        ['我是现有学员，需要买新配套吗？', '购买前请先联系管理员核对剩余节数及续费价格。'],
        ['兄弟姐妹可以一起报名吗？', '可以。每个孩子都有自己的配套及出席记录。请在表格备注中写上兄弟姐妹的名字。'],
        ['成人可以参加吗？', '欢迎参加标注“所有水平与年龄”的课程。'],
        ['收费多少？', '收费视场地、课程及每周次数而定。私人教练费用由管理员告知。']],
  formL: '请填写此表格。您的申请会直接进入管理系统，我们将通过 WhatsApp 联系您。',
  sidePts: ['小组试课免费', '申请并非已确认的预订——管理员会在 WhatsApp 确认时段', '您的资料仅用于学院事务'],
  kinds: [['group_trial', '免费小组试课'], ['personal', '私人教练（收费）']],
});

/* ---- v46: susunan & teks ikut laman asal akademi ---- */
const OV = {
  ms: { nav: ['Program', 'Lokasi & yuran', 'Coach', 'Trial', 'Tempahan'], bookBtn: 'Tempah kelas', existing: 'Pelajar sedia ada? WhatsApp admin',
    h1: 'Latihan badminton untuk semua tahap.', intake: 'Pengambilan baharu November 2026 kini dibuka — pelan kumpulan bulanan untuk pelajar baharu.',
    trialT: 'Trial kumpulan percuma', trialL: 'RM0 · satu sesi kumpulan 2 jam bagi setiap pelajar baharu. Tidak perlu beli pas latihan. Admin sahkan kelayakan, kumpulan, lokasi, tarikh dan kekosongan.', trialLocs: 'Lokasi trial',
    perT: 'Personal coaching', perL: 'Sesi pengenalan 1-ke-1 selama 60 minit (berbayar) untuk penilaian. Admin maklumkan coach, court dan jumlah yuran sebelum tempahan. Tawaran percuma tidak terpakai untuk personal coaching.',
    perPts: ['1-ke-1', '2-ke-1', '3-ke-1'], perBtn: 'Minta sebut harga personal',
    progT: 'Program', progL: 'Laluan berstruktur: Foundation, kemudian Performance, kemudian Elite. Yuran berbeza ikut lokasi dan program.',
    locT: 'Lokasi, yuran & masa', locL: 'Pilih lokasi untuk lihat masa latihan. Yuran bergantung pada lokasi, program dan bilangan sesi seminggu — admin sahkan sebelum invois. Pelajar sedia ada kekal dengan kadar yang telah dipersetujui. Semua masa dalam waktu Malaysia (GMT+8).',
    formT: 'Mohon trial percuma',
    fl2: { child: 'Nama pelajar / pemain', guardian: 'Nama ibu bapa / untuk dihubungi', age: 'Umur pelajar / pemain', level: 'Pengalaman badminton sekarang *', levels: [['new', 'Baru belajar badminton'], ['rally', 'Ada sedikit pengalaman'], ['match', 'Pemain tetap / pertandingan']],
      venue: 'Lokasi trial pilihan *', venuePick: '— Pilih lokasi —', prog: 'Program diminati *', progRec: 'Sila cadangkan tahap yang sesuai', times: 'Hari / masa pilihan', notes: 'Catatan (pilihan)', notesPh: 'cth. adik-beradik, keadaan kesihatan' },
    errVenue: 'Pilih lokasi trial.' },
  en: { nav: ['Programmes', 'Locations & fees', 'Coaches', 'Free trial', 'Booking'], bookBtn: 'Book a class', existing: 'Existing student? WhatsApp Admin',
    h1: 'Badminton coaching for every level.', intake: 'New intake for November 2026 is open — calendar-month group plans for new students.',
    trialT: 'Free group trial', trialL: 'RM0 · one 2-hour group session per new student. No training pass purchase needed. Admin confirms eligibility, group, venue, date and availability.', trialLocs: 'Trial locations',
    perT: 'Personal coaching', perL: 'A paid 60-minute one-to-one introductory session for assessment. Admin quotes the coach, court and total fee before booking. The free offer does not apply to personal coaching.',
    perPts: ['1-to-1', '2-to-1', '3-to-1'], perBtn: 'Ask for a personal quote',
    progT: 'Programmes', progL: 'A structured pathway: Foundation, then Performance, then Elite. Fees depend on your training location and programme.',
    locT: 'Locations, fees & times', locL: 'Choose a location to see training times. Rates depend on venue, programme and weekly frequency — confirmed by Admin before invoicing. Existing students keep their earlier agreed rates. All times are Malaysia time (GMT+8).',
    formT: 'Request a free trial',
    fl2: { child: 'Student / player name', guardian: 'Parent / contact name', age: 'Student / player age', level: 'Current badminton experience *', levels: [['new', 'New to badminton'], ['rally', 'Some experience'], ['match', 'Regular / competitive player']],
      venue: 'Preferred trial location *', venuePick: '— Choose a location —', prog: 'Programme interest *', progRec: 'Please recommend a suitable level', times: 'Preferred day / time', notes: 'Notes (optional)', notesPh: 'e.g. siblings, health conditions' },
    errVenue: 'Choose a trial location.' },
  zh: { nav: ['课程', '地点与费用', '教练', '免费试课', '预订'], bookBtn: '预订课程', existing: '现有学员？WhatsApp 管理员',
    h1: '适合各水平的羽毛球训练。', intake: '2026年11月新生招收现已开放——为新学员提供按月计算的小组配套。',
    trialT: '免费小组试课', trialL: 'RM0 · 每位新学员一次2小时小组课，无需购买训练配套。管理员确认资格、小组、场地、日期及名额。', trialLocs: '试课地点',
    perT: '私人教练', perL: '收费的60分钟一对一体验课（评估）。预订前管理员会告知教练、场地及总费用。免费优惠不适用于私人教练课。',
    perPts: ['一对一', '二对一', '三对一'], perBtn: '索取私人课报价',
    progT: '课程', progL: '清晰的进阶路线：Foundation → Performance → Elite。费用视训练地点与课程而定。',
    locT: '地点、费用与时间', locL: '选择地点查看训练时间。费用视场地、课程及每周次数而定——开发票前由管理员确认。现有学员维持原定收费。所有时间均为马来西亚时间（GMT+8）。',
    formT: '申请免费试课',
    fl2: { child: '学员 / 球员姓名', guardian: '家长 / 联络人姓名', age: '学员 / 球员年龄', level: '目前羽毛球经验 *', levels: [['new', '羽毛球新手'], ['rally', '有一些经验'], ['match', '常打 / 比赛球员']],
      venue: '首选试课地点 *', venuePick: '— 选择地点 —', prog: '感兴趣的课程 *', progRec: '请推荐合适的级别', times: '首选日期 / 时间', notes: '备注（可选）', notesPh: '例如：兄弟姐妹、健康状况' },
    errVenue: '请选择试课地点。' },
};
for (const k of ['ms', 'en', 'zh']) { Object.assign(T[k], OV[k]); Object.assign(T[k].fl, OV[k].fl2); }
for (const [k, o] of Object.entries({
  ms: { feesT: 'Yuran di lokasi ini', feesNone: 'Yuran untuk lokasi ini dimaklumkan oleh admin selepas permohonan.', feesExisting: 'Pelajar sedia ada kekal dengan kadar yang telah dipersetujui.', noTimes: 'Masa latihan di lokasi ini akan dimaklumkan oleh admin. Mohon trial dan nyatakan hari / masa pilihan anda.' },
  en: { feesT: 'Fees at this location', feesNone: 'Fees for this location are confirmed by Admin after your request.', feesExisting: 'Existing students keep their earlier agreed rates.', noTimes: 'Training times at this location are confirmed by Admin. Request a trial and tell us your preferred day / time.' },
  zh: { feesT: '此地点收费', feesNone: '此地点的收费将在申请后由管理员告知。', feesExisting: '现有学员维持原定收费。', noTimes: '此地点的训练时间将由管理员告知。请申请试课并注明首选日期 / 时间。' },
})) Object.assign(T[k], o);
/* ---- v48: kandungan ikut "Maxxima Landing Page Guide" (16 Nov 2026) ---- */
const G = {
  ms: {
    sub: 'Maxxima menawarkan latihan badminton untuk kanak-kanak, remaja dan dewasa. Mulakan dengan asas, bina konsistensi atau berlatih untuk pertandingan. Ketua Jurulatih Muhaimin mengetuai program teknikal, dan akademi membantu pemain memilih kumpulan yang sesuai dengan pengalaman dan matlamat mereka.',
    stages: [['Foundation', 'Sesuai untuk pemula semua umur', ['Cara pegang raket yang betul', 'Pukulan asas, footwork & koordinasi', 'Latihan berpandu']],
             ['Performance', 'Bina pukulan yang lebih konsisten', ['Pergerakan di gelanggang', 'Kesedaran taktikal', 'Latihan perlawanan berpandu']],
             ['Elite', 'Untuk pemain berpengalaman ke arah pertandingan', ['Latihan teknikal intensiti tinggi', 'Latihan taktikal', 'Persediaan pertandingan']]],
    perT: 'Personal coaching', perL: 'Mohon latihan 1-ke-1, 2-ke-1 atau 3-ke-1. Beritahu admin matlamat anda serta coach, lokasi dan masa pilihan. Admin sahkan kekosongan dan jumlah yuran.',
    perIntroT: 'Sesi pengenalan personal 60 minit (berbayar)', perIntroL: 'Penilaian 1-ke-1 meliputi matlamat, teknik dan pergerakan anda. Coach kenal pasti keutamaan latihan anda. Admin sahkan coach, court dan jumlah yuran sebelum anda membuat keputusan.',
    perBtn: 'Mohon sesi pengenalan personal',
    trialT: 'Trial kumpulan percuma 2 jam', trialL: 'Pelajar baharu boleh memohon satu sesi kumpulan secara percuma (RM0) pada tahap yang sesuai. Pilih lokasi, lengkapkan dan semak borang trial, kemudian tekan Hantar apabila WhatsApp dibuka. Admin sahkan kelayakan, kekosongan, tarikh dan masa. Tidak perlu beli pas untuk memohon trial.',
    locT: 'Lokasi, yuran & jadual mingguan', locL: 'Semua masa dalam waktu Malaysia (MYT). Kadar bulanan di bawah untuk pelajar baharu bagi pengambilan November 2026, mengikut bilangan sesi seminggu. Pas 4 sesi sah selama 31 hari kalendar, termasuk tarikh latihan pertama.',
    legend: 'F = Foundation · P = Performance · E = Elite', allLv: 'semua tahap', schedT: 'Jadual mingguan', perWeek: n => `${n}× seminggu`, nSess: n => `${n} sesi`,
    feeProg: { 'All levels': 'Semua tahap', 'Foundation & Performance': 'Foundation & Performance', 'Elite': 'Elite' },
    locFoot: ['Admin sahkan tarikh, tempat, coach, cuti akademi dan sebarang caj pendaftaran, jersi atau caj tambahan yang berkaitan.', 'Kelas Foundation mungkin berehat pada hujung minggu kelima dan semasa cuti akademi.', 'Pelajar sedia ada kekal dengan kadar yang telah dipersetujui dan boleh minta admin semak pembaharuan.'],
    coachT: 'Barisan coach & pembangunan pemain', coachL: 'Coach kumpulan ditetapkan oleh akademi. Permintaan coach tertakluk kepada kekosongan dan kelulusan.',
    coaches: [['Muhaimin', 'Ketua Jurulatih', 'Bekas pemain perseorangan kebangsaan dan ketua teknikal Maxxima. Fokus pada teknik, footwork dan persediaan pertandingan. Memegang BAM Coaching Level 1, bertanding di Proton-Eon Malaysia Open 2004 dan melatih Leong Jun Hao dari umur sembilan tahun hingga ke peringkat negeri.'],
              ['Alvi', 'Coach', 'Pemain dan coach dari Indonesia yang fokus pada asas, latihan multi-shuttle dan konsistensi. Membantu di Nanda Badminton (2024) dan bekerja bersama Sigit Pamungkas di DG Badminton Club (2025). Perak beregu lelaki GSA Open 2024 dan emas Teluk Pinang Cup 2025.'],
              ['Fiqri', 'Coach', 'Coach dari Lampung yang fokus pada teknik, persediaan fizikal dan disiplin latihan. Pengalaman termasuk Intan (2018), Pratama (2020–2021), Buana (2023–2024) dan Yiguang Badminton Club, Fu’an, China (2026).'],
              ['Zamry', 'Coach', 'Mewakili Kuala Lumpur dari 1987 hingga 1996. Fokus pada kesedaran perlawanan, teknik dan disiplin gelanggang. Separuh akhir beregu lelaki National Circuit di Perlis dan naib juara beregu campuran Kuala Lumpur Closed.'],
              ['Doryn', 'Pengurus Akademi', 'Menyelaras operasi akademi dan komunikasi dengan ibu bapa. Hubungi Maxxima Admin untuk tempahan, bayaran dan perubahan.']],
    trainT: 'Apa yang diliputi dalam sesi kumpulan', train: [['Memanaskan badan', 'Koordinasi dan pergerakan.'], ['Pukulan & footwork', 'Latihan dengan maklum balas coach.'], ['Konsistensi', 'Latihan berstruktur dan multi-shuttle.'], ['Permainan berpandu', 'Gunakan kemahiran dalam permainan.']],
    winT: 'Keputusan pemain terpilih', winL: '',
    wins: [['2026', 'Teo Ming Xuan', 'Juara Perseorangan Lelaki B12, MSSD Gombak 2026.'], ['2025', 'Gan Giap Han', 'Juara perseorangan dan beregu lelaki, MSSD Kuala Langat 2025.'],
           ['2026', 'Dashayni', 'Juara Perseorangan Perempuan B13, Four Seasons 2026, pusingan 6 dan 7. Gangsa Perseorangan Perempuan B13 dan naib juara Beregu Perempuan B13, Allianz Junior Badminton Championship 2026.'],
           ['2026', 'Aydan Naufal', 'Juara perseorangan B7, Allstarz Badminton Tournament 2026, dan juara Perseorangan Lelaki B6, Kumpoo K1 Cup Malaysia–China Qualifying Tournament 2026 di Perak.']],
    stepsT: 'Tempahan & sesi pertama',
    steps: [['Pilih latihan', 'Isi maklumat pemain dan untuk dihubungi. Pilih program, lokasi, pas atau pelan bulanan, dan tarikh. Tambah coach dan masa pilihan untuk personal coaching.'],
            ['Hantar permintaan', 'Simpan nombor rujukan di skrin untuk susulan. Borang tidak mengambil bayaran. Tekan Hantar di WhatsApp supaya admin menerima mesej anda.'],
            ['Tunggu semakan admin', 'Admin semak tarikh, coach, court dan yuran yang tersedia, kemudian hubungi anda di WhatsApp.'],
            ['Bayar selepas terima invois', 'Bayar yuran penuh sebelum latihan. Selepas admin sahkan bayaran, semak tarikh, masa dan lokasi yang disahkan.']],
    stepsNote: 'Permintaan yang dihantar belum lagi tempahan yang disahkan.',
    infoBlocks: [['Pelajar sedia ada & adik-beradik', 'Hubungi admin untuk semak baki sesi, tarikh luput pas dan pembaharuan pada kadar asal anda. Semakan pas dalam talian tidak tersedia buat sementara. Untuk adik-beradik, hantar satu permintaan keluarga — setiap anak mempunyai pas, baki bayaran dan rekod kehadiran sendiri.'],
                 ['Apa perlu dibawa', 'Raket, kasut badminton atau sukan yang sesuai, air minuman, tuala dan baju-T ganti. Tiba 10–15 minit sebelum masa yang disahkan. Maklumkan admin lebih awal jika perlukan bantuan peralatan.']],
    faq: [['Pemula sepenuhnya patut mula di mana?', 'Mulakan dengan Foundation atau mohon trial kumpulan percuma. Beritahu admin umur, pengalaman dan lokasi pilihan supaya pasukan boleh cadangkan kelas yang sesuai.'],
          ['Dewasa boleh sertai?', 'Boleh. Slot bertanda untuk semua umur mengalu-alukan kanak-kanak, remaja dan dewasa. Admin sahkan kumpulan yang sesuai untuk setiap pemain.'],
          ['Siapa layak untuk trial percuma?', 'Setiap pelajar baharu boleh memohon satu sesi kumpulan percuma 2 jam, tertakluk kepada kumpulan yang sesuai dan kekosongan. Sesi pengenalan personal ialah penilaian 60 minit berbayar yang berasingan.'],
          ['Adakah yuran sama di semua lokasi?', 'Yuran bergantung pada lokasi, program dan bilangan sesi seminggu. Lihat jadual yuran setiap lokasi di atas.'],
          ['Apa maksud nombor rujukan?', 'Sistem telah menyimpan permintaan anda. Admin menyemaknya sebelum mengeluarkan invois. Slot anda disahkan selepas admin mengesahkan bayaran penuh.'],
          ['Adakah saya akan terima mesej automatik?', 'Nombor rujukan dipaparkan di skrin. Permintaan WhatsApp memerlukan anda menekan Hantar. Admin akan menghubungi anda secara manual.'],
          ['Bagaimana tukar atau batal kelas Foundation?', 'Hubungi admin sekurang-kurangnya 48 jam sebelum sesi yang disahkan. Pembatalan lewat dan tidak hadir biasanya dikira sebagai sesi digunakan. Pengurusan menyemak kecemasan sebenar dengan dokumen sokongan. Tanya admin tentang terma berasingan untuk latihan personal.'],
          ['Berapa lama pas sah?', 'Pelan bulanan baharu bermula hari pertama hingga hari terakhir bulan kalendar yang dipilih, jadi bilangan sesi boleh berbeza ikut hari latihan. Pas lama kekal dengan tarikh luput yang direkod, termasuk tempoh 31 hari jika berkaitan.']],
    contactT: 'Tempahan & hubungi',
  },
  en: {
    sub: 'Maxxima offers badminton coaching for children, teens and adults. Players can start with the fundamentals, build consistency or train for competition. Head Coach Muhaimin leads the technical programme, and the academy helps players choose a group that fits their experience and goals.',
    stages: [['Foundation', 'Suitable for beginners of all ages', ['Correct grip', 'Basic strokes, footwork and coordination', 'Guided practice']],
             ['Performance', 'Build more consistent strokes', ['Court movement', 'Tactical awareness', 'Guided match practice']],
             ['Elite', 'For experienced players working towards competition', ['Higher-intensity technical training', 'Tactical training', 'Competition preparation']]],
    perT: 'Personal coaching', perL: 'Request 1-to-1, 2-to-1 or 3-to-1 training. Tell Admin your goals and your preferred coach, venue and time. Admin confirms availability and the total fee.',
    perIntroT: 'Paid 60-minute personal introduction', perIntroL: 'A one-to-one assessment covering your goals, technique and movement. The coach identifies your training priorities. Admin confirms the coach, court and total fee before you commit.',
    perBtn: 'Request a personal introduction',
    trialT: 'Free two-hour group trial', trialL: 'New students can request one group session for RM0 at a suitable level. Choose a venue, complete and review the trial form, then press Send when WhatsApp opens. Admin confirms eligibility, availability, date and time. No pass purchase is required to request a trial.',
    locT: 'Locations, fees & weekly timetable', locL: 'All times are Malaysia time (MYT). Monthly rates below are for new students under the November 2026 intake, shown by sessions per week. Four-session passes are valid for 31 calendar days, including the first training date.',
    legend: 'F = Foundation · P = Performance · E = Elite', allLv: 'all levels', schedT: 'Weekly schedule', perWeek: n => `${n}× a week`, nSess: n => `${n} sessions`,
    feeProg: { 'All levels': 'All levels', 'Foundation & Performance': 'Foundation & Performance', 'Elite': 'Elite' },
    locFoot: ['Admin confirms dates, places, coaches, academy breaks and any applicable registration, jersey or additional charges.', 'Foundation classes may pause on fifth weekends and during academy breaks.', 'Existing students retain their earlier agreed rates and can ask Admin to check their renewal.'],
    coachT: 'Coaching team & player development', coachL: 'Group coaches are assigned by the academy. Coach requests are subject to availability and approval.',
    coaches: [['Muhaimin', 'Head Coach', 'Former national singles player and Maxxima’s technical lead. His work focuses on technique, footwork and competition preparation. Holds BAM Coaching Level 1, competed in the 2004 Proton-Eon Malaysia Open and coached Leong Jun Hao from age nine to state-level competition.'],
              ['Alvi', 'Coach', 'Indonesian player and coach who focuses on fundamentals, multi-shuttle drills and consistency. Assisted at Nanda Badminton (2024) and worked with Sigit Pamungkas at DG Badminton Club (2025). Men’s doubles silver at the 2024 GSA Open and gold at the 2025 Teluk Pinang Cup.'],
              ['Fiqri', 'Coach', 'Coach from Lampung who focuses on technique, physical preparation and training discipline. His experience includes Intan (2018), Pratama (2020–2021), Buana (2023–2024) and Yiguang Badminton Club, Fu’an, China (2026).'],
              ['Zamry', 'Coach', 'Represented Kuala Lumpur from 1987 to 1996. Focuses on match awareness, technique and court discipline. Men’s doubles semi-finalist at the National Circuit in Perlis and mixed doubles runner-up at Kuala Lumpur Closed.'],
              ['Doryn', 'Academy Manager', 'Coordinates academy operations and communication with parents. Contact Maxxima Admin for bookings, payments and changes.']],
    trainT: 'What a group session covers', train: [['Warm-up', 'Coordination and movement.'], ['Strokes & footwork', 'Practice with coach feedback.'], ['Consistency', 'Drills and multi-shuttle exercises.'], ['Guided play', 'Apply the skills in play.']],
    winT: 'Selected player results', winL: '',
    wins: [['2026', 'Teo Ming Xuan', 'Boys’ Singles U12 champion, MSSD Gombak 2026.'], ['2025', 'Gan Giap Han', 'Boys’ singles and doubles champion, MSSD Kuala Langat 2025.'],
           ['2026', 'Dashayni', 'Girls’ Singles U13 champion at Four Seasons 2026, rounds 6 and 7. Girls’ Singles U13 bronze and Girls’ Doubles U13 runner-up at the 2026 Allianz Junior Badminton Championship.'],
           ['2026', 'Aydan Naufal', 'U7 singles champion at Allstarz Badminton Tournament 2026 and Boys’ Singles U6 champion at the 2026 Kumpoo K1 Cup Malaysia–China Qualifying Tournament in Perak.']],
    stepsT: 'Booking & first session',
    steps: [['Choose your training', 'Enter player and contact details. Select a programme, venue, pass or monthly plan, and dates. Add coach and time preferences for personal coaching.'],
            ['Submit the request', 'Keep the on-screen reference for follow-up. The form takes no payment. Press Send in WhatsApp so Admin receives the message.'],
            ['Wait for Admin to review', 'Admin checks the available dates, coach, court and fees, and follows up on WhatsApp.'],
            ['Pay after receiving the invoice', 'Pay the full applicable fee before training. After Admin verifies payment, check your confirmed date, time and venue.']],
    stepsNote: 'A submitted request is not a confirmed booking.',
    infoBlocks: [['Current students & siblings', 'Contact Admin to verify your remaining sessions, pass expiry and renewal at your earlier agreed rate. Online pass checks are temporarily unavailable. Submit one family request for siblings — each child keeps an individual pass, payment balance and attendance record.'],
                 ['What to bring', 'Bring a racket, suitable badminton or sports shoes, drinking water, a towel and a spare T-shirt. Arrive 10–15 minutes before your confirmed time. Ask Admin in advance if you need help with equipment.']],
    faq: [['Where should a complete beginner start?', 'Start with Foundation or request a free group trial. Tell Admin your age, experience and preferred venue so the team can recommend a suitable class.'],
          ['Can adults join?', 'Yes. Slots marked for all ages welcome children, teens and adults. Admin confirms the right group for each player.'],
          ['Who is eligible for the free trial?', 'Each new student may request one free two-hour group session, subject to a suitable group and availability. The personal introduction is a separate paid 60-minute assessment.'],
          ['Are fees the same everywhere?', 'Fees depend on venue, programme and weekly frequency. See each location’s fee table above.'],
          ['What does the booking reference mean?', 'The booking system has saved your request. Admin reviews it before issuing the invoice. Your approved slot is secured after Admin verifies the full applicable payment.'],
          ['Will I get a message automatically?', 'Your reference is shown on screen. WhatsApp requests need you to press Send. Admin follows up manually.'],
          ['How do I change or cancel a Foundation class?', 'Contact Admin at least 48 hours before the confirmed session. Late cancellations and no-shows normally count as used sessions. Management reviews genuine emergencies with supporting documents. Ask Admin about the separate terms for personal training.'],
          ['How long is a pass valid?', 'New monthly plans run from the first to the last day of the selected calendar month, so session counts can vary with your regular days. Earlier passes retain their recorded expiry, including the 31-day term where applicable.']],
    contactT: 'Bookings & contact',
  },
  zh: {
    sub: 'Maxxima 为儿童、青少年及成人提供羽毛球训练。球员可以从基本功开始、建立稳定性或为比赛而训练。总教练 Muhaimin 领导技术课程，学院协助球员选择符合其经验与目标的小组。',
    stages: [['Foundation 基础班', '适合各年龄初学者', ['正确握拍', '基本击球、步法与协调', '指导练习']],
             ['Performance 进阶班', '建立更稳定的击球', ['场上移动', '战术意识', '指导下的比赛练习']],
             ['Elite 精英班', '为备战比赛的资深球员而设', ['高强度技术训练', '战术训练', '比赛准备']]],
    perT: '私人教练', perL: '可申请一对一、二对一或三对一训练。告诉管理员您的目标及首选教练、场地和时间。管理员确认名额及总费用。',
    perIntroT: '收费60分钟私人体验课', perIntroL: '一对一评估，涵盖您的目标、技术与移动。教练会找出您的训练重点。在您决定前，管理员会确认教练、场地及总费用。',
    perBtn: '申请私人体验课',
    trialT: '免费2小时小组试课', trialL: '新学员可在合适的级别申请一次免费（RM0）小组课。选择场地，填写并核对试课表格，WhatsApp 打开后按发送。管理员确认资格、名额、日期及时间。申请试课无需购买配套。',
    locT: '地点、费用与每周时间表', locL: '所有时间均为马来西亚时间（MYT）。以下月费适用于2026年11月新生，按每周节数显示。4节配套有效期为31个自然日，包括第一次训练日期。',
    legend: 'F = Foundation · P = Performance · E = Elite', allLv: '所有级别', schedT: '每周时间表', perWeek: n => `每周${n}次`, nSess: n => `${n}节`,
    feeProg: { 'All levels': '所有级别', 'Foundation & Performance': 'Foundation & Performance', 'Elite': 'Elite' },
    locFoot: ['管理员确认日期、名额、教练、学院假期以及任何适用的报名费、球衣或额外费用。', 'Foundation 课程可能在第五个周末及学院假期暂停。', '现有学员维持原定收费，可请管理员核对续费。'],
    coachT: '教练团队与球员培养', coachL: '小组教练由学院安排。指定教练视名额及批准而定。',
    coaches: [['Muhaimin', '总教练', '前国家队单打球员，Maxxima 技术主管。专注技术、步法及比赛准备。持有 BAM 一级教练证书，曾参加2004年 Proton-Eon 马来西亚公开赛，并从九岁起培养 Leong Jun Hao 至州级比赛。'],
              ['Alvi', '教练', '来自印尼的球员兼教练，专注基本功、多球训练及稳定性。曾在 Nanda Badminton（2024）担任助教，并在 DG Badminton Club（2025）与 Sigit Pamungkas 合作。2024年 GSA 公开赛男双银牌，2025年 Teluk Pinang Cup 金牌。'],
              ['Fiqri', '教练', '来自楠榜的教练，专注技术、体能准备与训练纪律。经历包括 Intan（2018）、Pratama（2020–2021）、Buana（2023–2024）及中国福安 Yiguang 羽毛球俱乐部（2026）。'],
              ['Zamry', '教练', '1987至1996年代表吉隆坡。专注比赛意识、技术与场上纪律。曾获玻璃市全国巡回赛男双四强及吉隆坡闭门赛混双亚军。'],
              ['Doryn', '学院经理', '负责学院运营及与家长沟通。预订、付款及更改请联系 Maxxima 管理员。']],
    trainT: '小组课内容', train: [['热身', '协调与移动。'], ['击球与步法', '教练即时反馈。'], ['稳定性', '练习与多球训练。'], ['指导对打', '在比赛中运用技能。']],
    winT: '部分球员成绩', winL: '',
    wins: [['2026', 'Teo Ming Xuan', 'MSSD 鹅唛 2026 男单U12冠军。'], ['2025', 'Gan Giap Han', 'MSSD 瓜拉冷岳 2025 男单及男双冠军。'],
           ['2026', 'Dashayni', 'Four Seasons 2026 第6及第7轮女单U13冠军；2026年 Allianz Junior Badminton Championship 女单U13铜牌及女双U13亚军。'],
           ['2026', 'Aydan Naufal', 'Allstarz Badminton Tournament 2026 U7单打冠军；2026年 Kumpoo K1 Cup 马中资格赛（霹雳）男单U6冠军。']],
    stepsT: '预订与第一节课',
    steps: [['选择训练', '填写球员及联络资料。选择课程、场地、配套或月度计划及日期。私人课可注明教练及时间偏好。'],
            ['提交申请', '保存屏幕上的参考编号以便跟进。表格不收取费用。请在 WhatsApp 按发送，管理员才会收到信息。'],
            ['等待管理员审核', '管理员核对可用日期、教练、场地及费用，并通过 WhatsApp 跟进。'],
            ['收到发票后付款', '训练前付清全部费用。管理员核实付款后，请查看已确认的日期、时间及场地。']],
    stepsNote: '提交的申请并非已确认的预订。',
    infoBlocks: [['现有学员与兄弟姐妹', '请联系管理员核对剩余节数、配套到期日及按原定价格续费。网上配套查询暂时无法使用。兄弟姐妹可提交一份家庭申请——每个孩子保留各自的配套、付款余额及出席记录。'],
                 ['需要带什么', '球拍、合适的羽毛球鞋或运动鞋、饮用水、毛巾及替换T恤。请在确认时间前10–15分钟到达。如需器材协助，请提前告知管理员。']],
    faq: [['完全零基础应从哪里开始？', '从 Foundation 开始或申请免费小组试课。告诉管理员您的年龄、经验及首选场地，团队会推荐合适的课程。'],
          ['成人可以参加吗？', '可以。标注所有年龄的时段欢迎儿童、青少年及成人。管理员会为每位球员确认合适的小组。'],
          ['谁可以参加免费试课？', '每位新学员可申请一次免费2小时小组课，视合适小组及名额而定。私人体验课为另行收费的60分钟评估。'],
          ['各地点收费一样吗？', '收费视场地、课程及每周次数而定。请参阅上方各地点的收费表。'],
          ['参考编号是什么意思？', '系统已保存您的申请。管理员审核后会开出发票。管理员核实全额付款后，您的时段即获确认。'],
          ['我会自动收到信息吗？', '参考编号会显示在屏幕上。WhatsApp 申请需要您按发送。管理员会人工跟进。'],
          ['如何更改或取消 Foundation 课程？', '请在确认课程前至少48小时联系管理员。较迟取消及缺席通常算作已使用一节。管理层会根据证明文件审核真实紧急情况。私人训练另有条款，请询问管理员。'],
          ['配套有效期多久？', '新的月度计划从所选自然月的第一天至最后一天，因此节数可能因固定上课日而不同。之前的配套保留原有到期日，包括适用的31天期限。']],
    contactT: '预订与联络',
  },
};
for (const k of ['ms', 'en', 'zh']) Object.assign(T[k], G[k]);



const L = () => T[LANG];

/* Lokasi sandaran jika jadual sistem belum diisi */
const FALLBACK_VENUES = [['GoTeam Sports Complex', 'Bukit Raja, Klang'], ['Forum SBA', 'Setia Alam'], ['SLK Sport Centre', 'Batu Caves'], ['Ultra Sport Centre', 'Selayang'], ['Abedeen Clubhouse', 'Cyberjaya'],
  ['Arena MXSPD', 'Telok Panglima Garang'], ['Armanee Condominium', 'Damansara Damai'], ['Puchong Sport Centre', 'Puchong'], ["Michael's BA", 'Puchong']].map(([name, area], i) => ({ id: 'fb' + i, name, area }));
const venues = () => (TT?.venues?.length ? TT.venues : FALLBACK_VENUES);
const classesAt = vid => (TT?.classes || []).filter(c => c.venue_id === vid);
/** Slot unik (hari + masa + program) — kelas berganda pada slot sama digabung; status ambil yang paling banyak tempat. */
const slotsAt = vid => { const R = { open: 0, few: 1, full: 2 }, m = new Map();
  for (const c of classesAt(vid)) { const k = `${c.weekday}|${c.start}|${c.end}|${c.programme_id}`, o = m.get(k); if (!o || R[c.seats] < R[o.seats]) m.set(k, c); }
  return [...m.values()].sort((a, b) => String(a.start).localeCompare(String(b.start))); };
const progName = id => (TT?.programmes || []).find(p => p.id === id)?.name || '';

/* ======================= PAPARAN ======================= */
const courtSvg = (fly = true) => `<div class="court" aria-hidden="true"><svg viewBox="0 0 1200 700" preserveAspectRatio="xMidYMid slice">
  <g fill="none" stroke="rgba(255,255,255,.16)" stroke-width="3">
    <rect x="80" y="70" width="1040" height="560"/><line x1="80" y1="112" x2="1120" y2="112"/><line x1="80" y1="588" x2="1120" y2="588"/>
    <line x1="600" y1="40" x2="600" y2="660" stroke="rgba(255,255,255,.4)" stroke-width="5"/>
    <line x1="440" y1="70" x2="440" y2="630"/><line x1="760" y1="70" x2="760" y2="630"/><line x1="140" y1="70" x2="140" y2="630"/><line x1="1060" y1="70" x2="1060" y2="630"/>
    <line x1="80" y1="350" x2="440" y2="350"/><line x1="760" y1="350" x2="1120" y2="350"/></g>
  ${fly ? `<path class="shuttle-path" d="M260 520 Q 600 -40 980 250" fill="none" stroke="rgba(255,207,51,.75)" stroke-width="3" stroke-linecap="round"/>
  <g class="shuttle-ico" transform="translate(980 250) rotate(35)"><path d="M0 0 L-16 -40 L16 -40 Z" fill="#fff" opacity=".95"/><circle cx="0" cy="2" r="9" fill="#FFCF33"/></g>` : ''}</svg></div>`;

const KLANG_COMPETITIVE = {
  ms: {
    title: 'Latihan Kumpulan Kompetitif · Klang',
    intro: 'Untuk pemain yang sudah boleh rally dengan konsisten dan mahu meningkatkan permainan perlawanan atau bersedia untuk kejohanan. Latihan meliputi gerak kaki, penempatan pukulan di bawah tekanan dan taktikal perlawanan.',
    schedule: 'Sesi akan datang', packages: 'Pakej latihan', sessions: 'sesi', valid: 'Kedua-dua pakej sah selama 30 hari.',
    note: 'Jadual mungkin berubah. Admin akan sahkan kekosongan, pilihan latihan seminggu sekali dan sebarang caj sesi percubaan sebelum tempahan.',
    cta: 'Tanya Admin tentang slot atau trial', wa: 'Hai, saya ingin bertanya tentang Latihan Kumpulan Kompetitif di Smash2U Giant Klang.',
  },
  en: {
    title: 'Competitive Group Training · Klang',
    intro: 'For players who can rally consistently and want to improve their match play or prepare for tournaments. Training covers footwork, shot placement under pressure and match tactics.',
    schedule: 'Upcoming sessions', packages: 'Training packages', sessions: 'sessions', valid: 'Both packages are valid for 30 days.',
    note: 'Times may change. Admin will confirm availability, once-a-week options and any trial fee before you book.',
    cta: 'Ask about a spot or trial', wa: 'Hi, I’d like to ask about Competitive Group Training at Smash2U Giant Klang.',
  },
  zh: {
    title: '竞技羽毛球小组训练 · 巴生',
    intro: '适合能够稳定进行多拍对打、希望提升实战表现或备战比赛的球员。训练包括步法、压力下的落点控制和比赛战术。',
    schedule: '近期训练', packages: '训练配套', sessions: '节课', valid: '两种配套的有效期均为30天。',
    note: '训练时间可能调整。预约前，管理员会确认名额、每周一次的训练选项及试课费用（如有）。',
    cta: '咨询名额或试课', wa: '您好，我想了解 Smash2U Giant Klang 的竞技羽毛球小组训练。',
  },
};

const KLANG_DATES = [
  ['2026-12-18', '19:00', '20:30'],
  ['2026-12-19', '15:30', '17:30'],
  ['2026-12-20', '15:30', '17:30'],
  ['2026-12-21', '19:00', '21:00'],
  ['2026-12-22', '19:00', '21:00'],
  ['2026-12-31', '19:00', '21:00'],
];

function klangCompetitiveHtml(now = Date.now()) {
  const t = KLANG_COMPETITIVE[LANG] || KLANG_COMPETITIVE.en;
  const locale = { ms: 'ms-MY', en: 'en-MY', zh: 'zh-MY' }[LANG] || 'en-MY';
  const mx = { timeZone: 'Asia/Kuala_Lumpur' };
  const date = new Intl.DateTimeFormat(locale, { ...mx, weekday: 'short', day: 'numeric', month: 'short' });
  const time = new Intl.DateTimeFormat(locale, { ...mx, hour: 'numeric', minute: '2-digit', ...(LANG === 'en' ? { hour12: true } : {}) });
  const ts = (d, h) => Date.parse(d + 'T' + h + ':00+08:00');
  const upcoming = KLANG_DATES.filter(([d, s]) => ts(d, s) > now);
  return `<article id="competitive-klang" class="week" style="margin-top:24px;scroll-margin-top:90px">
    <div class="week-head"><div><h3>${t.title}</h3><small>Smash2U Sport Hub, Giant Klang</small></div></div>
    <div class="sched"><p>${t.intro}</p></div>
    <div class="${upcoming.length ? 'vinfo' : ''}">
      ${upcoming.length ? `<div class="sched"><h4>${t.schedule} (MYT)</h4><ul>${upcoming.map(([d,s,e]) => `<li><b>${date.format(ts(d,s))}</b><span>${time.formatRange(ts(d,s),ts(d,e))}</span></li>`).join('')}</ul></div>` : ''}
      <div class="fees"><h4>${t.packages}</h4><div class="fg-r"><b>Competitive</b><ul><li><span>12 ${t.sessions}</span><em>RM450</em></li><li><span>20 ${t.sessions}</span><em>RM680</em></li></ul></div><p class="fnote">${t.valid}</p></div>
    </div>
    <div class="sched"><p class="fnote">${t.note}</p><a class="btn btn-n btn-sm" style="margin-top:12px" href="https://wa.me/${WA}?text=${encodeURIComponent(t.wa)}" target="_blank" rel="noopener">${t.cta}</a></div>
  </article>`;
}

function page() {
  const l = L();
  return `
<header class="top"><div class="wrap">
  <a class="brand" href="#"><img src="assets/logo.png" alt=""><span>MAXXIMA</span></a>
  <nav class="nav" aria-label="Utama">${[['program', 0], ['jadual', 1], ['coach', 2], ['trial', 3], ['tempahan', 4]].map(([h, i]) => `<a href="#${h}">${l.nav[i]}</a>`).join('')}</nav>
  <div class="lang" role="group" aria-label="Bahasa">${[['ms', 'BM'], ['en', 'EN'], ['zh', '中文']].map(([k, n]) => `<button data-lang="${k}" aria-pressed="${LANG === k}">${n}</button>`).join('')}</div>
  <a class="login" href="index.html">${l.login}</a>
  <a class="btn btn-n btn-sm" href="#borang" data-track="cta_trial">${l.bookBtn}</a>
</div></header>

<section class="hero">${courtSvg()}<div class="wrap">
  <div><p class="tagline">${l.tag}</p><h1>${l.h1}</h1><p class="sub">${l.sub}</p><p class="intake">${l.intake}</p>
    <div class="ctas"><a class="btn btn-y" href="#borang" data-kind="group_trial" data-track="cta_trial">${l.ctaTrial}</a><a class="btn btn-o" href="https://wa.me/${WA}" target="_blank" rel="noopener" data-track="cta_wa">${l.existing}</a></div>
    <ul class="facts">${l.facts.map(f => `<li>${f}</li>`).join('')}</ul></div>
  <div class="hero-img">${img('training-court.webp', 'Latihan di gelanggang Maxxima')}</div>
</div></section>

<section class="sec" id="trial"><div class="wrap two">
  <div class="tcard"><span class="free">${l.hcFree}</span><h2>${l.trialT}</h2><p class="lead" style="margin:8px 0 14px">${l.trialL}</p>
    <a class="btn btn-y" href="#borang" data-kind="group_trial" data-track="cta_trial">${l.ctaTrial}</a>
    <h3 style="font-size:20px;margin:22px 0 8px">${l.trialLocs}</h3><ul class="locs">${venues().map(v => `<li><b>${esc(v.name)}</b>${v.area ? ' · ' + esc(v.area) : ''}</li>`).join('')}</ul></div>
  <div class="pcard"><h2>${l.perT}</h2><p style="margin:8px 0 14px">${l.perL}</p><div class="ppts">${l.perPts.map(x => `<span>${x}</span>`).join('')}</div><div class="pintro"><b>${l.perIntroT}</b><p>${l.perIntroL}</p></div>
    <a class="btn btn-n" href="#borang" data-kind="personal">${l.perBtn}</a></div>
</div></section>

<section class="sec alt" id="program"><div class="wrap">
  <div class="sec-head"><div><h2>${l.progT}</h2><p class="lead">${l.progL}</p></div></div>
  <div class="path">${l.stages.map(([n, who, pts], i) => `<div class="stage"><span class="no" aria-hidden="true">${i + 1}</span><h3>${n}</h3><div class="who">${who}</div><ul>${pts.map(p => `<li>${p}</li>`).join('')}</ul></div>`).join('')}</div>
  <div class="train-row"><div class="train-img">${img('training-junior.webp', 'Pemain junior berlatih')}</div><div><h3 class="train-t" style="margin-top:0">${l.trainT}</h3>
  <ol class="train">${l.train.map(([b, s]) => `<li><b>${b}</b><span>${s}</span></li>`).join('')}</ol></div></div>
</div></section>

<section class="sec" id="jadual"><div class="wrap">
  <div class="sec-head"><div><h2>${l.locT}</h2><p class="lead">${l.locL}</p></div></div>
  <div class="finder"><div class="venues" role="group" aria-label="${l.nav[1]}">${venues().map(v => { const n = (v.schedule || []).length || slotsAt(v.id).length;
    return `<button class="venue" data-venue="${v.id}" aria-pressed="${VENUE === v.id}"><span><b>${esc(v.name)}</b><small>${esc(v.area || '')}</small></span>${n ? `<span class="n">${n}</span>` : ''}</button>`; }).join('')}</div>
  <div class="week" id="week">${weekHtml()}</div></div>
  <ul class="locfoot">${l.locFoot.map(x => `<li>${x}</li>`).join('')}</ul>
  ${klangCompetitiveHtml()}
</div></section>

<section class="sec alt" id="coach"><div class="wrap">
  <div class="sec-head"><div><h2>${l.coachT}</h2><p class="lead">${l.coachL}</p></div></div>
  <div class="coaches">${l.coaches.map(([n, r, d]) => `<article class="coach"><div class="ph">${n[0]}${img(`coach-${n.toLowerCase()}.webp`, n)}</div><div class="t"><b>${n}</b><small>${r}</small><p>${d}</p></div></article>`).join('')}</div>
</div></section>

<section class="sec"><div class="wrap">
  <div class="sec-head"><div><h2>${l.winT}</h2>${l.winL ? `<p class="lead">${l.winL}</p>` : ''}</div></div>
  <div class="win-imgs">${img('school-team.webp', 'Pemain meraikan pencapaian pasukan')}${img('team-development.webp', 'Pemain junior bersama coach')}</div>
  <div class="wins">${l.wins.map(([y, n, d]) => `<div class="win"><span class="yr">${y}</span><div><b>${n}</b><p>${d}</p></div></div>`).join('')}</div>
  <p class="win-note">${l.winNote}</p>
</div></section>

<section class="sec alt" id="tempahan"><div class="wrap">
  <div class="sec-head"><div><h2>${l.stepsT}</h2></div></div>
  <ol class="steps">${l.steps.map(([b, s]) => `<li><b>${b}</b><span>${s}</span></li>`).join('')}</ol>
  <p class="win-note">${l.stepsNote}</p>
  <div class="infob">${l.infoBlocks.map(([t, d]) => `<div><h3>${t}</h3><p>${d}</p></div>`).join('')}
    <div class="contact"><h3>${l.contactT}</h3><ul><li><a href="#borang">${l.bookBtn}</a></li><li><a href="https://wa.me/${WA}" target="_blank" rel="noopener">WhatsApp Maxxima Admin +60 12-496 5324</a></li><li><a href="mailto:maxxima.academy@gmail.com">maxxima.academy@gmail.com</a></li><li><a href="https://instagram.com/maxximaba" target="_blank" rel="noopener">Instagram @maxximaba</a> · <a href="https://www.tiktok.com/@maxximaba" target="_blank" rel="noopener">TikTok @maxximaba</a></li></ul></div></div>
</div></section>

<section class="sec" id="soalan"><div class="wrap">
  <div class="sec-head"><div><h2>${l.faqT}</h2></div></div>
  <div class="faq">${l.faq.map(([q, a]) => `<details><summary>${q}</summary><p>${a}</p></details>`).join('')}</div>
</div></section>

<section class="sec formsec" id="borang">${courtSvg(false)}<div class="wrap formgrid">
  <div><h2>${l.formT}</h2><p class="lead" style="margin-top:10px">${l.formL}</p><ul class="side-points">${l.sidePts.map(x => `<li>${x}</li>`).join('')}</ul>
    <a class="btn btn-o" style="margin-top:26px" href="https://wa.me/${WA}" target="_blank" rel="noopener" data-track="cta_wa">${l.existing}</a></div>
  <div class="form" id="form">${formHtml()}</div>
</div></section>

<footer><div class="wrap">
  <div><a class="brand" href="#" style="color:#fff"><img src="assets/logo.png" alt=""><span>MAXXIMA</span></a><p style="margin-top:10px">${l.footTag}</p></div>
  <div><b>${l.footLinks}</b><ul><li><a href="index.html">${l.portal}</a></li><li><a href="tournament.html">${l.tn}</a></li><li><a href="privacy.html?lang=${LANG}">${l.privacy}</a></li></ul></div>
  <div><b>${l.footContact}</b><ul><li><a href="https://wa.me/${WA}" data-track="cta_wa">WhatsApp +60 12-496 5324</a></li><li><a href="mailto:maxxima.academy@gmail.com">maxxima.academy@gmail.com</a></li>
    <li><a href="https://instagram.com/maxximaba" target="_blank" rel="noopener">Instagram @maxximaba</a></li><li><a href="https://www.tiktok.com/@maxximaba" target="_blank" rel="noopener">TikTok @maxximaba</a></li></ul></div>
</div><div class="wrap" style="display:block;margin-top:26px;font-size:12.5px;opacity:.7">© ${new Date().getFullYear()} Maxxima Badminton Academy · Malaysia (GMT+8)</div></footer>
<div class="mbar"><a class="btn btn-n" href="#borang" data-track="cta_trial">${l.bookBtn}</a><a class="btn btn-y" href="https://wa.me/${WA}" target="_blank" rel="noopener" data-track="cta_wa">WhatsApp</a></div>`;
}

/** Jadual yuran & jadual mingguan rasmi lokasi (Persediaan → Lokasi → Edit → Laman web). */
const feeLabel = (l, f) => f.freq ? l.perWeek(f.freq) : f.sessions ? l.nSess(f.sessions) : (f.label || '');
const dayRange = (l, d) => { const s = [...d].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)), m = s.map(x => (x + 6) % 7);
  return s.length > 2 && m.every((x, i) => !i || x === m[i - 1] + 1) ? `${l.days[s[0]]}–${l.days[s[s.length - 1]]}` : s.map(x => l.days[x]).join(' & '); };
function feesHtml(v) {
  const l = L(), fs = (v.fees || []).filter(f => f.prog), groups = [...new Set(fs.map(f => f.prog))];
  return `<div class="fees"><h4>${l.feesT}</h4>${v.note ? `<p class="fnote">${esc(v.note)}</p>` : ''}
    ${fs.length ? groups.map(g => `<div class="fg-r"><b>${esc(l.feeProg?.[g] || g)}</b><ul>${fs.filter(f => f.prog === g).map(f => `<li><span>${esc(feeLabel(l, f))}</span><em>${f.price != null ? 'RM' + Number(f.price).toLocaleString('en-MY', { maximumFractionDigits: 2 }) : '—'}</em></li>`).join('')}</ul></div>`).join('') : `<p class="fnote">${l.feesNone}</p>`}</div>`;
}
function schedHtml(v) {
  const l = L(), sc = (v.schedule || []).slice().sort((a, b) => ((a.d[0] + 6) % 7) - ((b.d[0] + 6) % 7) || String(a.s).localeCompare(String(b.s)));
  return `<div class="sched"><h4>${l.schedT}</h4><ul>${sc.map(r => `<li><b>${dayRange(l, r.d)}</b><span>${r.s}–${r.e}</span><em>${r.lv === 'all' ? l.allLv : esc(r.lv || '')}</em>${r.note ? `<small>${esc(r.note)}</small>` : ''}</li>`).join('')}</ul>
    <p class="fnote">${l.legend}</p><a class="btn btn-n btn-sm" href="#borang" data-venue-pick="${v.id}">${l.ctaTrial}</a></div>`;
}
function weekHtml() {
  const l = L(), v = venues().find(x => x.id === VENUE) || venues()[0];
  if (!v) return `<div class="empty-week">${l.noClass}</div>`;
  if ((v.schedule || []).length) return `<div class="week-head"><div><h3>${esc(v.name)}</h3><small style="color:var(--muted)">${esc(v.area || '')}</small></div></div><div class="vinfo">${schedHtml(v)}${feesHtml(v)}</div>`;
  const all = slotsAt(v.id), progs = [...new Set(all.map(c => c.programme_id))];
  const list = all.filter(c => !PROG || c.programme_id === PROG);
  const order = [1, 2, 3, 4, 5, 6, 0];
  return `<div class="week-head"><div><h3>${esc(v.name)}</h3><small style="color:var(--muted)">${esc(v.area || '')}${all.length ? ' · ' + l.sessions(all.length) : ''}</small></div>
    ${progs.length > 1 ? `<div class="progf">${[['', l.all], ...progs.map(p => [p, progName(p)])].map(([k, n]) => `<button data-prog="${k}" aria-pressed="${PROG === k}">${esc(n)}</button>`).join('')}</div>` : ''}</div>
  ${list.length ? `<div class="days">${order.map(d => { const cs = list.filter(c => c.weekday === d);
      return `<div class="day ${cs.length ? '' : 'none'}"><h4>${l.days[d]}</h4><div>${cs.map(c => `<button class="slot ${c.seats}" data-slot="${d}|${c.start}|${c.programme_id}"><b>${c.start}–${c.end}</b><span>${esc(progName(c.programme_id))}</span><i>${l[c.seats]}</i></button>`).join('')}</div></div>`; }).join('')}</div>
    <div class="legend"><span>${l.open}</span><span class="few">${l.few}</span><span class="full">${l.full}</span></div>`
    : `<div class="empty-week">${l.noTimes}<div style="margin-top:14px"><a class="btn btn-n btn-sm" href="#borang" data-venue-pick="${v.id}">${l.ctaTrial}</a></div></div>`}${feesHtml(v)}`;
}

function formHtml() {
  const l = L(), fl = l.fl;
  if (SENT) return `<div class="done"><div style="font-size:44px">🏸</div><h3 style="font-size:32px">${l.doneT}</h3><div class="ref">${esc(SENT.ref)}</div><p style="color:var(--muted);max-width:42ch;margin:0 auto 18px">${l.doneL}</p>
    <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap"><a class="btn btn-y" target="_blank" rel="noopener" href="https://wa.me/${WA}?text=${encodeURIComponent(l.waMsg(SENT.ref, SENT.f))}">${l.doneWa}</a><button class="btn btn-o" data-new>${l.doneNew}</button></div></div>`;
  const adult = KIND === 'adult', intl = KIND === 'intl', vs = venues();
  const v = n => esc(F[n] ?? '');
  return `<div class="kinds" role="group">${l.kinds.map(([k, n]) => `<button type="button" data-k="${k}" aria-pressed="${KIND === k}">${n}</button>`).join('')}</div>
  ${F.slot ? `<p style="font-size:13.5px;background:#e6f2ee;color:var(--court);border-radius:10px;padding:8px 12px;margin-bottom:12px;font-weight:600">${esc(F.slot)}</p>` : ''}
  <form class="fg" novalidate>
    <label class="f full">${fl.child}<input name="child_name" value="${v('child_name')}" autocomplete="off" required></label>
    <label class="f">${fl.age}<input name="child_age" type="number" min="3" max="80" inputmode="numeric" value="${v('child_age')}"></label>
    <label class="f">${fl.level}<select name="experience">${fl.levels.map(([k, n]) => `<option value="${k}" ${F.experience === k ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
    <label class="f full">${fl.guardian}<input name="guardian_name" value="${v('guardian_name')}" autocomplete="name"></label>
    <label class="f">${fl.phone}<input name="phone" type="tel" inputmode="tel" value="${v('phone')}" placeholder="012-345 6789" autocomplete="tel" required></label>
    <label class="f">${fl.emailOpt}<input name="email" type="email" value="${v('email')}" autocomplete="email"></label>
    <label class="f">${fl.venue}<select name="venue_id" required><option value="">${fl.venuePick}</option>${vs.map(x => `<option value="${x.id}" ${F.venue_id === x.id ? 'selected' : ''}>${esc(x.name)}${x.area ? ' — ' + esc(x.area) : ''}</option>`).join('')}</select></label>
    <label class="f">${fl.prog}<select name="programme_id"><option value="">${fl.progRec}</option>${(TT?.programmes || []).filter(p => /foundation|performance|elite/i.test(p.name)).map(p => `<option value="${p.id}" ${F.programme_id === p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label>
    <label class="f full">${fl.times}<input name="pref_times" value="${v('pref_times')}" placeholder="${fl.timesPh}"></label>
    <label class="f full">${fl.notes}<textarea name="notes" placeholder="${fl.notesPh}">${v('notes')}</textarea></label>
    <label class="consent"><input type="checkbox" name="consent" ${F.consent ? 'checked' : ''}> <span>${fl.consent} <a href="privacy.html?lang=${LANG}" target="_blank" rel="noopener">${l.privLink}</a></span></label>
    <div class="err" id="ferr" role="alert"></div>
    <button class="btn btn-n" style="grid-column:1/-1" ${BUSY ? 'disabled' : ''}>${BUSY ? fl.sending : fl.submit}</button>
  </form>`;
}

/* ======================= INTERAKSI ======================= */
const toast = m => { const e = $('#toast'); e.textContent = m; e.classList.add('show'); clearTimeout(e._t); e._t = setTimeout(() => e.classList.remove('show'), 3500); };
const tracked = new Set();
const track = k => { if (demo || tracked.has(k)) return; tracked.add(k); client?.rpc('public_site_track', { p_kind: k }).then(() => {}, () => {}); };
const readForm = () => { const f = $('#form form'); if (!f) return; new FormData(f).forEach((val, k) => { F[k] = val; }); F.consent = f.consent?.checked || false; };
const utm = (() => { try { const q = new URLSearchParams(location.search), o = {}; ['utm_source', 'utm_medium', 'utm_campaign', 'src', 'ref'].forEach(k => { if (q.get(k)) o[k] = q.get(k); }); if (document.referrer) o.referrer = document.referrer.slice(0, 120); return o; } catch { return {}; } })();

function render() {
  document.documentElement.lang = LANG === 'zh' ? 'zh' : LANG;
  $('#app').innerHTML = page(); bind();
}
function rerenderForm() { $('#form').innerHTML = formHtml(); bindForm(); }
function bind() {
  document.querySelectorAll('[data-lang]').forEach(b => b.onclick = () => { readForm(); LANG = b.dataset.lang; try { localStorage.setItem('mx_site_lang', LANG); } catch { /* abaikan */ } render(); });
  document.querySelectorAll('[data-venue]').forEach(b => b.onclick = () => { VENUE = b.dataset.venue; PROG = ''; document.querySelectorAll('[data-venue]').forEach(x => x.setAttribute('aria-pressed', x === b)); $('#week').innerHTML = weekHtml(); bindWeek(); track('venue_view'); });
  document.querySelectorAll('[data-kind]').forEach(a => a.addEventListener('click', () => { readForm(); KIND = a.dataset.kind; SENT = null; rerenderForm(); }));
  document.querySelectorAll('[data-track]').forEach(a => a.addEventListener('click', () => track(a.dataset.track)));
  bindWeek(); bindForm();
}
function bindWeek() {
  document.querySelectorAll('[data-prog]').forEach(b => b.onclick = () => { PROG = b.dataset.prog; $('#week').innerHTML = weekHtml(); bindWeek(); });
  document.querySelectorAll('[data-slot]').forEach(b => b.onclick = () => {
    const [d, tm, pid] = b.dataset.slot.split('|'), v = venues().find(x => x.id === VENUE) || venues()[0];
    readForm(); KIND = 'group_trial'; SENT = null; F.venue_id = v.id; F.programme_id = pid; F.slot = L().slotPick(L().days[d], tm, v.name);
    F.pref_times = `${T.ms.days[d]} ${tm} (${progName(pid)})`; rerenderForm(); track('slot_click');
    $('#borang').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); });
  document.querySelectorAll('[data-venue-pick]').forEach(a => a.addEventListener('click', () => { readForm(); F.venue_id = a.dataset.venuePick; rerenderForm(); }));
}
function bindForm() {
  document.querySelectorAll('[data-k]').forEach(b => b.onclick = () => { readForm(); KIND = b.dataset.k; rerenderForm(); });
  $('#form [data-new]')?.addEventListener('click', () => { SENT = null; Object.keys(F).forEach(k => delete F[k]); rerenderForm(); });
  const f = $('#form form'); if (!f) return;
  f.addEventListener('input', () => track('form_start'), { once: true });
  f.onsubmit = async e => {
    e.preventDefault(); readForm(); const l = L(), err = m => { $('#ferr').textContent = m; };
    if ((F.child_name || '').trim().length < 2) return err(l.errs.child);
    if (!F.venue_id) return err(l.errVenue);
    const ph = String(F.phone || '').replace(/\D/g, ''); if (ph.length < 9 || ph.length > 15) return err(l.errs.phone);
    if (KIND === 'intl' && !/^\S+@\S+\.\S+$/.test(F.email || '')) return err(l.errs.email);
    if (!F.consent) return err(l.errs.consent);
    const vn = venues().find(x => x.id === F.venue_id), real = id => (id && !String(id).startsWith('fb') ? id : null);
    const notes = [F.notes, KIND === 'intl' ? `Negara: ${F.country || '-'} · Tarikh: ${F.dates || '-'}` : '', vn && !real(vn.id) ? `Lokasi: ${vn.name}` : '', F.slot ? `Slot dipilih dari laman: ${F.pref_times}` : ''].filter(Boolean).join('\n');
    const payload = { kind: KIND, child_name: F.child_name.trim(), child_age: F.child_age || null, gender: F.gender || null, guardian_name: F.guardian_name || null, phone: F.phone, email: F.email || null,
      venue_id: real(F.venue_id), programme_id: real(F.programme_id), experience: F.experience || null, pref_times: F.pref_times || null, notes: notes || null, country: F.country || null, lang: LANG, consent: true, utm };
    BUSY = true; rerenderForm();
    try {
      let r;
      if (demo) r = { ok: true, ref: 'MX' + new Date().toISOString().slice(2, 7).replace('-', '') + '-DEMO' };
      else { const { data, error } = await client.rpc('public_lead_submit', { p: payload }); if (error) throw error; r = data; }
      BUSY = false;
      if (!r?.ok) { rerenderForm(); return $('#ferr') && ($('#ferr').textContent = r?.error || l.errs.net); }
      SENT = { ref: r.ref, f: { child_name: payload.child_name, child_age: payload.child_age, venue: vn?.name } }; rerenderForm();
      $('#borang').scrollIntoView({ block: 'start' });
    } catch (ex) { console.warn(ex); BUSY = false; rerenderForm(); $('#ferr').textContent = l.errs.net; }
  };
}

/* ======================= MULA ======================= */
(async () => {
  try { const q = new URLSearchParams(location.search).get('lang') || localStorage.getItem('mx_site_lang'); if (T[q]) LANG = q; else if (/^zh/i.test(navigator.language)) LANG = 'zh'; } catch { /* abaikan */ }
  const k = new URLSearchParams(location.search).get('kind'); if (k && T.ms.kinds.some(x => x[0] === k)) KIND = k;
  render();
  if (location.hash === '#competitive-klang') requestAnimationFrame(() => $('#competitive-klang')?.scrollIntoView({ block: 'start' }));
  // pautan terus ke borang (cth. home.html?kind=group_trial#borang)
  if (location.hash === '#borang' || k) requestAnimationFrame(() => $('#borang')?.scrollIntoView({ block: 'start' }));
  try {
    if (!demo) { const { createClient } = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm'); client = createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_ANON_KEY, { auth: { persistSession: false } }); }
    track('view');
    TT = demo ? demoTT() : (await client.rpc('public_timetable')).data;
    if (TT) { readForm(); VENUE = venues()[0]?.id || null; render(); }
  } catch (e) { console.warn('jadual', e); }
})();

function demoTT() {
  const vs = FALLBACK_VENUES.map((v, i) => ({ ...v, id: 'v' + i, fees: i === 0 ? [{ prog: 'Foundation & Performance', freq: 1, price: 180 }, { prog: 'Foundation & Performance', freq: 2, price: 320 }, { prog: 'Foundation & Performance', freq: 3, price: 450 }, { prog: 'Elite', freq: 1, price: 240 }, { prog: 'Elite', freq: 2, price: 440 }] : [],
    schedule: i === 0 ? [{ d: [3, 5], s: '20:00', e: '22:00', lv: 'F/P' }, { d: [6, 0], s: '09:00', e: '11:00', lv: 'all' }, { d: [6, 0], s: '11:00', e: '13:00', lv: 'F/P' }, { d: [6, 0], s: '16:00', e: '18:00', lv: 'F' }, { d: [6], s: '14:00', e: '16:00', lv: 'E' }]
      : i === 1 ? [{ d: [1, 2, 3, 4, 5], s: '16:00', e: '18:00', lv: 'all' }] : [] })), ps = [{ id: 'p1', name: 'Foundation' }, { id: 'p2', name: 'Performance' }, { id: 'p3', name: 'Elite' }];
  const cl = []; vs.forEach((v, i) => [[6, '09:00', '11:00', 'p1', 'open'], [6, '11:00', '13:00', 'p2', 'few'], [0, '15:00', '17:00', 'p1', 'open'], [3, '17:00', '19:00', 'p2', 'open'], [5, '20:00', '22:00', 'p3', 'full']]
    .slice(0, i === 2 ? 0 : 3 + (i % 3)).forEach(([d, s, e, p, st]) => cl.push({ venue_id: v.id, programme_id: p, weekday: d, start: s, end: e, seats: st })));
  return { venues: vs, programmes: ps, classes: cl, packages: [] };
}
