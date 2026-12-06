import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const d = '2099-02-17';
const cls = { id: 'class', active: true, weekday: new Date(d+'T00:00:00').getDay(), programme_id: 'prog', venue_id: 'GoTeam', start_time: '11:00', end_time: '13:00', court: 'OLD' };
const dated = { id: 'session', class_id: cls.id, session_date: d, venue_id: 'Forum SBA', start_time: '09:00', end_time: '11:00', court: 'RC13' };
const own = { id: 'own', guardian_id: 'guardian', full_name: 'Demo Child', programme_id: 'prog', venue_id: 'GoTeam' };
const rec = { session_id: dated.id, student_id: own.id, status: 'booked', category: 'B' };
const db = {
  students: [own, { ...own, id: 'other', guardian_id: 'different', full_name: 'Other Family' }],
  classes: [cls], class_sessions: [dated], class_enrolments: [{ student_id: own.id, class_id: cls.id }],
  attendance: [rec, { ...rec, student_id: 'other', category: 'A' }],
  session_groups: [{ session_id: dated.id, category: 'A', court: 'RC10' }, { session_id: dated.id, category: 'B', court: 'RC11' }],
};
const T = key => db[key] || [];
const esc = v => String(v).replace(/&/g,'&amp;').replace(/</g,'&lt;');
const ACTIONS = {};
let modal;
const context = vm.createContext({
  ACTIONS, INPUTS: {}, S: { profile: { id: 'guardian', full_name: 'Demo Parent' }, t: db, pOpen: [] }, UI: {},
  T, byId: (k, id) => T(k).find(x => x.id === id), progName: () => 'Foundation', venueName: x => x,
  todayISO: () => d, addDays: (date,n) => new Date(Date.parse(date)+n*864e5).toISOString().slice(0,10),
  hm: x => x?.slice(0,5) || '', DAYS: ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'], fmtShort: x => x,
  t: (s,o={}) => s.replace(/\{(\w+)\}/g, (_,k) => o[k] ?? ''), esc, tr: x => x, LABEL: {},
  avatar: () => '', installBanner: () => '', visibleAnns: () => [], ic: () => '', openModal: value => { modal=value; },
});
const source = readFileSync(new URL('../js/parent/portal.js', import.meta.url), 'utf8')
  .replace(/^import .*\n/gm, '').replace(/^export /gm, '');
const { home, schedule, details } = vm.runInContext(source + '\n({home:PV.utama,schedule:PV.jadual,details:sessionDetails})', context);
await ACTIONS['p-change']([own.id, cls.id, d].join('|'));
for (const html of [home(), schedule(), modal.body]) {
  assert.match(html, /09:00–11:00/);
  assert.match(html, /Forum SBA/);
  assert.match(html, /RC11/);
  assert.doesNotMatch(html, /RC10|RC13|Other Family/);
}
// The 30-day schedule legitimately contains later weekly dates at GoTeam.
assert.doesNotMatch(home(), /GoTeam/);
assert.doesNotMatch(modal.body, /GoTeam/);
assert.doesNotMatch(details(d, cls, dated, null).location, /RC/);
assert.doesNotMatch(details(d, cls, { ...dated, status: 'cancelled' }, rec).location, /RC/);
assert.match(details(d, cls, null, null).location, /GoTeam/);
assert.doesNotMatch(details(d, cls, null, null).location, /OLD/);
assert.match(details(d, cls, { ...dated, id: 'single' }, null).location, /RC13/);
assert.match(details(d, cls, { ...dated, start_time: '', end_time: '12:00' }, rec).time, /11:00–12:00/);
db.class_sessions = [{ ...dated, status: 'cancelled' }];
assert.match(schedule(), /Dibatalkan/);
assert.doesNotMatch(home(), /RC11/);
modal = null;
await ACTIONS['p-change']([own.id, cls.id, d].join('|'));
assert.equal(modal, null);
console.log('Parent schedule: Home, Upcoming Sessions, Change / Cancel and edge cases passed');
