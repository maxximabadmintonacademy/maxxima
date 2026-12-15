/* Isolated preview packaging; never use for the production deployment. */
import { cpSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
const out = resolve(process.argv[2] || '');
if (!process.argv[2] || out === process.cwd() || !out.endsWith('/dist')) throw Error('Use a separate dist directory.');
rmSync(out,{recursive:true,force:true});
mkdirSync(out,{recursive:true});
for (const file of ['index.html','js','css','assets']) cpSync(file,resolve(out,file),{recursive:true});
cpSync('tests/preview/client.mjs',resolve(out,'js/private-fixture.js'));
const edit=(p,f)=>{const name=resolve(out,p);const src=readFileSync(name,'utf8');const updated=f(src);if(src===updated)throw Error('Missing preview patch: '+p);writeFileSync(name,updated);};
writeFileSync(resolve(out,'js/config.js'),"export const CONFIG={SUPABASE_URL:'https://fixture.invalid',SUPABASE_ANON_KEY:'synthetic-only',PREVIEW_READ_ONLY:true};\n");
edit('js/data.js',s=>s.replace('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm','./private-fixture.js'));
edit('index.html',s=>s.replace(/<link rel="(?:preconnect|manifest)"[^>]*>\n|<link href="https:\/\/fonts.googleapis.com[^>]*>\n/g,'').replace('<meta charset="UTF-8">','<meta charset="UTF-8"><meta http-equiv="Content-Security-Policy" content="default-src \'self\'; connect-src \'none\'; style-src \'self\' \'unsafe-inline\'; script-src \'self\' \'unsafe-inline\'; img-src \'self\' data: blob:; object-src \'none\'; form-action \'none\'; base-uri \'none\'">'));
edit('js/main.js',s=>s.replace("'Pratonton baca sahaja · Rekod Maxxima tidak diubah'","'Private preview · Data rekaan dalam peranti ini sahaja'").replace('  const demo = S.mode',`  if (CONFIG.SUPABASE_ANON_KEY === 'synthetic-only') {
    authCard(\`
      <h1>Maxxima Portal Preview</h1>
      <p class="hint">Data rekaan sahaja. Jangan masukkan maklumat sebenar.</p>
      <div class="stack">
        <button class="btn primary" type="button" data-fixture="parent">Portal Ibu Bapa / Student</button>
        <button class="btn primary" type="button" data-fixture="coach">Portal Coach</button>
        <button class="btn" type="button" data-fixture="admin">Admin · Data ujian</button>
        <label><input type="checkbox" id="fixtureNew"> Uji onboarding akaun baharu / Test onboarding</label>
      </div><div class="auth-err" id="authErr"></div>\`);
    root().querySelectorAll('[data-fixture]').forEach(b=>b.onclick=async()=>{
      root().querySelectorAll('button').forEach(x=>x.disabled=true);
      try {
        const fresh=$('#fixtureNew').checked && b.dataset.fixture!=='admin';
        await signIn(b.dataset.fixture + (fresh ? '-new' : '') + '@demo.invalid','synthetic-only');
        location.hash='';
        await enter();
      } catch(err) {
        if ($('#authErr')) $('#authErr').textContent=friendlyError(err);
        root().querySelectorAll('button').forEach(x=>x.disabled=false);
      }
    });
    return;
  }
  const demo = S.mode`).replace("CONFIG.PREVIEW_READ_ONLY && !['parent', 'coach'].includes(p.role)","CONFIG.PREVIEW_READ_ONLY && CONFIG.SUPABASE_ANON_KEY !== 'synthetic-only' && !['parent', 'coach'].includes(p.role)").replace("if (p.role !== 'official') try { await expirePackages(); }","if (p.role !== 'official' && !CONFIG.PREVIEW_READ_ONLY) try { await expirePackages(); }"));
edit('js/onboarding.js',s=>s.replace("import { S, rpc, ensurePush }", "import { CONFIG } from './config.js';\nimport { S, rpc, ensurePush }").replace('const maySkipInstall = () =>','const fixture = () => CONFIG.SUPABASE_ANON_KEY === \'synthetic-only\';\nconst maySkipInstall = () => fixture() ||').replace('const maySkipNotif = () =>','const maySkipNotif = () => fixture() ||').replace("isIOS() && !standalone() ?","isIOS() && !standalone() && !fixture() ?").replace("const body = P === 'denied'","const body = fixture() ? \`<div class=\"hint\">Private preview: no push notifications are sent.</div><button type=\"button\" class=\"btn\" data-ob=\"notif-na\">\${t('Saya faham — teruskan tanpa notifikasi')}</button>\` : P === 'denied'".replaceAll('\\\`','`').replace('\\${','${')));

// Exclude bank details and real payment destinations from the synthetic host.
for (const qr of ['qr-maybank.png','qr-tng.png']) rmSync(resolve(out,'assets',qr),{force:true});
edit('js/invoice.js',s=>s.replaceAll('5142-0866-3231','[synthetic]'));
edit('js/parent/portal.js',s=>s.replaceAll('5142-0866-3231','[synthetic]').replace(/('p-pay':[^=]+=>\s*\{)/, "$1 toast('Payments are disabled in this private preview.'); return;"));
edit('js/media.js',s=>s.replace("  if (!path) return '';\n  if (DEMO.has(path))", "  if (!path) return '';\n  if (CONFIG.SUPABASE_ANON_KEY === 'synthetic-only') return 'assets/logo.png';\n  if (DEMO.has(path))"));
