// Node-only regression test using synthetic coach/session data, no network.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
process.env.TZ = 'Asia/Kuala_Lumpur';
const source = fs.readFileSync(process.argv[2] || path.join(__dirname, '../js/coach/v26.js'), 'utf8');
const action = source.slice(source.indexOf('const fmtT ='), source.indexOf('/* ---------- Tidak dapat hadir'));
const calls = [];
const photo = (name, type = 'image/jpeg') => ({ name, type, size: 300 });
const control = () => ({
  files: [], handlers: {},
  addEventListener(name, fn) { this.handlers[name] = fn; },
  set value(v) { if (v === '') this.files = []; },
  choose(file) { this.files = file ? [file] : []; this.handlers.change(); },
});
let cfg, camera, gallery, status, now = Date.parse('2026-12-21T08:05:00Z');
class Clock extends Date { static now() { return now; } }
const ctx = {
  ACTIONS: {}, Date: Clock, S: {mode: 'supabase', t: {}},
  navigator: {geolocation: {getCurrentPosition: (ok, deny) => deny()}},
  document: {getElementById: () => null}, T: () => [],
  me: () => ({id: 'coach',full_name: 'Synthetic Coach'}),
  byId: (t, id) => ({class_sessions: {status:'scheduled', class_id:'class', session_date:'2026-12-21', venue_id:'venue', start_time:'16:00', end_time:'18:00'}, classes: {id:'class', programme_id:'prog', venue_id:'venue', start_time:'16:00', end_time:'18:00'}, venues:{name:'Synthetic venue'}, programmes:{name:'Foundation'}}[t]),
  esc: String, hm: String, todayISO: () => '2026-12-21', toast: () => {}, app: {render(){}},
  openModal: next => { cfg=next; camera=control(); gallery=control(); status={textContent:''}; return {querySelectorAll:()=>[camera,gallery],querySelector:()=>status}; },
  uploadMedia: async (bucket, staff, file, opts) => { calls.push({bucket,staff,file,opts}); return 'test.jpg'; },
  rpc: async (name,payload) => {calls.push({name,payload}); return {late_min:0};}
};
vm.runInNewContext(action.replace(/^export /gm, ''), ctx);
(async()=>{
  await ctx.ACTIONS['c-checkin']('session|in');
  assert.match(cfg.body,/name="photo_camera" accept="image\/\*" capture="environment"/);
  assert.match(cfg.body,/name="photo_gallery" accept="image\/\*">/);
  assert.match(cfg.body,/Pilih gambar dari galeri/);
  const fields=()=>({photo_camera:camera.files[0],photo_gallery:gallery.files[0],ok:'1',note:'Ujian GPS tidak dibenarkan'});
  await assert.rejects(cfg.onSubmit(fields()),/diperlukan untuk check in/);
  camera.choose(photo('camera.jpg'));
  assert.equal(status.textContent,'Gambar dipilih: camera.jpg');
  gallery.choose(photo('gallery.jpg'));
  assert.equal(camera.files.length,0);
  assert.equal(status.textContent,'Gambar dipilih: gallery.jpg');
  await assert.rejects(cfg.onSubmit({...fields(),ok:''}),/pengesahan persediaan/);
  await assert.rejects(cfg.onSubmit({...fields(),note:''}),/Lokasi tidak dibenarkan/);
  assert.equal(calls.length,0);
  await cfg.onSubmit(fields());
  assert.equal(calls[0].file.name,'gallery.jpg');
  assert.equal(calls[0].opts.maxMB,5);
  assert.equal(calls[1].name,'coach_check_in');
  assert.equal(calls[1].payload.p_photo,'test.jpg');
  assert.equal(calls[1].payload.p_lat,null);

  gallery.choose(photo('not-image.txt','text/plain'));
  await assert.rejects(cfg.onSubmit(fields()),/Pilih fail gambar sahaja/);
  camera.choose(photo('new-camera.jpg'));
  assert.equal(gallery.files.length,0);
  now = Date.parse('2026-12-21T07:30:00Z');
  await assert.rejects(cfg.onSubmit(fields()),/dibuka 20 minit sebelum sesi/);
  assert.equal(calls.length,2);

  now = Date.parse('2026-12-21T10:05:00Z');
  await ctx.ACTIONS['c-checkin']('session|out');
  await cfg.onSubmit({});
  assert.equal(calls.at(-1).payload.p_kind,'out');
  assert.equal(calls.at(-1).payload.p_photo,null);
  assert.equal(calls.length,3);
  console.log('PASS: separate pickers, last selection, photo validation, SOP/GPS/time checks and optional checkout photo');
})().catch(err=>{console.error(err);process.exitCode=1;});
