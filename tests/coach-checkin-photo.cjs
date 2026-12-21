// Node-only regression test using synthetic coach/session data, no network.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
process.env.TZ = 'Asia/Kuala_Lumpur';
const source = fs.readFileSync(process.argv[2] || path.join(__dirname, '../js/coach/v26.js'), 'utf8');
const action = source.slice(source.indexOf('const fmtT ='), source.indexOf('/* ---------- Tidak dapat hadir'));
const calls = [];
let cfg, form, controls, observe, onHide, stops = 0, denyCamera = false;
let now = new Date('2026-12-21T16:05:00').getTime();
const callsMedia = [];
class Clock extends Date { static now() { return now; } }
class TestFile { constructor(parts, name, opts) { this.name = name; this.type = opts.type; this.size = parts[0].size; } }
const control = () => ({ hidden: true, disabled: false, style: {}, handlers: {}, addEventListener(name, fn) { this.handlers[name] = fn; }, click() { return this.handlers.click(); } });
const ctx = {
  ACTIONS: {}, Date: Clock, File: TestFile, S: {mode: 'supabase', t: {}},
  MutationObserver: class { constructor(cb) { observe = cb; } observe() {} disconnect() {} },
  window: {addEventListener: (_, cb) => { onHide = cb; }, removeEventListener() {}},
  navigator: {geolocation: {getCurrentPosition: (ok, deny) => deny()}, mediaDevices: {getUserMedia: async opts => {
    callsMedia.push(opts);
    if (denyCamera) throw {name:'NotAllowedError'};
    return {getTracks: () => [{stop() { stops++; }}]};
  }}},
  document: {getElementById: () => null, createElement: () => ({getContext: () => ({drawImage(){}}), toBlob: cb => cb({size:300})})}, T: () => [],
  me: () => ({id: 'coach',full_name: 'Synthetic Coach'}),
  byId: (t, id) => ({class_sessions: {status:'scheduled', class_id:'class', session_date:'2026-12-21', venue_id:'venue', start_time:'16:00', end_time:'18:00'}, classes: {id:'class', programme_id:'prog', venue_id:'venue', start_time:'16:00', end_time:'18:00'}, venues:{name:'Synthetic venue'}, programmes:{name:'Foundation'}}[t]),
  esc: String, hm: String, todayISO: () => '2026-12-21', toast: () => {}, app: {render(){}},
  openModal: next => {
    cfg = next;
    controls = {camera: control(), capture: control(), video: {hidden:true, videoWidth:1280, videoHeight:720, play: async()=>{}}, 'photo-status': {textContent:''}};
    controls.camera.disabled = false;
    form = {isConnected:true, parentElement:{}, querySelector: sel => controls[sel.slice('[data-checkin-'.length,-1)]};
    return form;
  },
  uploadMedia: async (bucket, staff, file, opts) => { calls.push({bucket,staff,file,opts}); return 'test.jpg'; },
  rpc: async (name,payload) => {calls.push({name,payload}); return {late_min:0};}
};
vm.runInNewContext(action.replace(/^export /gm, ''), ctx);
(async()=>{
  await ctx.ACTIONS['c-checkin']('session|in');
  assert.match(cfg.body,/Buka kamera/);
  assert.doesNotMatch(cfg.body,/type="file"|galeri/i);
  const fields = {ok:'1',note:'Ujian GPS tidak dibenarkan'};
  await assert.rejects(cfg.onSubmit({...fields, photo_gallery:{size:1}}),/diperlukan untuk check in/);
  denyCamera = true;
  await controls.camera.click();
  assert.match(controls['photo-status'].textContent,/Akses kamera tidak dibenarkan/);
  assert.equal(controls.camera.disabled,false);
  denyCamera = false;
  await controls.camera.click();
  assert.equal(callsMedia.at(-1).audio,false);
  assert.equal(callsMedia.at(-1).video.facingMode.ideal,'environment');
  assert.equal(controls.capture.hidden,false);
  await controls.capture.click();
  assert.equal(stops,1);
  assert.match(controls['photo-status'].textContent,/Gambar diambil/);
  await assert.rejects(cfg.onSubmit({...fields,ok:''}),/pengesahan persediaan/);
  await assert.rejects(cfg.onSubmit({...fields,note:''}),/Lokasi tidak dibenarkan/);
  assert.equal(calls.length,0);
  await cfg.onSubmit({...fields});
  assert.equal(calls[0].file.name,'checkin-camera.jpg');
  assert.equal(calls[0].opts.maxMB,5);
  assert.equal(calls[1].name,'coach_check_in');
  assert.equal(calls[1].payload.p_photo,'test.jpg');
  assert.equal(calls[1].payload.p_lat,null);

  now = new Date('2026-12-21T15:30:00').getTime();
  await assert.rejects(cfg.onSubmit({...fields}),/dibuka 20 minit sebelum sesi/);
  assert.equal(calls.length,2);
  await controls.camera.click();
  form.isConnected = false; observe();
  assert.equal(stops,2);
  assert.equal(controls.video.srcObject,null);

  now = new Date('2026-12-21T18:05:00').getTime();
  await ctx.ACTIONS['c-checkin']('session|out');
  await controls.camera.click(); onHide();
  assert.equal(stops,3);
  await cfg.onSubmit({});
  assert.equal(calls.at(-1).payload.p_kind,'out');
  assert.equal(calls.at(-1).payload.p_photo,null);
  assert.equal(calls.length,3);
  console.log('PASS: direct camera only, permission recovery, stream cleanup, SOP/GPS/time and optional checkout photo');
})().catch(err=>{console.error(err);process.exitCode=1;});
