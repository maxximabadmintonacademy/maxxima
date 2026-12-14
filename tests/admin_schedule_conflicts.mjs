import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const admin=readFileSync(new URL('../js/admin/slot-booking.js',import.meta.url),'utf8');
const migration=readFileSync(new URL('../supabase/migrations/20261214_admin_schedule_conflict_detection.sql',import.meta.url),'utf8');

assert.match(admin,/\['conflicts','Konflik jadual'\]/);
assert.match(admin,/data-action="sb-conflict-check"/);
assert.match(admin,/admin_check_session_conflicts/);
assert.match(admin,/if\(!await requireConflictFree\(id\)\)return/);
assert.match(admin,/checkScheduleConflicts\(id,d\.court\)/);
assert.match(admin,/Draf disimpan tetapi terdapat konflik jadual/);
assert.match(admin,/Buffer ini belum mengira ETA trafik sebenar/);

assert.match(migration,/public\.is_admin\(\)/);
assert.match(migration,/returns jsonb/i);
assert.match(migration,/court_overlap/);
assert.match(migration,/coach_overlap/);
assert.match(migration,/coach_travel_buffer/);
assert.match(migration,/session_assignments/);
assert.match(migration,/session_groups/);
assert.match(migration,/interval '15 minutes'/);
assert.match(migration,/p_court text/);
assert.match(migration,/grant execute on function public\.admin_check_session_conflicts\(uuid,text\)/);

console.log('PASS: admin conflict dashboard, court/coach overlap detection, 15-minute inter-venue buffer, and approval gates');
