/** Small shared rendering helpers. */
import { listMode, setListMode, speedFilter, setSpeedFilter } from './prefs.js';

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g,
  (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const CATEGORIES = [
  ['won', 'won'], ['lost', 'lost'], ['drew', 'drew'],
  ['youDev', 'you deviated'], ['oppDev', 'opp deviated'],
];

export function bar(x, y) {
  const pct = y ? Math.min(100, Math.round((100 * x) / y)) : 0;
  return `<div class="bar"><div class="fill" style="width:${pct}%"></div></div>`;
}

export function metric(label, x, y) {
  return `<div class="metric"><span class="mlabel">${esc(label)}</span>${bar(x, y)}` +
    `<span class="count">${x} / ${y}</span></div>`;
}

export function checks(progress) {
  const n = progress.metAll ? 2 : progress.metCourse ? 1 : 0;
  return n ? `<span class="check">${'&#10003;'.repeat(n)}</span>` : '';
}

export const gameCount = (n) =>
  `<span class="ngames">${n} game${n === 1 ? '' : 's'}</span>`;

const ICONS = {
  bullet: '<circle cx="12" cy="12" r="5" fill="currentColor"/>',
  blitz: '<path d="M13 2 4 14h7l-1 8 9-12h-7z" fill="currentColor"/>',
  rapid: '<circle cx="12" cy="14" r="7.5"/><path d="M12 10v4l2.5 2M10 2.5h4M12 2.5v4"/>',
  classical: '<path d="M6 3h12M6 21h12M7 3c0 6 10 5 10 9s-10 3-10 9M17 3c0 6-10 5-10 9s10 3 10 9"/>',
};

/** A small time-control symbol, labelled for hover and screen readers. */
export function speedIcon(speed) {
  if (!ICONS[speed]) return '';
  return `<svg class="tc" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    stroke-width="2" stroke-linecap="round" stroke-linejoin="round" role="img"
    aria-label="${esc(speed)}"><title>${esc(speed)}</title>${ICONS[speed]}</svg>`;
}

export function gameLinks(games) {
  return games.map((g) =>
    `<a class="${esc(g.result === 'win' ? 'won' : g.result === 'loss' ? 'lost' : '')}" ` +
    `href="${esc(g.url)}" target="_blank" rel="noopener">${speedIcon(g.speed)}` +
    `${esc(g.opponent)}${g.rating ? ` (${g.rating})` : ''}</a>`).join(' ');
}

export function categoryStats(byCategory) {
  return CATEGORIES.map(([key, label]) =>
    `<span><b>${(byCategory[key] || []).length}</b> ${label}</span>`).join('');
}

export function gameLists(byCategory, resolve) {
  const blocks = CATEGORIES.filter(([key]) => (byCategory[key] || []).length)
    .map(([key, label]) => {
      const games = resolve(byCategory[key]);
      return `<div class="cat"><h4>${label} (${games.length})</h4>` +
        `<div class="links">${gameLinks(games)}</div></div>`;
    }).join('');
  return blocks ? `<details><summary>games</summary>${blocks}</details>` : '';
}

/** Reach probability as a percentage, marked when it is an upper bound. */
export function reachText(v) {
  if (!v.resolved && v.truncated) return '<span class="dim">no data</span>';
  if (v.p === 0) return '<span class="dim">rare</span>';
  const pct = v.p * 100;
  const shown = pct >= 1 ? pct.toFixed(1) : pct.toFixed(2);
  return `${v.truncated ? '≥' : ''}${shown}%`;
}

export function accuracyText(stat) {
  if (!stat || !stat.attempts) return '<span class="dim">—</span>';
  const pct = Math.round((100 * stat.correct) / stat.attempts);
  const cls = pct >= 80 ? 'good' : pct >= 50 ? '' : 'bad';
  return `<span class="${cls}">${stat.correct}/${stat.attempts}</span> ` +
    `<span class="dim">${pct}%</span>`;
}

/** A line's length in moves; half-moves are an implementation detail, never shown. */
export const moveCount = (sans) => Math.ceil(sans.length / 2);

/** UTC day of an epoch-ms timestamp, matching the dates the bundle writes. */
export const dateOf = (ts) =>
  (ts ? new Date(ts).toISOString().slice(0, 10) : '\u2014');

/** The games/deviations switch. One per page; the choice is global. */
export function listToggle() {
  const mode = listMode();
  const option = (value, label) =>
    `<button type="button" role="tab" data-mode="${value}"
       aria-selected="${mode === value}"${mode === value ? ' class="on"' : ''}>${label}</button>`;
  const node = el(`<div class="segmented" role="tablist">${
    option('games', 'games')}${option('deviations', 'deviations')}</div>`);
  node.addEventListener('click', (e) => {
    const button = e.target.closest('button[data-mode]');
    if (button) setListMode(button.dataset.mode);
  });
  return node;
}

/** The global time-control filter: all, then each tracked speed. */
export function speedToggle(speeds) {
  const current = speeds.includes(speedFilter()) ? speedFilter() : 'all';
  const option = (value, label) =>
    `<button type="button" role="tab" data-speed="${esc(value)}"
       aria-selected="${current === value}"${current === value ? ' class="on"' : ''}
       >${label}</button>`;
  const node = el(`<div class="segmented compact" role="tablist" aria-label="time control">${
    option('all', 'all')}${speeds.map((s) => option(s, `${speedIcon(s)}${esc(s)}`)).join('')
  }</div>`);
  node.addEventListener('click', (e) => {
    const button = e.target.closest('button[data-speed]');
    if (button) setSpeedFilter(button.dataset.speed);
  });
  return node;
}

/**
 * A table in pages, with its own controls.
 *
 * `render` receives one page of rows and returns the element to show; each
 * call site keeps its own page, so a course page can paginate every chapter
 * independently.
 */
export function paginated(rows, size, render) {
  const node = el('<div class="paged"><div class="page"></div><div class="pager"></div></div>');
  const body = node.querySelector('.page');
  const pager = node.querySelector('.pager');
  const pages = Math.max(1, Math.ceil(rows.length / size));
  let page = 0;

  const draw = () => {
    const start = page * size;
    body.replaceChildren(render(rows.slice(start, start + size)));
    pager.innerHTML = pages > 1
      ? `<button class="action" data-step="-1"${page ? '' : ' disabled'}>&larr; prev</button>
         <span class="count">${start + 1}&ndash;${Math.min(start + size, rows.length)}
           of ${rows.length}</span>
         <button class="action" data-step="1"${
           page === pages - 1 ? ' disabled' : ''}>next &rarr;</button>`
      : `<span class="count">${rows.length} row${rows.length === 1 ? '' : 's'}</span>`;
  };

  pager.addEventListener('click', (e) => {
    const button = e.target.closest('button[data-step]');
    if (!button) return;
    page = Math.max(0, Math.min(pages - 1, page + Number(button.dataset.step)));
    draw();
  });

  draw();
  return node;
}

/**
 * Courses in a "Chessly courses" section and a "Custom courses" section, each
 * split into White and Black columns; `render` turns a list of courses into HTML.
 */
export function courseSections(courses, render) {
  const section = (title, list) => {
    if (!list.length) return '';
    const column = (color, name) =>
      `<div class="column"><h2>${name}</h2>${render(list.filter((c) => c.color === color))}</div>`;
    return `<section class="course-section"><h2 class="section-head">${title}</h2>
      <div class="columns">${column('W', 'White')}${column('B', 'Black')}</div></section>`;
  };
  return section('Chessly courses', courses.filter((c) => !c.custom)) +
    section('Custom courses', courses.filter((c) => c.custom));
}

export function el(html) {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
}
