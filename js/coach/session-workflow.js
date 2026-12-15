import { sessionInfo } from './schedule.js';

export function coachCanRecord({ coachId, leadId, groups = [], grouped, multi, category }) {
  if (!coachId) return false;
  if (multi) return (groups.find(g => g.category === category)?.coach_id || leadId) === coachId;
  if (grouped) return Boolean(category) && groups.find(g => g.category === category)?.coach_id === coachId;
  return leadId === coachId || groups.some(g => g.coach_id === coachId);
}

export function canReport(session, cls, attendance, now = Date.now()) {
  return Boolean(session && session.status !== 'cancelled' && ['present', 'late'].includes(attendance?.status)
    && sessionInfo(session, cls, session.session_date).endAt <= now);
}

export function eligibleFeedback({ attendance, session, cls, today, cutoff, duplicate, ownsStudent, now = Date.now() }) {
  return ownsStudent && !duplicate && Boolean(attendance?.session_date)
    && attendance.session_date >= cutoff && attendance.session_date <= today
    && canReport(session, cls, attendance, now);
}

export function validRating(value) {
  const n = Number(value);
  return Number.isInteger(n) && n >= 1 && n <= 5;
}

// The existing Admin Feedback UI changes status to "read" explicitly.
// This is a display filter; the database must enforce who may read feedback.
export function isReviewedSessionRating(row) {
  return row?.kind === 'session' && row.owner_publication_status === 'approved' && !!row.owner_published_at && validRating(row.rating);
}
