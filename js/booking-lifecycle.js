// Rules for slots explicitly enrolled in the proposed timed booking flow.
// Existing slots must not inherit new cutoffs merely because they have a date.
const HOUR = 3_600_000;
export function bookingLifecycle(slot, at = Date.now()) {
  if (!slot || slot.booking_flow !== 'timed') return null;
  const start = String(slot.session_date || '') + 'T' + String(slot.start_time || '').slice(0,5) + ':00+08:00';
  const starts = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:00\+08:00$/.test(start) ? Date.parse(start) : NaN;
  if (!Number.isFinite(starts) || !Number.isFinite(at)) return { phase:'unverified', canBook:false, canApproveCourt:false };
  const lastCallAt = starts - 72 * HOUR, closesAt = starts - 48 * HOUR;
  const status = slot.status;
  const booked = Number(slot.booked), minimum = Number(slot.min_players);
  const minimumKnown = slot.booked != null && Number.isInteger(booked) && booked >= 0 && Number.isInteger(minimum) && minimum > 0;
  const minimumMet = minimumKnown && booked >= minimum;
  const court = slot.court_booking_status === 'confirmed' && !!String(slot.court || '').trim();
  const phase = status === 'cancelled' ? 'cancelled' : status === 'done' || at >= starts ? 'ended' :
    status === 'draft' ? 'draft' : status !== 'scheduled' ? 'unverified' :
    at < lastCallAt ? 'open' : at < closesAt ? 'last-call' : court ? 'confirmed' : minimumMet ? 'court-review' : 'owner-review';
  return { phase, starts, lastCallAt, closesAt, minimumKnown, minimumMet,
    lastCallKey: phase === 'last-call' && slot.id ? 'last-call:' + slot.id + ':' + starts : null,
    canBook: phase === 'open' || phase === 'last-call', canApproveCourt: phase === 'court-review' };
}
