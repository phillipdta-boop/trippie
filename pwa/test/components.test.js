// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { banner } from '../js/components.js';

const alert = (over) => ({ id: 'a', title: 'Track work', text: 'Buses replace trains', severity: 'high', url: 'https://transportnsw.info/x', ...over });
const render = (html) => { const d = document.createElement('div'); d.innerHTML = html; return d; };

describe('banner', () => {
  it('keeps https links to the alert details', () => {
    expect(render(banner([alert()])).querySelector('a').getAttribute('href')).toBe('https://transportnsw.info/x');
  });
  it('drops a link that is not http(s), so a javascript: URL cannot run', () => {
    expect(render(banner([alert({ url: 'javascript:alert(1)' })])).querySelector('a')).toBeNull();
  });
  it('escapes severity so it cannot break out of the attribute', () => {
    const d = render(banner([alert({ severity: '"><img src=x onerror=alert(1)>' })]));
    expect(d.querySelector('img')).toBeNull();
  });
});

describe('tripRow (compact saved-trip banner on home)', async () => {
  const { tripRow } = await import('../js/components.js');
  const soon = new Date(Date.now() + 4.4 * 60000).toISOString();
  const S = (id, name) => ({ id, name, modes: ['train'] });
  const trip = { id: 't1', name: 'Home <b>to</b> work', from: S('A', 'Strathfield'), to: S('B', 'Wynyard') };
  const journey = {
    id: 'j1', changes: 0, delayMin: 0, cancelled: false,
    depart: { id: 'A', name: 'Strathfield', planned: soon, platform: '4' },
    arrive: { id: 'B', name: 'Wynyard', planned: soon },
    legs: [{ mode: 'train', line: 'T9', from: { planned: soon }, to: { planned: soon }, path: [] }],
  };
  it('one tappable row: name, line, countdown, time, platform; links to the trip', () => {
    const d = render(tripRow({ trip, journeys: [journey], alerts: [] }));
    const a = d.querySelector('a.trow');
    expect(a.getAttribute('href')).toBe('#/trip/A/B');
    expect(a.textContent).toContain('Home <b>to</b> work');
    expect(d.querySelector('b')).toBeNull();
    expect(a.querySelector('.pill').textContent).toBe('T9');
    expect(a.querySelector('.trow-count').textContent).toMatch(/^4\s+mins$/);
    expect(a.textContent).toContain('Platform 4');
  });
  it('a disruption shows as a small marker, not the full banner', () => {
    const d = render(tripRow({ trip, journeys: [journey], alerts: [{ id: 'x', title: 'Trackwork', text: 'long text', severity: 'high' }] }));
    expect(d.querySelector('[data-alert]')).not.toBeNull();
    expect(d.textContent).not.toContain('long text');
  });
  it('loading and empty states', () => {
    expect(render(tripRow({ trip, journeys: null, alerts: [] })).textContent).toContain('Loading');
    expect(render(tripRow({ trip, journeys: [], alerts: [] })).textContent).toContain('No services');
  });
});

