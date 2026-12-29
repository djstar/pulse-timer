// Structured workouts: WOD / custom EMOM and interval loops.
// Pure parsing and plan mapping — no DOM — so it can be unit-tested.

import { compileInterval, replaceRunPlan, normalize } from './engine.js';

export const WOD_URL = 'wod.json';

const DEFAULT_TIMING = {
  prepSec: 10,
  workSec: 60,
  restSec: 0,
  coolSec: 0,
  loops: 1,
  loop: true,
  workMode: 'timed',
};

const clip = (s, n) => String(s ?? '').trim().slice(0, n);
const toInt = (n, min, max, fallback) => {
  const v = Math.round(Number(n));
  if (!Number.isFinite(v)) return fallback;
  return Math.max(min, Math.min(max, v));
};

export function emptyMovement() {
  return { name: '', reps: '', weight: '', notes: '' };
}

export function normalizeMovement(raw = {}) {
  if (typeof raw === 'string') return parseMovementLine(raw);
  return {
    name: clip(raw.name ?? raw.movement ?? raw.exercise ?? '', 80),
    reps: clip(raw.reps ?? raw.target ?? raw.rep ?? '', 40),
    weight: clip(raw.weight ?? raw.load ?? '', 40),
    notes: clip(raw.notes ?? raw.note ?? raw.alt ?? '', 160),
  };
}

export function normalizeTiming(raw = {}) {
  const workMode = raw.workMode === 'open' ? 'open' : 'timed';
  return {
    prepSec: toInt(raw.prepSec, 0, 600, DEFAULT_TIMING.prepSec),
    workSec: toInt(raw.workSec ?? raw.intervalSec ?? raw.minuteSec, 1, 3600, DEFAULT_TIMING.workSec),
    restSec: toInt(raw.restSec, 0, 3600, DEFAULT_TIMING.restSec),
    coolSec: toInt(raw.coolSec, 0, 3600, DEFAULT_TIMING.coolSec),
    loops: toInt(raw.loops ?? raw.rounds ?? raw.sets, 1, 99, DEFAULT_TIMING.loops),
    loop: raw.loop !== false && raw.sequential !== true,
    workMode,
  };
}

export function normalizeWorkout(raw = {}) {
  const movements = (Array.isArray(raw.movements) ? raw.movements : [])
    .map(normalizeMovement)
    .filter((m) => m.name || m.reps || m.weight || m.notes);
  const timing = normalizeTiming(raw.timing ?? raw);
  if (!movements.length && raw.rounds && !raw.timing?.loops && !raw.loops) {
    timing.loops = toInt(raw.rounds, 1, 99, timing.loops);
    timing.loop = false;
  }
  return {
    title: clip(raw.title ?? raw.name ?? 'Workout', 60) || 'Workout',
    notes: clip(raw.notes ?? raw.note ?? '', 240),
    date: clip(raw.date ?? '', 20),
    timing,
    movements: movements.length ? movements : [emptyMovement()],
  };
}

export function cloneWorkout(workout) {
  return normalizeWorkout(JSON.parse(JSON.stringify(workout)));
}

/** Expand a looping or sequential movement list into one slot per work interval. */
export function expandSlots(workout) {
  const w = normalizeWorkout(workout);
  const moves = w.movements;
  const loops = w.timing.loop ? w.timing.loops : 1;
  const slots = [];
  for (let loop = 1; loop <= loops; loop++) {
    for (let i = 0; i < moves.length; i++) {
      slots.push({
        ...moves[i],
        loop,
        loops,
        slot: i + 1,
        slots: moves.length,
        workIndex: slots.length,
      });
    }
  }
  return slots;
}

export function workoutToCfg(workout) {
  const w = normalizeWorkout(workout);
  const slots = expandSlots(w);
  return {
    prepSec: w.timing.prepSec,
    workSec: w.timing.workSec,
    restSec: w.timing.restSec,
    rounds: Math.max(1, slots.length),
    cycles: 1,
    setRestSec: 0,
    coolSec: w.timing.coolSec,
    workMode: w.timing.workMode,
    movements: slots,
    workout: w,
  };
}

export function compileWorkout(workout) {
  const w = normalizeWorkout(workout);
  const cfg = workoutToCfg(w);
  return { workout: w, cfg, segments: compileInterval(cfg), name: w.title };
}

export function movementLabel(movement) {
  if (!movement) return '';
  const head = [movement.reps, movement.name].filter(Boolean).join(' ');
  const tail = [movement.weight, movement.notes].filter(Boolean).join(' · ');
  return tail ? `${head} · ${tail}` : head;
}

