// Pieces shared by several screens: line pills, journey rows, disruption banner, Log trip sheet.
import { esc, h, openOverlay, toast } from './ui.js';
import { clock, countdown, formatDelay, linePill, money, departAt, nextJourney } from './format.js';
import { addLog, loadSettings, RIDERS } from './fares.js';
import { estimateFare } from './opal.js';

export function pill(line, mode) {
  if (!line) return '';
  const p = linePill(line, mode);
  return `<span class="pill" style="background:${p.color}">${esc(p.label)}</span>`;
}

/** 'Platform 4' / 'Stand A' for where the journey leaves from. */
export function where(j) {
  const p = j.depart.platform;
  if (!p) return '';
  return (ridingLegs(j)[0]?.mode === 'bus' ? 'Stand ' : 'Platform ') + p;
}

export const ridingLegs = (j) => j.legs.filter((l) => l.mode !== 'walk');
export const journeyPills = (j) => ridingLegs(j).map((l) => pill(l.line, l.mode)).join('<span class="muted">›</span>');
// TfNSW's fare when it gives one, otherwise our Opal estimate from the published tables
export const fareFor = (j) => (j.fare || estimateFare(j))?.[loadSettings().rider] ?? null;

export function delayHtml(j) {
  if (j.cancelled) return '<span class="late">Cancelled</span>';
  const d = formatDelay(j.delayMin);
  return `<span class="${d.tone}">${d.text}</span>`;
}

export function countdownHtml(j, now = Date.now()) {
  const c = countdown(departAt(j), now);
  if (c.value === 'Now') return '<div class="count now">Now</div>';
  return `<div class="count">${esc(c.value)}<small>${esc(c.unit)}</small></div>`;
}

/**
 * Home screen: one slim row per saved trip — name, line, next departure and a countdown.
 * Tapping opens the trip (every departure, disruption details, Log). alerts: already filtered to this trip.
 */
export function tripRow({ trip, journeys, alerts = [], stale = false, error = null }) {
  const next = journeys ? nextJourney(journeys) : null;
  const href = `#/trip/${encodeURIComponent(trip.from.id)}/${encodeURIComponent(trip.to.id)}`;
  const flag = alerts.length ? `<span class="trow-alert" data-alert data-sev="${esc(alerts[0].severity)}" role="img" aria-label="Disruption: ${esc(alerts[0].title)}" title="${esc(alerts[0].title)}">⚠</span>` : '';
  let sub, count = '', accent = 'var(--line)';
  if (next) {
    const ride = ridingLegs(next);
    if (ride[0]) accent = linePill(ride[0].line, ride[0].mode).color;
    const pills = [...new Map(ride.map((l) => [`${l.mode}|${l.line}`, l])).values()].slice(0, 2).map((l) => pill(l.line, l.mode)).join('');
    const c = countdown(departAt(next));
    count = c.value === 'Now'
      ? '<div class="trow-count now">Now</div>'
      : `<div class="trow-count"><span class="num">${esc(c.value)}</span> <small>${esc(c.unit === 'min' && c.value !== '1' ? 'mins' : c.unit)}</small></div>`;
    const d = formatDelay(next.delayMin);
    const status = d.tone === 'ok' || d.tone === 'muted' ? '' : `<span class="${d.tone}">${esc(d.text)}</span>`;
    sub = `${pills}<span><span class="num">${clock(departAt(next))}</span>${where(next) ? ` · ${esc(where(next))}` : ''}</span>${status ? `<span class="trow-dot">·</span>${status}` : ''}`;
  } else {
    sub = `<span>${journeys === null ? 'Loading…' : error ? 'Can’t load live times' : 'No services right now'}</span>`;
  }
  return `<a class="trow" href="${href}" data-trip="${esc(trip.id)}" style="--accent:${accent}">
    <div class="trow-main"><div class="trow-name"><span>${esc(trip.name)}</span>${flag}</div>
      <div class="trow-sub">${sub}${stale ? '<span class="stale">Offline</span>' : ''}</div></div>
    ${count}</a>`;
}