describe('departureRow (trip screen, TripView-style)', async () => {
  const { departureRow } = await import('../js/components.js');
  const NOW = Date.parse('2026-12-03T09:40:00+11:00');
  const at = (hhmm) => new Date(`2026-12-03T${hhmm}:00+11:00`).toISOString();
  const leg = (line, mode = 'train') => ({ mode, line, from: { planned: at('09:42') }, to: { planned: at('09:46') }, path: [] });
  const j = (over = {}) => ({
    id: 'j1', changes: 0, delayMin: 0, cancelled: false,
    depart: { id: 'A', name: 'Town Hall Station', planned: at('09:42'), estimated: at('09:42'), platform: '2' },
    arrive: { id: 'B', name: 'Central Station', planned: at('09:46'), estimated: null },
    legs: [leg('T9')], ...over,
  });
  it('countdown block in the line colour, then where and when it leaves, then destination, arrival and line', () => {
    const row = departureRow(j(), NOW);
    expect(row.getAttribute('href')).toBe('#/journey/j1');
    const count = row.querySelector('.drow-count');
    expect(count.textContent.replace(/\s+/g, ' ').trim()).toBe('2 mins');
    expect(count.style.background).not.toBe('');
    expect(row.querySelector('.drow-where').textContent).toBe('Town Hall Platform 2');
    expect(row.querySelector('.drow-time').textContent).toMatch(/9:42/);
    expect(row.querySelector('.drow-status').textContent).toContain('On time');
    expect(row.querySelector('.drow-dest').textContent).toBe('Central');
    expect(row.querySelector('.drow-arr').textContent).toMatch(/9:46/);
    expect(row.querySelector('.drow-line').textContent).toContain('T9');
  });
  it('"Now" when it is leaving, and "1 min" singular', () => {
    expect(departureRow(j({ depart: { ...j().depart, estimated: at('09:40') } }), NOW).querySelector('.drow-count').textContent.trim()).toBe('Now');
    expect(departureRow(j({ depart: { ...j().depart, estimated: at('09:41') } }), NOW).querySelector('.drow-count').textContent.replace(/\s+/g, ' ').trim()).toBe('1 min');
  });
  it('a journey with a change shows both lines (no "1 change" text: the badges say it)', () => {
    const row = departureRow(j({ changes: 1, legs: [leg('T9'), leg('T1')] }), NOW);
    expect([...row.querySelectorAll('.drow-line .pill')].map((p) => p.textContent)).toEqual(['T9', 'T1']);
    expect(row.textContent).not.toContain('change');
  });
  it('shows how long the whole trip takes, from live times', () => {
    expect(departureRow(j(), NOW).querySelector('.drow-dur').textContent).toBe('4 min');
    const long = j({ arrive: { id: 'B', name: 'Central Station', planned: at('10:20'), estimated: at('10:47') } });
    expect(departureRow(long, NOW).querySelector('.drow-dur').textContent).toBe('1 h 5 min');
  });
  it('cancelled services are marked', () => {
    const row = departureRow(j({ cancelled: true }), NOW);
    expect(row.classList.contains('cancelled')).toBe(true);
    expect(row.querySelector('.drow-status').textContent).toContain('Cancelled');
  });
});

describe('departureRow fare', async () => {
  const { departureRow } = await import('../js/components.js');
  const at = (hhmm) => new Date(`2026-12-03T${hhmm}:00+11:00`).toISOString();
  it('shows the Opal fare for the journey', () => {
    const j = {
      id: 'j1', changes: 0, delayMin: 0, cancelled: false, fare: { adult: 4.34, child: 2.17, concession: 2.17, senior: 2.17 },
      depart: { id: 'A', name: 'Central Station', planned: at('09:42'), platform: '18' },
      arrive: { id: 'B', name: 'Parramatta Station', planned: at('10:10') },
      legs: [{ mode: 'train', line: 'T1', from: { planned: at('09:42') }, to: { planned: at('10:10') }, path: [] }],
    };
    expect(departureRow(j, Date.parse(at('09:30'))).querySelector('.drow-fare').textContent).toBe('$4.34');
  });
});

