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
  const flag = alerts.length ? `<span class="trow-alert" data-alert data-sev="${esc(alerts[0].severity)}" role="img" aria-label="Disruption: ${esc(alerts[0].title)}">⚠</span>` : '';
  let sub, count = '';
  if (next) {
    const pills = [...new Map(ridingLegs(next).map((l) => [`${l.mode}|${l.line}`, l])).values()].slice(0, 2).map((l) => pill(l.line, l.mode)).join('');
    const c = countdown(departAt(next));
    count = c.value === 'Now' ? '<div class="trow-count now">Now</div>' : `<div class="trow-count">${esc(c.value)}<small>${esc(c.unit)}</small></div>`;
    sub = `${pills}<span class="num">${clock(departAt(next))}</span>${where(next) ? ` · ${esc(where(next))}` : ''} · ${delayHtml(next)}`;
  } else {
    sub = `<span class="muted">${journeys === null ? 'Loading…' : error ? 'Can’t load live times' : 'No services right now'}</span>`;
  }
  return `<a class="trow" href="${href}" data-trip="${esc(trip.id)}">
    <div class="trow-main"><div class="trow-name">${esc(trip.name)}</div>
      <div class="trow-sub">${flag}${sub}${stale ? ' <span class="stale">· not updated</span>' : ''}</div></div>
    ${count}<span class="trow-chev" aria-hidden="true">›</span></a>`;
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
export function journeyRow(j, now = Date.now()) {
  const f = fareFor(j);
  return h(`<a href="#/journey/${encodeURIComponent(j.id)}" class="${j.cancelled ? 'cancelled' : ''}">
    <span class="t num ${j.cancelled ? 'cancel' : ''}">${clock(departAt(j))} → ${clock(j.arrive.estimated || j.arrive.planned)}</span>
    <span class="num">${esc(countdown(departAt(j), now).value)}${countdown(departAt(j), now).unit ? ' ' + countdown(departAt(j), now).unit : ''}</span>
    <span class="legs-sum">${journeyPills(j)}${where(j) ? ' ' + esc(where(j)) : ''}${j.changes ? ` <span class="badge">${j.changes} change${j.changes > 1 ? 's' : ''}</span>` : ''}</span>
    <span class="legs-sum">${delayHtml(j)}${f != null ? ` · ${money(f)}` : ''}</span>
  </a>`);
}
