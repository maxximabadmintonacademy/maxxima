import assert from 'node:assert/strict';
import { coachCanRecord, canReport, eligibleFeedback, validRating, isReviewedSessionRating } from '../js/coach/session-workflow.js';

const groups = [{ category: 'U12', coach_id: 'bob' }, { category: 'U8', coach_id: 'alice' }];
assert.equal(coachCanRecord({ coachId: 'alice', leadId: 'alice', groups, multi: true, category: 'U12' }), false);
assert.equal(coachCanRecord({ coachId: 'bob', leadId: 'alice', groups, multi: true, category: 'U12' }), true);
assert.equal(coachCanRecord({ coachId: 'alice', leadId: 'alice', groups: [], multi: true, category: 'U8' }), true);
assert.equal(coachCanRecord({ coachId: null, leadId: null, groups }), false);
assert.equal(coachCanRecord({ coachId: 'alice', leadId: 'alice', groups, grouped: true, category: '' }), false);
assert.equal(coachCanRecord({ coachId: 'alice', leadId: 'alice', groups, grouped: true, category: 'U12' }), false);
assert.equal(coachCanRecord({ coachId: 'bob', leadId: 'alice', groups, grouped: false }), true);

const session = { session_date: '2026-12-20', status: 'held', end_time: '11:00:00' };
const cls = { start_time: '09:00:00', end_time: '10:00:00' };
const attendance = { status: 'present', session_date: '2026-12-20' };
const after = Date.parse('2026-12-20T03:01:00Z');
assert.equal(canReport(session, cls, attendance, after), true);
assert.equal(canReport(session, cls, attendance, after - 120000), false);
assert.equal(canReport({ ...session, status: 'cancelled' }, cls, attendance, after), false);
for (const status of ['booked', 'absent', 'excused']) assert.equal(canReport(session, cls, { ...attendance, status }, after), false);
const input = { attendance, session, cls, today: '2026-12-20', cutoff: '2026-12-06', duplicate: false, ownsStudent: true, now: after };
assert.equal(eligibleFeedback(input), true);
assert.equal(eligibleFeedback({ ...input, duplicate: true }), false);
assert.equal(eligibleFeedback({ ...input, ownsStudent: false }), false);
assert.equal(eligibleFeedback({ ...input, today: '2026-12-19' }), false);
assert.equal(eligibleFeedback({ ...input, cutoff: '2026-12-21' }), false);
for (const value of [1, '3', 5]) assert.equal(validRating(value), true);
for (const value of [null, '', 0, 1.5, 6, -1]) assert.equal(validRating(value), false);
assert.equal(isReviewedSessionRating({ kind: 'session', status: 'new', rating: 5 }), false);
assert.equal(isReviewedSessionRating({ kind: 'session', status: 'read', rating: 5 }), false);
assert.equal(isReviewedSessionRating({ kind: 'general', status: 'read', rating: 5 }), false);
assert.equal(isReviewedSessionRating({ kind: 'session', status: 'read', rating: 10 }), false);
console.log('Coach assignment, report and rating regressions passed.');

assert.equal(isReviewedSessionRating({ kind:'session', status:'read', owner_publication_status:'approved', owner_published_at:'2026-12-16T11:00:00Z', rating:5 }),true);