describe('legStopsHtml: a ride shows where you get on and off; the stops between fold away', async () => {
  const { legStopsHtml } = await import('../js/components.js');
  const at = (hhmm) => new Date(`2026-12-03T${hhmm}:00+11:00`).toISOString();
  const s = (name, t) => ({ name, planned: at(t) });
  const leg = { mode: 'train', line: 'T8', from: { ...s('Wolli Creek Station', '08:00'), platform: '1' }, to: { ...s('Mascot Station', '08:06'), platform: '1' },
    stops: [s('Wolli Creek Station', '08:00'), s('International Airport Station', '08:02'), s('Domestic Airport Station', '08:04'), s('Mascot Station', '08:06')] };
  it('collapsed: boarding and alighting stations, and a "2 stops" toggle', () => {
    const d = render(legStopsHtml(leg, 0, false));
    expect([...d.querySelectorAll('li.end')].map((li) => li.textContent)).toEqual([
      expect.stringContaining('Wolli Creek Station · Platform 1'), expect.stringContaining('Mascot Station · Platform 1')]);
    expect(d.textContent).not.toContain('Domestic Airport');
    const btn = d.querySelector('[data-stops-toggle]');
    expect(btn.textContent).toContain('2 stops');
    expect(btn.getAttribute('aria-expanded')).toBe('false');
  });
  it('expanded: every station in order', () => {
    const d = render(legStopsHtml(leg, 0, true));
    expect([...d.querySelectorAll('li:not(.toggle)')].map((li) => li.firstElementChild.textContent.split(' · ')[0]))
      .toEqual(['Wolli Creek Station', 'International Airport Station', 'Domestic Airport Station', 'Mascot Station']);
    expect(d.querySelector('[data-stops-toggle]').getAttribute('aria-expanded')).toBe('true');
  });
  it('one stop says "1 stop"; a ride with no stops between has no toggle', () => {
    const one = { ...leg, stops: [leg.stops[0], leg.stops[1], leg.stops[3]] };
    expect(render(legStopsHtml(one, 0, false)).querySelector('[data-stops-toggle]').textContent).toContain('1 stop');
    const none = { ...leg, stops: [] };
    expect(render(legStopsHtml(none, 0, false)).querySelector('[data-stops-toggle]')).toBeNull();
  });
});

describe('departureRow: a quick change the planner left out is flagged', async () => {
  const { departureRow } = await import('../js/components.js');
  const at = (hhmm) => new Date(`2026-12-03T${hhmm}:00+11:00`).toISOString();
  const leg = (line, a, b) => ({ mode: 'train', line, from: { planned: at(a) }, to: { planned: at(b) }, path: [] });
  const j = { id: 'j', changes: 1, delayMin: 0, cancelled: false,
    depart: { id: 'A', name: 'Leppington Station', planned: at('10:03') }, arrive: { id: 'B', name: 'Central Station', planned: at('10:54') },
    legs: [leg('T2', '10:03', '10:13'), leg('T8', '10:14', '10:54')], gaps: [{ at: 'Glenfield Station', min: 1, tight: true, missed: false }] };
  it('"1 min change" on a tight journey, nothing on others', () => {
    expect(departureRow({ ...j, tight: true }, Date.parse(at('09:50'))).querySelector('.drow-tight').textContent).toBe('1 min change');
    expect(departureRow(j, Date.parse(at('09:50'))).querySelector('.drow-tight')).toBeNull();
  });
});

describe('backLink: one back control for every screen', async () => {
  const { backLink } = await import('../js/components.js');
  it('a link with a chevron icon and the label; escaped', () => {
    const a = render(backLink('Trips <b>', '#/')).querySelector('a.back');
    expect(a.getAttribute('href')).toBe('#/');
    expect(a.querySelector('svg')).not.toBeNull();
    expect(a.textContent.trim()).toBe('Trips <b>');
    expect(a.getAttribute('aria-label')).toBe('Back to Trips <b>');
  });
  it('a button (history back) when there is no address', () => {
    const b = render(backLink('Back')).querySelector('button.back');
    expect(b).not.toBeNull();
    expect(b.querySelector('svg')).not.toBeNull();
  });
});

