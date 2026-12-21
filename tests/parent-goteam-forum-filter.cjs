const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const source = fs.readFileSync(process.argv[2] || path.join(__dirname, '../js/parent/slots.js'), 'utf8');
const venues = { gt: 'GoTeam Sports Complex', forum: 'Forum SBA', slk: 'SLK Sport Centre' };
const list = [
  { id: 'goteam-25', venue: venues.gt, venue_id: 'gt', programme_id: 'f', date: '2026-12-25' },
  { id: 'forum-26', venue: venues.forum, venue_id: 'forum', programme_id: 'f', date: '2026-12-26' },
  { id: 'slk-26', venue: venues.slk, venue_id: 'slk', programme_id: 'f', date: '2026-12-26' },
  { id: 'wrong-age', venue: venues.forum, venue_id: 'forum', programme_id: 'f', date: '2026-12-26', age: 'no' },
  { id: 'wrong-programme', venue: venues.forum, venue_id: 'forum', programme_id: 'e', date: '2026-12-26' },
  { id: 'booked-elsewhere', venue: 'Other court', programme_id: 'e', date: '2026-12-28', student: 'a' },
];
const S = { pSlots: list }, UI = {}, INPUTS = {};
let prefs = [{ student_id: 'a', venue_id: 'forum' }, { student_id: 'a', venue_id: 'forum' }, { student_id: 'c', venue_id: 'forum' }, { student_id: 'f', venue_id: 'forum' }];
const locals = {
  T: name => name === 'student_programmes' ? prefs : [], byId: (_, id) => venues[id] ? { name: venues[id] } : null,
  S, UI, INPUTS, ensure: () => true, kidProgs: () => new Set(['f']),
  kidState: (x, k) => ({ status: x.student === k.id ? 'booked' : null, age: x.age || 'ok' }),
  kidVenue: k => venues[k.lastVenue || k.venue_id], venueName: id => venues[id],
  rules: () => ({ close_hours: 48 }), t: s => s, tr: s => s, esc: s => s || '',
  kShort: () => 'Player', dayLbl: d => d, card: x => '<test-card>' + x.id + '</test-card>',
  render: () => {},
};
const start = source.indexOf('export function slotTab(k)');
const end = source.indexOf("INPUTS['sl-v'] =", start);
const handler = source.slice(end).split('\n')[0];
const renderTab = new Function(...Object.keys(locals), source.slice(start, end).replace('export function', 'function') + handler + '\nreturn slotTab;')(...Object.values(locals));
const cards = html => [...html.matchAll(/<test-card>(.*?)<\/test-card>/g)].map(m => m[1]);
const a = { id: 'a', venue_id: 'gt' };
const b = { id: 'b', venue_id: 'slk' };
assert.deepEqual(cards(renderTab(a)), ['goteam-25', 'forum-26', 'booked-elsewhere']);
assert.match(renderTab(a), /value="__profile_venues__" selected/);
assert.deepEqual(cards(renderTab(b)), ['slk-26']);
assert.deepEqual(cards(renderTab({ id: 'd', venue_id: 'gt', lastVenue: 'forum' })), ['goteam-25']);
assert.deepEqual(cards(renderTab({ id: 'f', venue_id: 'slk' })), ['forum-26', 'slk-26']);
prefs = prefs.filter(p => p.student_id !== 'f');
assert.deepEqual(cards(renderTab({ id: 'f', venue_id: 'slk' })), ['slk-26']);
renderTab(a);
INPUTS['sl-v'](venues.forum);
assert.deepEqual(cards(renderTab(a)), ['forum-26', 'booked-elsewhere']);
INPUTS['sl-v']('');
assert.deepEqual(cards(renderTab(a)), ['goteam-25', 'forum-26', 'slk-26', 'booked-elsewhere']);
assert.deepEqual(cards(renderTab(b)), ['slk-26']);
S.pSlots = list.filter(x => x.venue !== venues.gt);
assert.deepEqual(cards(renderTab({ id: 'c', venue_id: 'gt' })), ['forum-26']);
S.pSlots = list.filter(x => x.venue !== venues.forum && x.venue !== venues.gt);
assert.deepEqual(cards(renderTab({ id: 'e', venue_id: 'gt' })), ['slk-26']);
// Live parent_slots RPC sends venue names without venue_id (unlike demo slots).
S.pSlots = list.map(({ venue_id, ...row }) => row);
const liveKid = { id: 'live', venue_id: 'gt' };
prefs.push({ student_id: 'live', venue_id: 'forum' });
assert.deepEqual(cards(renderTab(liveKid)), ['goteam-25', 'forum-26']);
INPUTS['sl-v'](venues.forum);
assert.deepEqual(cards(renderTab(liveKid)), ['forum-26']);
console.log('Parent venue filter: all regression assertions passed.');
