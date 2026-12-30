// Edge Function "push" — hantar notifikasi push (Web Push) ke telefon walaupun app ditutup.
// Dipanggil automatik oleh pangkalan data setiap kali notifikasi baharu dicipta (trigger notification_push).
// GET  ?action=key  → { publicKey }  (kunci awam VAPID untuk app melanggan)
// POST { id }       → hantar notifikasi itu kepada semua peranti pengguna (sekali sahaja)
// Kunci VAPID dijana sendiri kali pertama dan disimpan dalam jadual app_secrets (tidak boleh dibaca pengguna).
// TETAPAN: Supabase > Edge Functions > Deploy new function > nama "push" > tampal fail ini > MATIKAN "Verify JWT".
import webpush from 'npm:web-push@3.6.7';
import { createClient } from 'npm:@supabase/supabase-js@2';

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS' };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });

let KEYS: { pub: string; priv: string } | null = null;
async function keys() {
  if (KEYS) return KEYS;
  const read = async () => { const { data } = await sb.from('app_secrets').select('key, value').in('key', ['vapid_public', 'vapid_private']);
    const m = Object.fromEntries((data || []).map((r: { key: string; value: string }) => [r.key, r.value])); return m.vapid_public && m.vapid_private ? { pub: m.vapid_public, priv: m.vapid_private } : null; };
  let k = await read();
  if (!k) {
    const g = webpush.generateVAPIDKeys();
    // ignoreDuplicates: jika dua panggilan serentak, kunci pertama dikekalkan
    await sb.from('app_secrets').upsert([{ key: 'vapid_public', value: g.publicKey }, { key: 'vapid_private', value: g.privateKey }], { onConflict: 'key', ignoreDuplicates: true });
    k = await read();
  }
  if (!k) throw new Error('Gagal menyediakan kunci VAPID (semak jadual app_secrets — jalankan SQL 29).');
  KEYS = k; return k;
}


// Panggilan kejohanan (1st/2nd/last call, "bersedia") → telefon pemain yang melanggan dengan no. rujukan
const SITE = 'https://maxximabadmintonacademy.github.io/maxxima/';
const STAGE: Record<number, string> = { 0: '⏳ Bersedia — perlawanan anda tidak lama lagi', 1: '🏸 1st Call', 2: '📣 2nd Call', 3: '🚨 LAST CALL' };
async function tnPush(callId: string, k: { pub: string; priv: string }) {
  if (!callId) return { error: 'call_id diperlukan' };
  const { data: c } = await sb.from('tournament_calls').update({ pushed_at: new Date().toISOString() }).eq('id', callId).is('pushed_at', null).select('id, stage, court, msg, match_id, tournament_id').maybeSingle();
  if (!c || c.stage > 3) return { skipped: true };
  const [{ data: m }, { data: t }] = await Promise.all([
    sb.from('tournament_matches').select('entry_a, entry_b').eq('id', c.match_id).maybeSingle(),
    sb.from('tournaments').select('slug, name, wo_min').eq('id', c.tournament_id).maybeSingle()]);
  const ids = [m?.entry_a, m?.entry_b].filter(Boolean);
  if (!ids.length) return { sent: 0 };
  const { data: subs } = await sb.from('tn_push_subs').select('endpoint, p256dh, auth').in('entry_id', ids);
  if (!subs?.length) return { sent: 0 };
  webpush.setVapidDetails('mailto:maxxima.academy@gmail.com', k.pub, k.priv);
  const title = c.stage === 0 ? STAGE[0] : `${STAGE[c.stage]} — Court ${c.court}`;
  const body = c.stage === 0 ? `${c.msg}. Sila berada berhampiran court.` : `${c.msg}. Sila ke Court ${c.court} SEKARANG.${c.stage === 3 ? ` Tidak hadir dalam ${t?.wo_min ?? 10} minit selepas panggilan pertama = walkover.` : ''}`;
  const payload = JSON.stringify({ id: c.id, title, body, link: `${SITE}live.html?t=${t?.slug}#saya`, tag: 'tn-' + c.match_id, call: true });
  let sent = 0;
  await Promise.all(subs.map(async (s: { endpoint: string; p256dh: string; auth: string }) => {
    try { await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 60 * 20, urgency: 'high' }); sent++;
      await sb.from('tn_push_subs').update({ last_ok_at: new Date().toISOString() }).eq('endpoint', s.endpoint);
    } catch (e) { const code = (e as { statusCode?: number }).statusCode; if (code === 404 || code === 410) await sb.from('tn_push_subs').delete().eq('endpoint', s.endpoint); else console.error('tn push gagal', code, (e as Error).message); }
  }));
  return { sent };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const k = await keys();
    if (req.method === 'GET') return json({ publicKey: k.pub });
    const body = await req.json().catch(() => ({}));
    if (body.action === 'key') return json({ publicKey: k.pub });
    if (body.action === 'tn') return json(await tnPush(body.call_id, k));
    const id = body.id || body.record?.id;
    if (!id) return json({ error: 'id diperlukan' }, 400);
    // "Tuntut" notifikasi supaya hanya dihantar sekali
    const { data: n } = await sb.from('notifications').update({ pushed_at: new Date().toISOString() }).eq('id', id).is('pushed_at', null).select('id, user_id, kind, title, body, link').maybeSingle();
    if (!n) return json({ skipped: true });
    const { data: subs } = await sb.from('push_subscriptions').select('endpoint, p256dh, auth').eq('user_id', n.user_id);
    if (!subs?.length) return json({ sent: 0 });
    webpush.setVapidDetails('mailto:maxxima.academy@gmail.com', k.pub, k.priv);
    const payload = JSON.stringify({ id: n.id, title: n.title || 'Maxxima', body: n.body || '', link: n.link || '', tag: n.kind || 'maxxima' });
    let sent = 0;
    await Promise.all(subs.map(async (s: { endpoint: string; p256dh: string; auth: string }) => {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 60 * 60 * 24, urgency: 'high' });
        sent++; await sb.from('push_subscriptions').update({ last_ok_at: new Date().toISOString() }).eq('endpoint', s.endpoint);
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) await sb.from('push_subscriptions').delete().eq('endpoint', s.endpoint);   // langganan tamat
        else console.error('push gagal', code, (e as Error).message);
      }
    }));
    return json({ sent });
  } catch (e) {
    console.error(e); return json({ error: (e as Error).message }, 500);
  }
});