describe('legCard: a ride on the journey screen, styled like the trip list rows', async () => {
  const { legCard } = await import('../js/components.js');
  const at = (hhmm) => new Date(`2026-12-03T${hhmm}:00+11:00`).toISOString();
  const s = (name, t, e) => ({ name, planned: at(t), estimated: e ? at(e) : null });
  const leg = { mode: 'train', line: 'T2', destination: 'City Circle via Granville',
    from: { ...s('Leppington Station', '10:03', '10:05'), platform: '2' }, to: { ...s('Glenfield Station', '10:13'), platform: '2' },
    stops: [s('Leppington Station', '10:03'), s('Edmondson Park Station', '10:06'), s('Glenfield Station', '10:13')] };
  it('line block in the line colour; board where and when, with status; get off where and when', () => {
    const d = render(legCard(leg, 2, { expanded: false }));
    const c = d.querySelector('.lcard');
    expect(c.querySelector('.lcard-line').textContent).toContain('T2');
    expect(c.querySelector('.lcard-line').style.background).not.toBe('');
    expect(c.querySelector('.drow-where').textContent).toBe('Leppington Platform 2');
    expect(c.querySelector('.drow-time').textContent).toMatch(/10:05/);
    expect(c.querySelector('.drow-status').textContent).toContain('2 min late');
    expect(c.querySelector('.drow-dest').textContent).toBe('Glenfield Platform 2');
    expect(c.querySelector('.drow-arr').textContent).toMatch(/10:13/);
    expect(c.querySelector('.lcard-towards').textContent).toContain('towards City Circle via Granville');
  });
  it('board and get off are each one line, time beside the stop, so the arrival time can never be pushed down', () => {
    const c = render(legCard(leg, 2, { expanded: false })).querySelector('.lcard');
    const lines = [...c.querySelectorAll('.lcard-stops > .lcard-stop')];
    expect(lines).toHaveLength(2);
    expect(lines[0].querySelector('.drow-time')).not.toBeNull();
    expect(lines[0].querySelector('.drow-where')).not.toBeNull();
    expect(lines[1].querySelector('.drow-arr')).not.toBeNull();
    expect(lines[1].querySelector('.drow-dest')).not.toBeNull();
    expect(c.querySelector('.drow-end')).toBeNull();      // no separate right-hand column to squeeze
    expect(c.querySelector('.lcard-stops + .drow-status')).not.toBeNull();
  });
  it('footer: stops toggle and earlier / later for this ride', () => {
    const d = render(legCard(leg, 2, { expanded: false }));
    expect(d.querySelector('[data-stops-toggle="2"]').textContent).toContain('1 stop');
    expect(d.querySelector('[data-step="2"][data-dir="-1"]').getAttribute('aria-label')).toBe('Earlier service');
    expect(d.querySelector('[data-step="2"][data-dir="1"]').getAttribute('aria-label')).toBe('Later service');
    expect(d.textContent).not.toContain('Edmondson Park');
  });
  it('expanded: every stop in order', () => {
    const d = render(legCard(leg, 2, { expanded: true }));
    expect([...d.querySelectorAll('.stops li')].map((li) => li.firstElementChild.textContent))
      .toEqual(['Leppington Station', 'Edmondson Park Station', 'Glenfield Station']);
  });
  it('a ride you moved to another service is marked', () => {
    expect(render(legCard(leg, 2, { moved: true })).querySelector('.lcard').classList.contains('moved')).toBe(true);
  });
});

describe('tripRow when the background refresh fails', async () => {
  const { tripRow } = await import('../js/components.js');
  const soon = new Date(Date.now() + 5 * 60000).toISOString();
  const trip = { id: 't', name: 'Home', from: { id: 'A', name: 'A' }, to: { id: 'B', name: 'B' } };
  const journey = { id: 'j', changes: 0, delayMin: 0, cancelled: false, depart: { id: 'A', name: 'A', planned: soon }, arrive: { id: 'B', name: 'B', planned: soon },
    legs: [{ mode: 'train', line: 'T1', from: { planned: soon }, to: { planned: soon }, path: [] }] };
  it('says "Offline" quietly; nothing while refreshing normally', () => {
    expect(render(tripRow({ trip, journeys: [journey], stale: true })).querySelector('.stale').textContent).toBe('Offline');
    expect(render(tripRow({ trip, journeys: [journey] })).textContent).not.toMatch(/updated|offline/i);
  });
});

