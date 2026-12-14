import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const portal=readFileSync(new URL('../js/parent/portal.js',import.meta.url),'utf8');
const data=readFileSync(new URL('../js/data.js',import.meta.url),'utf8');
const migration=readFileSync(new URL('../supabase/migrations/20261214_parent_approved_slots_waitlist.sql',import.meta.url),'utf8');

assert.match(portal,/async function loadApprovedSlots\(\)/);
assert.match(portal,/rpc\('parent_approved_slots'/);
assert.match(portal,/function approvedGroupSlots\(\)/);
assert.match(portal,/rpc\('parent_request_approved_slot'/);
assert.match(portal,/p_session:sessionId/);
assert.match(portal,/rpc\('parent_join_slot_waitlist'/);
assert.match(portal,/rpc\('parent_leave_slot_waitlist'/);
assert.match(portal,/slotWaitBox\(k\)/);
assert.match(data,/PARENT_TABLES[\s\S]*slot_waitlist/);

assert.match(migration,/public\.my_role\(\).*parent/);
assert.match(migration,/guardian_id=auth\.uid\(\)/);
assert.match(migration,/slot_state='open'/);
assert.match(migration,/for update/i);
assert.match(migration,/status in \('new','accepted'\)/);
assert.match(migration,/parent_join_slot_waitlist/);
assert.match(migration,/parent_leave_slot_waitlist/);
assert.match(migration,/revoke all on function public\.parent_approved_slots/);
assert.match(migration,/grant execute on function public\.parent_request_approved_slot/);
assert.match(migration,/grant execute on function public\.parent_join_slot_waitlist/);
assert.match(migration,/grant execute on function public\.parent_leave_slot_waitlist/);

console.log('PASS: parent slot discovery, booking request, waitlist join/leave and ownership guards');