/** Banner for alerts that affect a trip. Tapping toggles the full text. Returns '' when none. */
export function banner(alerts) {
  if (!alerts?.length) return '';
  const top = alerts[0];
  const more = alerts.length > 1 ? ` <span class="more">+${alerts.length - 1} more</span>` : '';
  const body = alerts.map((a) => `<h4>${esc(a.title)}</h4>${esc(a.text)}${/^https?:\/\//i.test(a.url || '') ? `<br><a href="${esc(a.url)}" target="_blank" rel="noopener">More details</a>` : ''}`).join('');
  return `<button class="banner" data-sev="${esc(top.severity)}" aria-expanded="false" data-banner>⚠ ${esc(top.title)}${more}</button><div class="banner-body" hidden>${body}</div>`;
}
/** Wire up banner toggles inside a container (call after inserting banner html). */
export function wireBanners(root) {
  root.querySelectorAll('[data-banner]').forEach((b) => {
    b.onclick = (e) => {
      e.preventDefault(); e.stopPropagation();
      const body = b.nextElementSibling;
      body.hidden = !body.hidden;
      b.setAttribute('aria-expanded', String(!body.hidden));
    };
  });
}

/** "Log trip" sheet: fare prefilled from the journey (editable), time now (editable). */
export function openLogTrip({ journey, tripId = null, label }) {
  const fare = journey ? fareFor(journey) : null;
  const mode = journey ? (ridingLegs(journey)[0]?.mode || 'train') : 'train';
  const local = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  const rider = RIDERS[loadSettings().rider];
  const { panel, close } = openOverlay(`
    <h2>Log trip</h2>
    <div class="sub">${esc(label)}</div>
    <label class="field"><span>Fare (${esc(rider)}${fare == null ? '' : ', estimated'})</span>
      <input class="text num" id="lgFare" type="number" inputmode="decimal" step="0.01" min="0" value="${fare == null ? '' : fare.toFixed(2)}" placeholder="0.00"></label>
    <label class="field"><span>When</span><input class="text" id="lgAt" type="datetime-local" value="${local}"></label>
    <div class="row-btns"><button class="btn" id="lgCancel">Cancel</button><button class="btn primary" id="lgSave">Log trip</button></div>`);
  panel.querySelector('#lgCancel').onclick = close;
  panel.querySelector('#lgSave').onclick = () => {
    const value = Number(panel.querySelector('#lgFare').value);
    if (!Number.isFinite(value) || value < 0 || panel.querySelector('#lgFare').value === '') { toast('Enter the fare to log this trip'); return; }
    const at = new Date(panel.querySelector('#lgAt').value);
    addLog({ at: (Number.isNaN(at.getTime()) ? new Date() : at).toISOString(), fare: Math.round(value * 100) / 100, tripId, label, mode });
    close();
    toast(`Trip logged · ${money(value)}`);
  };
}

/** One journey row for lists. */
/** "26 min" / "1 h 5 min": door-to-door, from live times where there are any. */
export function tripLength(j) {
  const min = Math.round((Date.parse(j.arrive.estimated || j.arrive.planned) - Date.parse(departAt(j))) / 60000);
  if (!Number.isFinite(min) || min < 0) return '';
  return min >= 60 ? `${Math.floor(min / 60)} h ${min % 60} min` : `${min} min`;
}

const shortName = (n) => String(n || '').replace(/ (Station|Light Rail)$/i, '');

/**
 * Trip screen row, laid out like a departure board: a countdown block in the line's colour, where and when
 * it leaves (and whether it's on time), then the destination, arrival time and line.
 */
