import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const admin=readFileSync(new URL('../js/admin/slot-booking.js',import.meta.url),'utf8');
const data=readFileSync(new URL('../js/data.js',import.meta.url),'utf8');
const migration=readFileSync(new URL('../supabase/migrations/20261214_slot_notification_approval_queue.sql',import.meta.url),'utf8');

assert.match(admin,/\['notifications','Notifikasi'\]/);
assert.match(admin,/data-action="sb-notif-draft"/);
assert.match(admin,/data-action="sb-notif-send"/);
assert.match(admin,/data-action="sb-notif-cancel"/);
assert.match(admin,/student_ids:students,status:'draft'/);
assert.match(admin,/rpc\('admin_send_slot_notification'/);
assert.match(data,/slot_notification_queue/);

assert.match(migration,/enable row level security/i);
assert.match(migration,/create policy slot_notification_queue_admin_all/i);
assert.match(migration,/public\.is_admin\(\)/);
assert.match(migration,/for update/i);
assert.match(migration,/status <> 'draft'/);
assert.match(migration,/public\.admin_notify_parents/);
assert.match(migration,/status='sent'/);
assert.match(migration,/revoke all on function public\.admin_send_slot_notification/);
assert.match(migration,/grant execute on function public\.admin_send_slot_notification/);

console.log('PASS: admin notification drafts, RLS, explicit approval and transactional in-app send');
