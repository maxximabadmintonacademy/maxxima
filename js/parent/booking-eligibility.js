import { bookingLifecycle } from '../booking-lifecycle.js';
// Pure checks for the booking UI. Counts and slot status are advisory snapshots;
// the database remains authoritative when reserving or approving a seat.
function isoParts(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(value + 'T00:00:00Z');
  return Number.isFinite(+date) && date.toISOString().slice(0, 10) === value
    ? value.split('-').map(Number) : null;
}
export function ageOn(birth, date) {
  const b = isoParts(birth), d = isoParts(date);
  if (!b || !d || birth > date) return null;
  return d[0] - b[0] - Number(d[1] < b[1] || (d[1] === b[1] && d[2] < b[2]));
}
export function ageCategory(birth, date, groups) {
  const age = ageOn(birth, date);
  if (age == null || !Array.isArray(groups)) return null;
  const matches = groups.filter(g => typeof g?.code === 'string' && g.code.trim() &&
    g.min != null && g.max != null && g.min !== '' && g.max !== '' &&
    Number.isInteger(Number(g.min)) && Number.isInteger(Number(g.max)) &&
    age >= Number(g.min) && age <= Number(g.max));
  return matches.length === 1 ? matches[0].code : null;
}
function count(value) {
  if (!(typeof value === 'number' || (typeof value === 'string' && /^\d+$/.test(value)))) return null;
  const n = Number(value);
  return Number.isSafeInteger(n) && n >= 0 ? n : null;
}
export function remainingSeats(capacity, booked) {
  const max = count(capacity), n = count(booked);
  return max > 0 && n != null ? Math.max(max - n, 0) : null;
}
export function groupSlotState({ slot, birth, groups, now = Date.now(), alreadyBooked = false, fixed = false }) {
  if (!slot) return 'missing';
  if (alreadyBooked) return 'booked';
  if (fixed) return 'fixed';
  const startTime = typeof slot.start_time === 'string' && /^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(slot.start_time)
    ? slot.start_time.slice(0, 5) : null;
  if (!isoParts(slot.session_date) || !startTime) return 'missing';
  const lifecycle = bookingLifecycle(slot, now);
  if (lifecycle && !lifecycle.canBook) return 'closed';
  if (slot.status === 'cancelled' || slot.booking_open === false ||
    Date.parse(slot.session_date + 'T' + startTime + ':00+08:00') <= now) return 'closed';
  const categories = slot.categories;
  if (Array.isArray(categories) && categories.length) {
    const category = ageCategory(birth, slot.session_date, groups);
    if (!category) return 'age_unknown';
    if (!categories.includes(category)) return 'age_review';
  }
  const seats = remainingSeats(slot.capacity, slot.booked);
  if (seats == null) return 'capacity_unknown';
  return seats === 0 ? 'full' : 'open';
}
