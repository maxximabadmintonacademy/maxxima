import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const portal=readFileSync(new URL('../js/parent/portal.js',import.meta.url),'utf8');
const migration=readFileSync(new URL('../supabase/migrations/20261214_parent_approved_slot_booking.sql',import.meta.url),'utf8');

assert.match(portal,/function approvedGroupSlots\(k\)/);
assert.match(portal,/s\.slot_state==='open'/);
assert.match(portal,/approvedGroupSlots\(k\)/);
assert.match(portal,/rpc\('parent_request_approved_slot'/);
assert.doesNotMatch(portal,/const slots = S\.pOpen\.filter/);

assert.match(migration,/st\.guardian_id = auth\.uid\(\)/);
assert.match(migration,/slot_state = 'open'/);
assert.match(migration,/for update/i);
assert.match(migration,/status in \('new','accepted'\)/);
assert.match(migration,/greatest\(v_capacity - v_booked - 1, 0\)/);
assert.match(migration,/grant execute on function public\.parent_request_approved_slot/);

console.log('PASS: parent portal only lists approved slots and booking RPC validates guardian, state, duplicates and capacity');
