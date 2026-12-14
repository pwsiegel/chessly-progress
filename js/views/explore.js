/**
 * Explore a course from the starting position.
 *
 * The board shows every move the course plays next as a numbered arrow, most
 * common first. Any legal move can be played; the side panel lists those next
 * moves and every variation that passes through the current position, however
 * it was reached.
 */
import { courseBySlug, linesFor } from '../data.js';
import { esc, el } from '../ui.js';
import { Board, moveList } from '../board.js';
import { replay, variationsThrough } from '../lines.js';

const FILES = 'abcdefgh';

/** The course's next moves from this position: [{san, from, to, count}], most common first. */
export function nextMoves(courseId, chess) {
  const counts = new Map();
  for (const { variation, ply } of variationsThrough(courseId, chess.fen())) {
    const san = variation.sans[ply];
    if (san) counts.set(san, (counts.get(san) || 0) + 1);
  }
  const moves = [];
  for (const [san, count] of counts) {
    try {
      const move = chess.move(san);
      chess.undo();
      moves.push({ san: move.san, from: move.from, to: move.to, count });
    } catch { /* a line that doesn't fit this position */ }
  }
  return moves.sort((a, b) => b.count - a.count);
}

/** SVG arrows for `moves` over a board seen from `orientation`. */
export function arrows(moves, orientation) {
  const center = (square) => {
    const f = FILES.indexOf(square[0]);
    const r = Number(square[1]);
    return orientation === 'w' ? [f + 0.5, 8.5 - r] : [7.5 - f, r - 0.5];
  };
  const total = moves.reduce((n, m) => n + m.count, 0);
  const shapes = moves.map((m, i) => {
    const [x1, y1] = center(m.from);
    const [x2, y2] = center(m.to);
    const len = Math.hypot(x2 - x1, y2 - y1);
    const [dx, dy] = [(x2 - x1) / len, (y2 - y1) / len];
    const [tx, ty] = [x2 - dx * 0.3, y2 - dy * 0.3];
    const [lx, ly] = [x2 - dx * 0.62, y2 - dy * 0.62];
    const opacity = (0.45 + 0.45 * (m.count / total)).toFixed(2);
    return `<g opacity="${opacity}">
      <line x1="${x1}" y1="${y1}" x2="${tx}" y2="${ty}" marker-end="url(#head)"/>
      <circle cx="${lx}" cy="${ly}" r="0.22"/>
      <text x="${lx}" y="${ly}">${i + 1}</text></g>`;
  }).join('');
  return `<svg viewBox="0 0 8 8" aria-hidden="true">
    <defs><marker id="head" viewBox="0 0 4 4" refX="2" refY="2" markerWidth="2.4"
      markerHeight="2.4" orient="auto"><path d="M0,0 L4,2 L0,4 z"/></marker></defs>
    ${shapes}</svg>`;
}

/** A variation's moves, with the ones already on the board dimmed. */
function line(sans, ply) {
  return sans.map((san, i) => {
    const no = i % 2 === 0 ? `<span class="no">${i / 2 + 1}.</span> ` : '';
    return `${no}<span${i < ply ? ' class="done"' : ''}>${esc(san)}</span>`;
  }).join(' ');
}

export function render({ slug }) {
  const course = courseBySlug(slug);
  const lines = course && linesFor(course.id);
  if (!lines) return el('<p class="error">No lines for this course.</p>');
  const chapterName = new Map(lines.chapters.map((c) =>
    [c.num, c.name.replace(/^Chapter \d+:\s*/, '')]));

  let path = [];      // moves played, possibly ahead of the cursor after stepping back
  let cursor = 0;
  let orientation = course.color === 'W' ? 'w' : 'b';
  let moves = [];

  const node = el(`<div>
    <a class="back" href="#/variations/${esc(slug)}">&larr; back</a>
    <h1>${esc(course.name)}</h1>
    <div class="split">
      <div class="left">
        <div class="explore-board"><div class="boardhost"></div><div class="arrows"></div></div>
        <div class="boardbar">
          <button data-step="start">&laquo;</button>
          <button data-step="prev">&lsaquo;</button>
          <button data-step="next">&rsaquo;</button>
          <button data-step="end">&raquo;</button>
          <button data-step="flip">flip</button>
        </div>
        <div class="mvs"></div>
      </div>
      <div class="right">
        <h2>Next moves</h2>
        <div id="next"></div>
        <h2 id="through-head"></h2>
        <div class="varlist" id="through"></div>
      </div>
    </div>
  </div>`);

  const board = new Board(node.querySelector('.boardhost'), {
    orientation,
    onMove: (from, to, promotion) => {
      const chess = replay(path, cursor);
      try {
        play(chess.move({ from, to, promotion }).san);
        return true;
      } catch {
        return false;
      }
    },
  });

  function play(san) {
    if (path[cursor] !== san) path = [...path.slice(0, cursor), san];
    cursor += 1;
    draw();
  }

  function draw() {
    const chess = replay(path, cursor);
    const history = chess.history({ verbose: true });
    board.setPosition(chess, history[history.length - 1] || null);
    moves = nextMoves(course.id, chess);
    node.querySelector('.arrows').innerHTML = arrows(moves, orientation);
    node.querySelector('.mvs').replaceChildren(
      moveList(path, cursor - 1, (i) => { cursor = i + 1; draw(); }));

    node.querySelector('#next').innerHTML = moves.length
      ? `<ol class="nextmoves">${moves.map((m) =>
        `<li><button data-san="${esc(m.san)}">${esc(m.san)}</button>
          <span class="dim">${m.count} variation${m.count === 1 ? '' : 's'}</span></li>`).join('')}</ol>`
      : '<p class="empty">The course has no moves from here.</p>';

    const through = variationsThrough(course.id, chess.fen());
    node.querySelector('#through-head').textContent =
      `Variations through this position (${through.length})`;
    node.querySelector('#through').innerHTML = through.map(({ variation: v, ply }) => `
      <a class="item" href="#/course/${esc(slug)}/review/${esc(v.id)}">
        <span>Ch ${v.ch} · St ${v.st} · #${v.i}
          <span class="dim">${esc(chapterName.get(v.ch) || '')}</span></span>
        <span class="varline">${line(v.sans, ply)}</span>
      </a>`).join('') || '<p class="empty">None.</p>';
  }

  const step = {
    start: () => { cursor = 0; },
    prev: () => { cursor = Math.max(0, cursor - 1); },
    next: () => { cursor = Math.min(path.length, cursor + 1); },
    end: () => { cursor = path.length; },
    flip: () => {
      orientation = orientation === 'w' ? 'b' : 'w';
      board.setOrientation(orientation);
    },
  };

  node.querySelector('.boardbar').addEventListener('click', (e) => {
    const action = e.target.dataset.step;
    if (!action) return;
    step[action]();
    draw();
  });
  node.querySelector('#next').addEventListener('click', (e) => {
    const button = e.target.closest('button[data-san]');
    if (button) play(button.dataset.san);
  });

  node.onKey = (e) => {
    if (e.target.closest?.('input, select, textarea')) return;
    const key = { ArrowLeft: 'prev', ArrowRight: 'next', Home: 'start', End: 'end' }[e.key];
    const n = Number(e.key);
    if (key) step[key]();
    else if (n >= 1 && n <= moves.length) { play(moves[n - 1].san); return; }
    else return;
    e.preventDefault();
    draw();
  };

  draw();
  return node;
}
