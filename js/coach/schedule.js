const MYT_DAY = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kuala_Lumpur', year: 'numeric', month: '2-digit', day: '2-digit',
});

export function academyDate(now = new Date()) {
  const p = Object.fromEntries(MYT_DAY.formatToParts(now).map(x => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}`;
}

export function sessionInfo(session, cls, date) {
  const start = String(session?.start_time || cls?.start_time || '').slice(0, 5);
  const end = String(session?.end_time || cls?.end_time || '').slice(0, 5);
  const day = session?.session_date || date;
  return {
    day, start, end, venueId: session?.venue_id || cls?.venue_id,
    startAt: Date.parse(`${day}T${start}:00+08:00`),
    endAt: Date.parse(`${day}T${end}:00+08:00`),
  };
}

export function coachRoute(hash, views) {
  try {
    const id = decodeURIComponent(hash.replace(/^#\/?/, '')).split('/')[0];
    return Object.hasOwn(views, id) ? id : 'hari';
  } catch { return 'hari'; }
}
