import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const admin=readFileSync(new URL('../js/admin/slot-booking.js',import.meta.url),'utf8');
const parent=readFileSync(new URL('../js/parent/portal.js',import.meta.url),'utf8');
const migration=readFileSync(new URL('../supabase/migrations/20261214_admin_waitlist_promotion.sql',import.meta.url),'utf8');

assert.match(admin,/booking_requests'\)\.filter\(b=>b\.session_id===s\.id && \['new','accepted'\]\.includes\(b\.status\)\)/);
assert.match(admin,/data-action="sb-wait-promote"/);
assert.match(admin,/rpc\('admin_promote_slot_waitlist'/);
assert.match(admin,/promoted=w\.status==='promoted'/);
assert.match(parent,/\['waiting','promoted'\]\.includes\(w\.status\)/);
assert.match(parent,/Tempat ditawarkan/);

assert.match(migration,/public\.is_admin\(\)/);
assert.match(migration,/for update/i);
assert.match(migration,/w\.status='waiting'/);
assert.match(migration,/Sila tawarkan tempat kepada pelajar paling awal/);
assert.match(migration,/slot_state <> 'open'/);
assert.match(migration,/status in \('new','accepted'\)/);
assert.match(migration,/insert into public\.booking_requests/);
assert.match(migration,/source, notes/);
assert.match(migration,/set status='promoted', promoted_at=now\(\)/);
assert.match(migration,/public\.admin_notify_parents/);
assert.match(migration,/grant execute on function public\.admin_promote_slot_waitlist/);
assert.doesNotMatch(migration,/insert into public\.attendance/i);

console.log('PASS: ordered waitlist promotion, pending booking request, capacity lock, parent notification and no attendance side-effect');
