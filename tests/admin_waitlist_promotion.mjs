import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const admin=readFileSync(new URL('../js/admin/slot-booking.js',import.meta.url),'utf8');
const parent=readFileSync(new URL('../js/parent/portal.js',import.meta.url),'utf8');
const ops=readFileSync(new URL('../js/admin/ops.js',import.meta.url),'utf8');
const migration=readFileSync(new URL('../supabase/migrations/20261214_admin_waitlist_promotion.sql',import.meta.url),'utf8');
const confirmMigration=readFileSync(new URL('../supabase/migrations/20261214_admin_confirm_waitlist_booking.sql',import.meta.url),'utf8');

assert.match(admin,/booking_requests'\)\.filter\(b=>b\.session_id===s\.id && \['new','accepted'\]\.includes\(b\.status\)\)/);
assert.match(admin,/data-action="sb-wait-promote"/);
assert.match(admin,/rpc\('admin_promote_slot_waitlist'/);
assert.match(admin,/promoted=w\.status==='promoted'/);
assert.match(parent,/\['waiting','promoted'\]\.includes\(w\.status\)/);
assert.match(parent,/Tempat ditawarkan/);
assert.match(ops,/b\.source === 'slot_waitlist'/);
assert.match(ops,/rpc\('admin_confirm_slot_waitlist_booking'/);
assert.match(ops,/b\.source !== 'slot_waitlist'/);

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

assert.match(confirmMigration,/public\.is_admin\(\)/);
assert.match(confirmMigration,/for update/i);
assert.match(confirmMigration,/v_booking\.source <> 'slot_waitlist'/);
assert.match(confirmMigration,/v_booking\.status <> 'new'/);
assert.match(confirmMigration,/count\(distinct occupied\.student_id\)/);
assert.match(confirmMigration,/insert into public\.attendance/);
assert.match(confirmMigration,/set status='accepted'/);
assert.match(confirmMigration,/public\.admin_notify_parents/);
assert.match(confirmMigration,/grant execute on function public\.admin_confirm_slot_waitlist_booking/);

console.log('PASS: ordered waitlist promotion, pending request, transactional admin confirmation, capacity lock, notification and attendance booked state');