export function slotHeading(slot) {
  if (!slot) return '';
  if (slot.loops > 1) return `Round ${slot.loop} · Min ${slot.slot}`;
  return `Min ${slot.slot}`;
}

export function workoutSummary(workout) {
  const w = normalizeWorkout(workout);
  const slots = expandSlots(w);
  const mins = Math.round((slots.length * w.timing.workSec + Math.max(0, slots.length - 1) * w.timing.restSec) / 60);
  const loop = w.timing.loop && w.movements.length > 1
    ? `${w.movements.length}-move loop × ${w.timing.loops}`
    : `${slots.length} intervals`;
  return `${mins} min · ${loop}`;
}

// ---------------------------------------------------------------- parsing

export function parseMovementLine(line) {
  let text = String(line ?? '').trim();
  text = text.replace(/^(?:min(?:ute)?|station|move(?:ment)?)\s*\d+\s*[:.)]\s*/i, '');
  text = text.replace(/^\d+\s*[:.)]\s*/, '');
  const movement = emptyMovement();
  if (!text) return movement;

  const paren = text.match(/^(.*?)\s*\((.+)\)\s*$/);
  let main = text;
  if (paren) {
    main = paren[1].trim();
    const inside = paren[2].trim();
    if (/\b(\d+\s*(lb|kg)|pounds?)\b/i.test(inside) && !movement.weight) {
      const wm = inside.match(/(\d+(?:\.\d+)?\s*(?:lb|kg|pounds?))/i);
      if (wm) movement.weight = wm[1].replace(/\s+/g, ' ');
      const rest = inside.replace(wm?.[0] ?? '', '').replace(/^[,;\s]+|[,;\s]+$/g, '');
      movement.notes = rest || movement.notes;
    } else {
      movement.notes = inside;
    }
  }

  const weighted = main.match(/^(.*?)\s+[·•\-–]\s+(\d+(?:\.\d+)?\s*(?:lb|kg|pounds?))\s*$/i);
  if (weighted) {
    main = weighted[1].trim();
    movement.weight = weighted[2].replace(/\s+/g, ' ');
  }

  const repsFirst = main.match(/^(\d+(?:\s*[–\-to]+\s*\d+)?(?:\s*\/\s*side)?)\s+(.+)$/i);
  if (repsFirst) {
    movement.reps = repsFirst[1].replace(/\s+/g, '');
    movement.name = repsFirst[2].trim();
  } else {
    movement.name = main;
  }
  return normalizeMovement(movement);
}

function parseJsonWorkout(text) {
  const data = JSON.parse(text);
  if (data?.workout) return normalizeWorkout(data.workout);
  if (data?.wod && typeof data.wod === 'object') return normalizeWorkout(data.wod);
  return normalizeWorkout(data);
}

function parsePlainWorkout(text) {
  const lines = String(text).split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const raw = { title: '', notes: '', timing: { ...DEFAULT_TIMING }, movements: [] };
  let sawEmom = false;
  let totalMin = 0;
  let rounds = 0;
  const noteLines = [];

  for (const line of lines) {
    if (/^emom\b/i.test(line) || /\bemom\b/i.test(line)) {
      sawEmom = true;
      raw.timing.workSec = 60;
      raw.timing.restSec = 0;
      const n = line.match(/(\d+)\s*(?:min|minutes?)?/i);
      if (n && /emom\s*\d+/i.test(line)) totalMin = Number(n[1]);
    }
    if (/^tabata\b/i.test(line)) {
      raw.timing.workSec = 20;
      raw.timing.restSec = 10;
      raw.timing.prepSec = 10;
    }
    const roundMatch = line.match(/(\d+)\s*(?:rounds?|loops?|sets?)\b/i);
    if (roundMatch) rounds = Number(roundMatch[1]);
    const minMatch = line.match(/(\d+)\s*(?:min|minutes)\b/i);
    if (minMatch && !/^(?:min(?:ute)?)\s*\d+/i.test(line)) totalMin = Number(minMatch[1]);

    const workRest = line.match(/(\d+)\s*[\/x×]\s*(\d+)/i);
    if (workRest && /work|rest|tabata|interval/i.test(line)) {
      raw.timing.workSec = Number(workRest[1]);
      raw.timing.restSec = Number(workRest[2]);
    }

    if (/^(?:min(?:ute)?|station)\s*\d+\s*[:.\-–)]/i.test(line) || /^\d+\s*[:.\-–)]\s+\S/.test(line)) {
      raw.movements.push(parseMovementLine(line));
      continue;
    }
    if (!raw.title && !/^(emom|tabata|\d+\s*(min|rounds?|loops?))/i.test(line)) {
      raw.title = line.replace(/^#+\s*/, '');
      continue;
    }
    if (!/^(emom|tabata)\b/i.test(line) && !roundMatch && !minMatch) noteLines.push(line);
  }

  if (!raw.movements.length) {
    for (const line of lines) {
      if (line === raw.title) continue;
      if (/^(emom|tabata)\b/i.test(line)) continue;
      if (/^\d+\s*(rounds?|loops?|min)/i.test(line)) continue;
      raw.movements.push(parseMovementLine(line));
    }
  }

  if (rounds) {
    raw.timing.loops = rounds;
    raw.timing.loop = true;
  } else if (sawEmom && totalMin && raw.movements.length) {
    raw.timing.loops = Math.max(1, Math.round(totalMin / raw.movements.length));
    raw.timing.loop = raw.movements.length > 1;
  } else if (raw.movements.length) {
    raw.timing.loop = false;
    raw.timing.loops = 1;
  }
  if (sawEmom) {
    raw.timing.workSec = 60;
    raw.timing.restSec = 0;
  }
  if (!raw.title) raw.title = sawEmom ? 'Custom EMOM' : 'Custom workout';
  raw.notes = noteLines.join(' ');
  return normalizeWorkout(raw);
}

