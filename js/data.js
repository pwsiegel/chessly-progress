/**
 * Bundle loading and app mode.
 *
 * A build is "local" exactly when it shipped the course bundle. A public build
 * has no courses.json, so the fetch 404s and every training route stays hidden.
 * Mode is therefore a property of the data, never a flag someone can flip.
 *
 * Stats bundles come from Firestore when the build names a project
 * (`firestore.json`, public build), so a sync is live without a redeploy;
 * otherwise from the build's own files (local build).
 */

import { speedFilter } from './prefs.js';

const DATA = 'data';

export const state = {
  meta: null,        // public.json: settings, accounts, course metadata
  account: null,     // the loaded account bundle
  accountKey: null,
  courses: null,     // courses.json, or null in a public build
  local: false,
};

let firestoreProject = null;

async function getJSON(path) {
  const resp = await fetch(path, { cache: 'no-cache' });
  if (!resp.ok) throw new Error(`${path}: ${resp.status}`);
  return resp.json();
}

/** A stats bundle by its build path, e.g. `public.json`. */
async function getStats(name) {
  if (!firestoreProject) return getJSON(`${DATA}/${name}`);
  const doc = name.replace(/\.json$/, '').replaceAll('/', '--');
  const { fields } = await getJSON('https://firestore.googleapis.com/v1/projects/' +
    `${firestoreProject}/databases/(default)/documents/stats/${doc}`);
  return JSON.parse(fields.json.stringValue);
}

export async function boot() {
  try {
    firestoreProject = (await getJSON(`${DATA}/firestore.json`)).projectId;
  } catch {
    firestoreProject = null;
  }
  state.meta = await getStats('public.json');
  try {
    state.courses = await getJSON(`${DATA}/courses.json`);
    state.local = true;
  } catch {
    state.courses = null;
    state.local = false;
  }
  const wanted = new URLSearchParams(location.search).get('account');
  const keys = state.meta.accounts.map((a) => a.key);
  await selectAccount(keys.includes(wanted) ? wanted : keys[0]);
}

export async function selectAccount(key) {
  const entry = state.meta.accounts.find((a) => a.key === key);
  if (!entry) throw new Error(`unknown account ${key}`);
  state.account = await getStats(entry.file);
  state.accountKey = key;
}

export const courseList = () => state.meta.courses;

/** A course by slug: tracked ones from the stats, then (local build) any captured course. */
export const courseBySlug = (slug) =>
  state.meta.courses.find((c) => c.slug === slug)
  || lineCourses().find((c) => c.slug === slug) || null;

/** Every course with lines in this build, tracked or not; empty in a public build. */
export const lineCourses = () => (state.courses ? Object.values(state.courses.courses) : []);

export const courseById = (id) =>
  state.meta.courses.find((c) => c.id === id) || null;

/** The time controls this build tracks, in configured order. */
export const timeControls = () => state.meta.settings.timeControls || [];

/** The account's progress, summary, and deviations under the time-control filter. */
export function view() {
  return state.account.views[speedFilter()] || state.account.views.all;
}

/** The account's games under the time-control filter. */
export function shownGames() {
  const speed = speedFilter();
  return speed in state.account.views && speed !== 'all'
    ? state.account.games.filter((g) => g.speed === speed)
    : state.account.games;
}

/** Per-account progress for a course. */
export const progressFor = (courseId) => view().courses[courseId] || null;

/** Course lines, present only in a local build. */
export const linesFor = (courseId) =>
  state.courses ? state.courses.courses[courseId] || null : null;

export const variationsFor = (courseId) => (linesFor(courseId) || {}).variations || [];

export function variationById(courseId, variationId) {
  return variationsFor(courseId).find((v) => v.id === variationId) || null;
}

/** Games referenced by an index list in the account bundle. */
export const gamesAt = (indices) => (indices || []).map((i) => state.account.games[i]);

/** "Ch 9 · The English Opening", without the "Chapter 9:" prefix course names repeat. */
export const chapterLabel = (num, name) => `Ch ${num} · ${name.replace(/^Chapter \d+:\s*/, '')}`;

export const label = (v) => `Ch ${v.ch} · St ${v.st} · #${v.i}`;
