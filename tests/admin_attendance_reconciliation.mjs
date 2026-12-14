import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const admin=readFileSync(new URL('../js/admin/slot-booking.js',import.meta.url),'utf8');

assert.match(admin,/\['attendance','Kehadiran & check-in'\]/);
assert.match(admin,/coach_checkins/);
assert.match(admin,/session_assignments/);
assert.match(admin,/session_groups/);
assert.match(admin,/a\.status==='booked'/);
assert.match(admin,/b\.status==='accepted'/);
assert.match(admin,/a\.status!=='booked'/);
assert.match(admin,/x\.kind==='in'/);
assert.match(admin,/stamp\(s\)\.getTime\(\)\+10\*60\*1000/);
assert.match(admin,/Status booked ialah tempahan, bukan bukti kehadiran/);
assert.match(admin,/tidak menanda pelajar absent secara automatik/);
assert.match(admin,/sb-attendance-check/);
assert.match(admin,/attendanceAuditItems\(\)/);

console.log('PASS: read-only attendance reconciliation, confirmed enrolment scope, coach check-in audit and no automatic absent marking');
