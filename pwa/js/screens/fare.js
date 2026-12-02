// Fare tab: what you've spent, with Opal caps applied, and the trips you've logged.
import { registerScreen } from '../core.js';
import { esc, h, toast } from '../ui.js';
import { money } from '../format.js';
import { listLogs, deleteLog, fareStats, applyCaps, loadSettings, RIDERS } from '../fares.js';

const DAY = new Intl.DateTimeFormat('en-AU', { timeZone: 'Australia/Sydney', weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

registerScreen('fare', {
  tab: 'fare',
  render(el) {
    const draw = () => {
      const settings = loadSettings();
      const logs = listLogs();
      const s = fareStats(logs, settings);
      const charged = new Map(applyCaps(logs, settings).map((l) => [l.id, l.charged]));
      const pct = s.week.cap ? Math.min(100, (s.week.spent / s.week.cap) * 100) : 0;
      el.innerHTML = `
        <h1 class="title">Fare</h1>
        <div class="sub">${esc(RIDERS[settings.rider])} fares, Opal caps applied · <a href="#/settings" style="color:var(--amber)">Change</a></div>
        <div class="stat-hero">
          <div class="sub">This week</div>
          <div class="big">${money(s.week.spent)}</div>
          <div class="bar" role="progressbar" aria-valuemin="0" aria-valuemax="${s.week.cap}" aria-valuenow="${s.week.spent}" aria-label="Progress to the weekly cap"><i style="width:${pct}%"></i></div>
          <div class="sub" style="margin-top:8px">${s.week.remaining > 0 ? `${money(s.week.remaining)} until the ${money(s.week.cap)} weekly cap` : 'Weekly cap reached: the rest of this week’s travel is free'}</div>
        </div>
        <div class="stats">
          <div><b>${money(s.month.spent)}</b><span>This month</span></div>
          <div><b>${s.month.trips}</b><span>Trips this month</span></div>
          <div><b>${money(s.avgPerTrip)}</b><span>Average trip</span></div>
        </div>
        ${s.byTrip.length ? `<h3 class="section">By trip this month</h3>${s.byTrip.map((g) => `<div class="list-row"><span>${esc(g.label)} <span class="sub">· ${g.trips} trip${g.trips > 1 ? 's' : ''}</span></span><b class="num">${money(g.spent)}</b></div>`).join('')}` : ''}
        <h3 class="section">Logged trips</h3>
        ${logs.length ? '' : '<p class="muted">No trips logged yet. Tap “Log” on a trip when you travel, and its fare is added here.</p>'}
        <div id="logs"></div>`;
      const box = el.querySelector('#logs');
      for (const l of logs) {
        const c = charged.get(l.id);
        const row = h(`<div class="list-row">
          <span><span>${esc(l.label)}</span><br><span class="sub">${esc(DAY.format(new Date(l.at)))}</span></span>
          <span style="display:flex;align-items:center;gap:6px"><span class="num" style="text-align:right">${money(c)}${c < l.fare ? `<br><span class="sub cancel">${money(l.fare)}</span>` : ''}</span>
          <button class="x" aria-label="Delete this logged trip">✕</button></span></div>`);
        row.querySelector('.x').onclick = () => { if (confirm('Delete this logged trip?')) { deleteLog(l.id); toast('Logged trip deleted'); draw(); } };
        box.append(row);
      }
    };
    draw();
  },
});