export function departureRow(j, now = Date.now()) {
  const ride = ridingLegs(j);
  const first = ride[0];
  const color = first ? linePill(first.line, first.mode).color : 'var(--surface-2)';
  const c = countdown(departAt(j), now);
  const agoMin = Math.round((now - Date.parse(departAt(j))) / 60000);
  const past = agoMin > 1; // left over a minute ago (shown when you look at earlier services)
  const ago = agoMin >= 60 ? `${Math.floor(agoMin / 60)} h ${agoMin % 60} min ago` : `${agoMin} min ago`;
  const count = past ? `Left <small>${ago}</small>` : c.value === 'Now' || c.value === 'Gone' ? 'Now'
    : c.unit === 'min' ? `${esc(c.value)} <small>${c.value === '1' ? 'min' : 'mins'}</small>` : `${esc(c.value)} <small>${esc(c.unit)}</small>`;
  const d = j.cancelled ? { tone: 'late', text: 'Cancelled' } : formatDelay(j.delayMin);
  const fare = fareFor(j);
  const plat = j.depart.platform ? ` ${ride[0]?.mode === 'bus' ? 'Stand' : 'Platform'} ${j.depart.platform}` : '';
  const pills = [...new Map(ride.map((l) => [`${l.mode}|${l.line}`, l])).values()].map((l) => pill(l.line, l.mode)).join('');
  return h(`<a class="drow${j.cancelled ? ' cancelled' : ''}${past ? ' past' : ''}" href="#/journey/${encodeURIComponent(j.id)}">
    <div class="drow-count num" style="background:${color}">${count}</div>
    <div class="drow-mid">
      <div class="drow-where">${esc(shortName(j.depart.name) + plat)}</div>
      <div class="drow-time num">${clock(departAt(j))}</div>
      <div class="drow-status"><i class="dot ${d.tone}"></i><span class="${d.tone}">${esc(d.text)}</span></div>
    </div>
    <div class="drow-end">
      <div class="drow-dest">${esc(shortName(j.arrive.name))}</div>
      <div class="drow-arr num">${clock(j.arrive.estimated || j.arrive.planned)}</div>
      <div class="drow-line">${pills}</div>
    </div>
    <div class="drow-meta"><span class="drow-dur">${tripLength(j)}</span>${fare != null && !j.cancelled ? `<span class="drow-fare">${money(fare)}</span>` : ''}${j.tight ? `<span class="drow-tight">${Math.min(...j.gaps.filter((g) => g.tight).map((g) => g.min))} min change</span>` : ''}</div>
  </a>`);
}

/**
 * A ride's stations for the journey screen: where you get on and off, with the stops between folded into
 * a "3 stops" toggle (data-stops-toggle="i") unless expanded.
 */
export function legStopsHtml(leg, i, expanded) {
  const word = leg.mode === 'bus' ? 'Stand' : 'Platform';
  const all = leg.stops.length ? leg.stops : [leg.from, leg.to];
  const between = all.slice(1, -1);
  const row = (s, cls, platform) => {
    const t = s.estimated || s.planned;
    const late = s.estimated && s.planned && Date.parse(s.estimated) - Date.parse(s.planned) >= 120000;
    return `<li class="${cls}"><span>${esc(s.name)}${platform ? ` · ${word} ${esc(platform)}` : ''}</span><span class="num ${late ? 'late' : ''}">${clock(t)}</span></li>`;
  };
  const toggle = between.length
    ? `<li class="toggle"><button type="button" class="stops-toggle" data-stops-toggle="${i}" aria-expanded="${expanded}">${between.length} stop${between.length > 1 ? 's' : ''}<span aria-hidden="true">${expanded ? '▴' : '▾'}</span></button></li>`
    : '';
  return `<div class="stops" style="--lc:${linePill(leg.line, leg.mode).color}"><ul>
    ${row(all[0], 'end', leg.from.platform)}${toggle}${expanded ? between.map((s) => row(s, 'mid')).join('') : ''}${row(all[all.length - 1], 'end', leg.to.platform)}
  </ul></div>`;
}

export function journeyRow(j, now = Date.now()) {
  const f = fareFor(j);
  return h(`<a href="#/journey/${encodeURIComponent(j.id)}" class="${j.cancelled ? 'cancelled' : ''}">
    <span class="t num ${j.cancelled ? 'cancel' : ''}">${clock(departAt(j))} → ${clock(j.arrive.estimated || j.arrive.planned)}</span>
    <span class="num">${esc(countdown(departAt(j), now).value)}${countdown(departAt(j), now).unit ? ' ' + countdown(departAt(j), now).unit : ''}</span>
    <span class="legs-sum">${journeyPills(j)}${where(j) ? ' ' + esc(where(j)) : ''}${j.changes ? ` <span class="badge">${j.changes} change${j.changes > 1 ? 's' : ''}</span>` : ''}</span>
    <span class="legs-sum">${delayHtml(j)}${f != null ? ` · ${money(f)}` : ''}</span>
  </a>`);
}

const CHEVRON = '<svg class="back-ico" width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>';
/** The back control at the top of a screen: a link to `href`, or (none given) a button that goes back in history. */
export function backLink(label = 'Back', href) {
  const inner = `${CHEVRON}<span>${esc(label)}</span>`;
  return href
    ? `<a class="back" href="${esc(href)}" aria-label="Back to ${esc(label)}">${inner}</a>`
    : `<button type="button" class="back" onclick="history.back()" aria-label="Back">${inner}</button>`;
}