/** Parse JSON, plain-text EMOM lines, or a previously encoded payload. */
export function parseWorkout(input) {
  const text = String(input ?? '').trim();
  if (!text) throw new Error('Nothing to import');
  if (text.startsWith('{') || text.startsWith('[')) {
    const parsed = parseJsonWorkout(text);
    if (!parsed.movements.some((m) => m.name)) throw new Error('JSON workout has no movements');
    return parsed;
  }
  return parsePlainWorkout(text);
}

// ---------------------------------------------------------------- URL / deep link

function bytesToB64(bytes) {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

function b64ToBytes(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function encodeWorkout(workout) {
  const json = JSON.stringify(normalizeWorkout(workout));
  const b64 = bytesToB64(new TextEncoder().encode(json));
  return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function decodeWorkout(payload) {
  const raw = String(payload ?? '').trim();
  if (!raw) throw new Error('Empty workout link');
  const asJson = (text) => {
    const t = text.trim();
    if (t.startsWith('{') || t.startsWith('[')) return parseWorkout(t);
    return null;
  };
  const direct = asJson(raw);
  if (direct) return direct;
  try {
    const uri = asJson(decodeURIComponent(raw));
    if (uri) return uri;
  } catch { /* not URI-encoded JSON */ }
  const padded = raw.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (raw.length % 4)) % 4);
  const json = new TextDecoder().decode(b64ToBytes(padded));
  return parseWorkout(json);
}

export function workoutShareUrl(workout, baseHref = 'https://example.invalid/') {
  const url = new URL(baseHref, 'https://example.invalid/');
  url.search = '';
  url.hash = `w=${encodeWorkout(workout)}`;
  return url.toString();
}

/**
 * Read a workout deep link.
 * Supports #wod, ?wod=1, #w=<payload>, ?w=<payload>, #workout=<json>.
 * Returns { kind: 'wod' } or { kind: 'workout', workout }.
 */
export function parseWorkoutLink(href) {
  const url = new URL(href, 'https://example.invalid/');
  const hash = url.hash.startsWith('#') ? url.hash.slice(1) : url.hash;
  const hashParams = new URLSearchParams(hash.includes('=') ? hash : '');
  const flag = (url.searchParams.get('wod') || hashParams.get('wod') || (hash === 'wod' ? '1' : '')).toLowerCase();
  if (flag === '1' || flag === 'true' || hash === 'wod') return { kind: 'wod' };

  const payload = url.searchParams.get('w')
    || url.searchParams.get('workout')
    || hashParams.get('w')
    || hashParams.get('workout')
    || (hash.startsWith('w=') ? hash.slice(2) : '');
  if (!payload) return null;
  return { kind: 'workout', workout: decodeWorkout(payload) };
}

export async function fetchWod(fetchImpl = fetch) {
  const res = await fetchImpl(WOD_URL, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`WOD request failed (${res.status})`);
  return parseWorkout(await res.text());
}

// ---------------------------------------------------------------- live run edits

export function workSegments(run) {
  return (run.segments ?? []).filter((s) => s.phase === 'work');
}

export function workoutFromRun(run) {
  if (run.workout) return cloneWorkout(run.workout);
  const works = workSegments(run);
  return normalizeWorkout({
    title: run.name,
    timing: {
      prepSec: run.cfg?.prepSec ?? 0,
      workSec: run.cfg?.workSec ?? 60,
      restSec: run.cfg?.restSec ?? 0,
      coolSec: run.cfg?.coolSec ?? 0,
      loops: 1,
      loop: false,
      workMode: run.cfg?.workMode ?? 'timed',
    },
    movements: works.map((s) => s.movement ?? { name: `Round ${s.round}` }),
  });
}

function movementsFromSegments(segments) {
  return segments.filter((s) => s.phase === 'work').map((s) => s.movement ?? emptyMovement());
}

/** Change one work interval's movement without moving the clock. */
export function editRunMovement(run, workIndex, patch, now) {
  const r = normalize(run, now);
  let seen = -1;
  const segments = r.segments.map((seg) => {
    if (seg.phase !== 'work') return seg;
    seen++;
    if (seen !== workIndex) return seg;
    return { ...seg, movement: normalizeMovement({ ...(seg.movement ?? emptyMovement()), ...patch }) };
  });
  const cfg = { ...r.cfg, movements: movementsFromSegments(segments) };
  return replaceRunPlan(r, { cfg, segments, name: r.name, workout: r.workout }, now);
}

/**
 * Change loop count (or sequential length) while keeping elapsed time.
 * Existing per-minute edits are preserved for overlapping intervals; new
 * rounds copy the original workout template.
 */
export function setRunLoops(run, loops, now) {
  const r = normalize(run, now);
  if (!r.workout) {
    const cfg = { ...r.cfg, rounds: toInt(loops, 1, 99, r.cfg?.rounds ?? 1) };
    return replaceRunPlan(r, { cfg, segments: compileInterval(cfg), name: r.name, workout: null }, now);
  }
  const base = workoutFromRun(r);
  const nextLoops = toInt(loops, 1, 99, base.timing.loops);
  const workout = { ...base, timing: { ...base.timing, loops: nextLoops, loop: base.timing.loop || nextLoops > 1 } };
  const compiled = compileWorkout(workout);
  const prevMoves = movementsFromSegments(r.segments);
  let i = 0;
  const segments = compiled.segments.map((seg) => {
    if (seg.phase !== 'work') return seg;
    const movement = prevMoves[i] ?? seg.movement;
    const next = { ...seg, movement };
    i++;
    return next;
  });
  const cfg = { ...compiled.cfg, movements: movementsFromSegments(segments), workout };
  // Keep the current segment. Remapping from elapsed would undo Skip.
  return replaceRunPlan(r, { cfg, segments, name: r.name, workout }, now);
}

/** Replace the running workout, keeping elapsed session time. */
export function swapRunWorkout(run, workout, now) {
  const compiled = compileWorkout(workout);
  return replaceRunPlan(run, {
    cfg: compiled.cfg,
    segments: compiled.segments,
    name: compiled.name,
    workout: compiled.workout,
  }, now, { remap: true });
}

export function currentAndNextMovement(view) {
  const works = workSegments(view.run);
  const current = view.seg?.phase === 'work' ? view.seg.movement ?? null : null;
  let next = null;
  if (view.seg?.phase === 'work') {
    next = works[(view.seg.workIndex ?? 0) + 1]?.movement ?? null;
  } else {
    const upcoming = view.run.segments.slice(view.run.index + 1).find((s) => s.phase === 'work');
    next = upcoming?.movement ?? works[0]?.movement ?? null;
    if (view.seg?.phase === 'prep') next = works[0]?.movement ?? next;
  }
  return { current, next, currentWork: view.seg?.phase === 'work' ? view.seg : null };
}

export function historyDetail(run, { completed, worksDone }) {
  const works = workSegments(run);
  const names = [...new Set(works.map((s) => s.movement?.name).filter(Boolean))];
  const moveBit = names.length ? ` · ${names.slice(0, 4).join(', ')}${names.length > 4 ? '…' : ''}` : '';
  const prefix = completed ? 'Completed' : 'Ended early';
  const count = completed ? `${works.length} work intervals` : `${worksDone} work intervals done`;
  return `${prefix} · ${count}${moveBit}`;
}