describe('departureRow for a service that has already left', async () => {
  const { departureRow } = await import('../js/components.js');
  const at = (hhmm) => new Date(`2026-12-03T${hhmm}:00+11:00`).toISOString();
  const j = { id: 'j', changes: 0, delayMin: 0, cancelled: false,
    depart: { id: 'A', name: 'Strathfield Station', planned: at('09:28'), platform: '5' }, arrive: { id: 'B', name: 'Wynyard Station', planned: at('09:50') },
    legs: [{ mode: 'train', line: 'T9', from: { planned: at('09:28') }, to: { planned: at('09:50') }, path: [] }] };
  it('greyed, with "Left" and how long ago instead of a countdown', () => {
    const row = departureRow(j, Date.parse(at('09:40')));
    expect(row.classList.contains('past')).toBe(true);
    expect(row.querySelector('.drow-count').textContent.replace(/\s+/g, ' ').trim()).toBe('Left 12 min ago');
  });
  it('a service leaving now is not "past"', () => {
    expect(departureRow(j, Date.parse(at('09:28'))).classList.contains('past')).toBe(false);
  });
});

describe('actionButtons: compact icons at the top, or large labelled buttons below', async () => {
  const { actionButtons } = await import('../js/components.js');
  const acts = [{ id: 'track', label: 'Track this journey', icon: '<svg></svg>', accent: true }, { id: 'log', label: 'Log this trip · $3.76', icon: '<svg></svg>' }];
  it('compact: small square icon buttons for the top, labelled for screen readers; nothing below', () => {
    const { top, bottom } = actionButtons(acts, 'compact');
    const d = render(top);
    const b = [...d.querySelectorAll('button.icon-btn')];
    expect(b.map((x) => x.id)).toEqual(['track', 'log']);
    expect(b[0].getAttribute('aria-label')).toBe('Track this journey');
    expect(b[0].classList.contains('accent')).toBe(true);
    expect(b[1].querySelector('svg')).not.toBeNull();
    expect(bottom).toBe('');
  });
  it('large: full-width buttons with icon and words below; nothing at the top', () => {
    const { top, bottom } = actionButtons(acts, 'large');
    expect(top).toBe('');
    const b = [...render(bottom).querySelectorAll('button.btn.block')];
    expect(b.map((x) => [x.id, x.textContent.trim()])).toEqual([['track', 'Track this journey'], ['log', 'Log this trip · $3.76']]);
    expect(b[0].classList.contains('primary')).toBe(true);
    expect(b[0].querySelector('svg')).not.toBeNull();
  });
  it('an action can start hidden', () => {
    expect(render(actionButtons([{ ...acts[0], hidden: true }], 'compact').top).querySelector('#track').hidden).toBe(true);
    expect(render(actionButtons([{ ...acts[0], hidden: true }], 'large').bottom).querySelector('#track').hidden).toBe(true);
  });
});

describe('departureRow: duration and fare on their own line (many changes never crowd them)', async () => {
  const { departureRow } = await import('../js/components.js');
  const at = (hhmm) => new Date(`2026-12-03T${hhmm}:00+11:00`).toISOString();
  const leg = (line) => ({ mode: 'train', line, from: { planned: at('10:00') }, to: { planned: at('11:10') }, path: [] });
  const j = { id: 'j', changes: 3, delayMin: 0, cancelled: false, fare: { adult: 5.79 },
    depart: { id: 'A', name: 'Canterbury Station', planned: at('10:00'), platform: '1' }, arrive: { id: 'B', name: 'Leppington Station', planned: at('11:10') },
    legs: [leg('T3'), leg('T1'), leg('T2'), leg('T5')] };
  it('a line of its own under the row: duration then fare; badges and status keep to themselves', () => {
    const row = departureRow(j, Date.parse(at('09:50')));
    const meta = row.querySelector('.drow-meta');
    expect(meta.querySelector('.drow-dur').textContent).toBe('1 h 10 min');
    expect(meta.querySelector('.drow-fare').textContent).toBe('$5.79');
    expect(row.querySelector('.drow-line .drow-dur')).toBeNull();
    expect(row.querySelector('.drow-status .drow-fare')).toBeNull();
    expect([...row.querySelectorAll('.drow-line .pill')].map((p) => p.textContent)).toEqual(['T3', 'T1', 'T2', 'T5']);
  });
});