const MODE_WORD = { train: 'Train', metro: 'Metro', bus: 'Bus', lightrail: 'Light rail', coach: 'Coach', ferry: 'Ferry' };
/** One ride on the journey screen, laid out like the trip list's rows; the stops between fold away. */
export function legCard(leg, i, { expanded = false, moved = false } = {}) {
  const word = leg.mode === 'bus' ? 'Stand' : 'Platform';
  const at = (p) => shortName(p.name) + (p.platform ? ` ${word} ${p.platform}` : '');
  const color = linePill(leg.line, leg.mode).color;
  const delay = leg.from.estimated && leg.from.planned ? Math.round((Date.parse(leg.from.estimated) - Date.parse(leg.from.planned)) / 60000) : null;
  const d = leg.cancelled ? { tone: 'late', text: 'Cancelled' } : formatDelay(delay);
  const all = leg.stops.length ? leg.stops : [leg.from, leg.to];
  const between = all.length - 2;
  const arrLate = leg.to.estimated && Date.parse(leg.to.estimated) - Date.parse(leg.to.planned) >= 120000;
  const stopRow = (s, end) => `<li class="${end ? 'end' : 'mid'}"><span>${esc(s.name)}</span><span class="num">${clock(s.estimated || s.planned)}</span></li>`;
  return `<section class="lcard${moved ? ' moved' : ''}${leg.cancelled ? ' cancelled' : ''}" style="--lc:${color}">
    <div class="lcard-row">
      <div class="lcard-line" style="background:${color}"><b>${esc(leg.line || '')}</b><small>${esc(MODE_WORD[leg.mode] || '')}</small></div>
      <div class="lcard-body">
        <div class="lcard-stops">
          <div class="lcard-stop"><span class="drow-time num">${clock(leg.from.estimated || leg.from.planned)}</span><span class="drow-where">${esc(at(leg.from))}</span></div>
          <div class="lcard-stop"><span class="drow-arr num${arrLate ? ' late' : ''}">${clock(leg.to.estimated || leg.to.planned)}</span><span class="drow-dest">${esc(at(leg.to))}</span></div>
        </div>
        <div class="drow-status"><i class="dot ${d.tone}"></i><span class="${d.tone}">${esc(d.text)}</span></div>
      </div>
    </div>
    <div class="lcard-foot">
      ${between > 0 ? `<button type="button" class="stops-toggle" data-stops-toggle="${i}" aria-expanded="${expanded}">${between} stop${between > 1 ? 's' : ''}<span aria-hidden="true">${expanded ? '▴' : '▾'}</span></button>` : '<span class="sub">Non-stop</span>'}
      <span class="lcard-towards">${leg.destination ? 'towards ' + esc(leg.destination) : ''}</span>
      <span class="leg-step" role="group" aria-label="Other services">
        <button type="button" data-step="${i}" data-dir="-1" aria-label="Earlier service">▲</button>
        <button type="button" data-step="${i}" data-dir="1" aria-label="Later service">▼</button>
      </span>
    </div>
    ${expanded ? `<div class="stops"><ul>${all.map((s, k) => stopRow(s, k === 0 || k === all.length - 1)).join('')}</ul></div>` : ''}
  </section>`;
}

/**
 * A screen's main actions in the chosen button style: compact square icons for the top right
 * ({ top }), or full-width buttons with icon and words for below the content ({ bottom }).
 * actions: [{ id, label, icon, accent?, hidden? }]
 */
export function actionButtons(actions, style) {
  if (style === 'large') {
    return { top: '', bottom: `<div class="action-stack">${actions.map((a) => `<button type="button" class="btn block${a.accent ? ' primary' : ''}" id="${esc(a.id)}"${a.hidden ? ' hidden' : ''}>${a.icon}<span>${esc(a.label)}</span></button>`).join('')}</div>` };
  }
  return { top: `<span class="top-actions">${actions.map((a) => `<button type="button" class="icon-btn${a.accent ? ' accent' : ''}" id="${esc(a.id)}" aria-label="${esc(a.label)}" title="${esc(a.label)}"${a.hidden ? ' hidden' : ''}>${a.icon}</button>`).join('')}</span>`, bottom: '' };
}
