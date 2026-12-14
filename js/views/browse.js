/**
 * Browse course lines: pick a course, then read all of its variations at once,
 * in sections by chapter and study.
 *
 * Each variation is shown only up to the move that sets it apart from every
 * other variation in its chapter, so a chapter reads as a list of branch points
 * rather than a wall of shared moves. The notation/board toggle is remembered.
 */
import { lineCourses, courseBySlug, linesFor, variationsFor, chapterLabel } from '../data.js';
import { esc, el, courseSections } from '../ui.js';
import { Board } from '../board.js';
import { replay } from '../lines.js';
import { Chess } from '../../vendor/chess.js';
import { nextMoves, arrows } from './explore.js';

const VIEW_KEY = 'chesstrack:variationView';
const viewMode = () => (localStorage.getItem(VIEW_KEY) === 'board' ? 'board' : 'notation');

const count = (n, noun) => `${n} ${noun}${n === 1 ? '' : 's'}`;

const stripPrefix = (name) => name.replace(/^(Chapter|Study) \d+:\s*/, '');

/** For each variation, the number of moves up to and including its first unique one. */
function uniqueLengths(variations) {
  const counts = new Map();
  for (const v of variations) {
    for (let k = 1; k <= v.sans.length; k += 1) {
      const key = v.sans.slice(0, k).join(' ');
      counts.set(key, (counts.get(key) || 0) + 1);
    }
  }
  return new Map(variations.map((v) => {
    let k = 1;
    while (k < v.sans.length && counts.get(v.sans.slice(0, k).join(' ')) > 1) k += 1;
    return [v.id, k];
  }));
}

function notation(sans) {
  return sans.map((san, i) => {
    const no = i % 2 === 0 ? `<span class="no">${i / 2 + 1}.</span> ` : '';
    const last = i === sans.length - 1 ? ' class="unique"' : '';
    return `${no}<span${last}>${esc(san)}</span>`;
  }).join(' ');
}

/** "5. Bd3" or "5... Nf6": the move a variation is shown up to. */
function lastMove(sans, length) {
  const i = length - 1;
  return `${Math.floor(i / 2) + 1}.${i % 2 ? '..' : ''} ${esc(sans[i])}`;
}

const courseLink = (c) => {
  const lines = linesFor(c.id);
  return `<li><a href="#/variations/${esc(c.slug)}">${esc(c.name)}</a>
    <span class="dim">${count(lines.chapters.length, 'chapter')} · ${count(lines.variations.length, 'variation')}</span></li>`;
};

export function renderCourses() {
  const courses = lineCourses().sort((a, b) => a.name.localeCompare(b.name));
  const items = (list) => (list.length
    ? `<ul class="browse">${list.map(courseLink).join('')}</ul>` : '');
  return el(`<div>
    <h1>Courses</h1>
    ${courseSections(courses, items)}
  </div>`);
}

export function renderCourse({ slug }) {
  const course = courseBySlug(slug);
  const lines = course && linesFor(course.id);
  if (!lines) return el('<p class="error">No lines for this course.</p>');
  const variations = variationsFor(course.id);
  const unique = new Map(lines.chapters.flatMap((ch) =>
    [...uniqueLengths(variations.filter((v) => v.ch === ch.num))]));
  const orientation = course.color === 'W' ? 'w' : 'b';
  let mode = viewMode();
  const collapsed = new Set();

  const node = el(`<div>
    <a class="back" href="#/variations">&larr; back</a>
    <header class="course-head">
      <h1>${esc(course.name)}</h1>
      <p class="ngames">${count(lines.chapters.length, 'chapter')},
        ${count(variations.length, 'variation')}</p>
      <a class="explore-door" href="#/variations/${esc(slug)}/explore">
        <span class="explore-board"><span class="boardhost"></span><span class="arrows"></span></span>
        <span>Explore on board</span>
      </a>
    </header>
    <div class="toolbar"><div class="segmented" role="tablist">
      <button type="button" role="tab" data-view="notation">notation</button>
      <button type="button" role="tab" data-view="board">board</button>
    </div><span class="spacer"></span>
      <button class="action" id="expand">Open all</button>
      <button class="action" id="collapse">Collapse all</button>
    </div>
    <div id="chapters"></div>
  </div>`);

  const start = new Chess();
  new Board(node.querySelector('.explore-door .boardhost'), { orientation, interactive: false })
    .setPosition(start);
  node.querySelector('.explore-door .arrows').innerHTML =
    arrows(nextMoves(course.id, start), orientation);

  const host = node.querySelector('#chapters');
  const review = (v) => `#/course/${esc(slug)}/review/${esc(v.id)}`;

  const item = (v) => (mode === 'board'
    ? `<a class="varboard" href="${review(v)}" data-id="${esc(v.id)}">
         <div class="boardhost"></div><span>#${v.i} · ${lastMove(v.sans, unique.get(v.id))}</span></a>`
    : `<li><a href="${review(v)}">#${v.i}</a>
         <span class="varline">${notation(v.sans.slice(0, unique.get(v.id)))}</span></li>`);

  const study = (ch, st) => {
    const list = variations.filter((v) => v.ch === ch.num && v.st === st.num);
    if (!list.length) return '';
    const items = list.map(item).join('');
    return `<h2>St ${st.num} · ${esc(stripPrefix(st.name))}</h2>` +
      (mode === 'board' ? `<div class="varboards">${items}</div>` : `<ul class="varlines">${items}</ul>`);
  };

  function draw() {
    node.querySelectorAll('[data-view]').forEach((b) => {
      const on = b.dataset.view === mode;
      b.classList.toggle('on', on);
      b.setAttribute('aria-selected', on);
    });
    host.innerHTML = lines.chapters.map((ch) => `<details class="varchapter" data-ch="${ch.num}"
        ${collapsed.has(ch.num) ? '' : 'open'}>
      <summary class="varchapter-head">${esc(chapterLabel(ch.num, ch.name))}</summary>
      ${ch.studies.map((st) => study(ch, st)).join('')}</details>`).join('');

    if (mode !== 'board') return;
    const byId = new Map(variations.map((v) => [v.id, v]));
    host.querySelectorAll('.varboard').forEach((a) => {
      const v = byId.get(a.dataset.id);
      const chess = replay(v.sans, unique.get(v.id));
      const played = chess.history({ verbose: true });
      const board = new Board(a.querySelector('.boardhost'), { orientation, interactive: false });
      board.setPosition(chess, played[played.length - 1] || null);
    });
  }

  node.querySelector('.segmented').addEventListener('click', (e) => {
    const button = e.target.closest('button[data-view]');
    if (!button || button.dataset.view === mode) return;
    mode = button.dataset.view;
    localStorage.setItem(VIEW_KEY, mode);
    draw();
  });

  host.addEventListener('toggle', (e) => {
    const num = Number(e.target.dataset.ch);
    if (e.target.open) collapsed.delete(num);
    else collapsed.add(num);
  }, true);

  const setAll = (open) => {
    host.querySelectorAll('details.varchapter').forEach((d) => { d.open = open; });
  };
  node.querySelector('#expand').addEventListener('click', () => setAll(true));
  node.querySelector('#collapse').addEventListener('click', () => setAll(false));

  draw();
  return node;
}
