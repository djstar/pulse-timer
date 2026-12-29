import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { startRun, runView, pauseRun, skipRun, runElapsed, phaseSpeech } from './engine.js';
import {
  parseWorkout, parseWorkoutLink, encodeWorkout, decodeWorkout, workoutShareUrl,
  expandSlots, compileWorkout, editRunMovement, setRunLoops, swapRunWorkout,
  currentAndNextMovement, workoutSummary, fetchWod,
} from './workout.js';

const T0 = 1_700_000_000_000;

const WOD_TEXT = `Push/Pull/Quads/Core EMOM
20 min
5 rounds
Min 1: 12-15 push-ups
Min 2: 8-10/side single-arm KB row (53 lb, braced)
Min 3: 10-12 goblet squats (53 lb)
Min 4: 8/side plank pull-throughs (35 lb)`;

test('seed WOD JSON parses into a 4-move loop × 5', async () => {
  const raw = await readFile(new URL('./wod.json', import.meta.url), 'utf8');
  const wod = parseWorkout(raw);
  assert.equal(wod.title, 'Strength + fat-burn EMOM');
  assert.equal(wod.date, '2026-12-28');
  assert.equal(wod.timing.workSec, 60);
  assert.equal(wod.timing.loops, 5);
  assert.equal(wod.movements.length, 4);
  assert.match(wod.movements[0].name, /Goblet squats/);
  assert.match(wod.movements[0].weight, /53/);
  assert.match(wod.notes, /6th round/);
  const slots = expandSlots(wod);
  assert.equal(slots.length, 20);
  assert.match(slots[0].name, /Goblet squats/);
  assert.match(slots[4].name, /Goblet squats/);
  assert.equal(slots[4].loop, 2);
  assert.equal(slots[19].name, 'Fast swings');
  assert.equal(slots[19].weight, '53 lb');
  assert.equal(workoutSummary(wod), '20 min · 4-move loop × 5');
});

test('plain-text EMOM lines parse movements, rounds, and weights', () => {
  const w = parseWorkout(WOD_TEXT);
  assert.equal(w.title, 'Push/Pull/Quads/Core EMOM');
  assert.equal(w.timing.workSec, 60);
  assert.equal(w.timing.loops, 5);
  assert.equal(w.movements.length, 4);
  assert.equal(w.movements[0].reps, '12-15');
  assert.equal(w.movements[0].name, 'push-ups');
  assert.equal(w.movements[1].weight, '53 lb');
  assert.match(w.movements[1].notes, /braced/);
  assert.equal(expandSlots(w).length, 20);
});

test('JSON import accepts a workout object or a { workout } wrapper', () => {
  const inner = {
    title: 'Core',
    timing: { workSec: 40, restSec: 20, loops: 2, loop: true },
    movements: [{ name: 'Dead bug', reps: '8/side' }],
  };
  assert.equal(parseWorkout(JSON.stringify(inner)).movements[0].name, 'Dead bug');
  assert.equal(parseWorkout(JSON.stringify({ workout: inner })).title, 'Core');
});

test('deep link round-trips a workout through hash and query forms', () => {
  const w = parseWorkout(WOD_TEXT);
  const encoded = encodeWorkout(w);
  const fromHash = parseWorkoutLink(`https://djstar.github.io/pulse-timer/#w=${encoded}`);
  assert.equal(fromHash.kind, 'workout');
  assert.equal(fromHash.workout.movements[2].name, 'goblet squats');
  const share = workoutShareUrl(w, 'https://djstar.github.io/pulse-timer/');
  assert.match(share, /#w=/);
  const fromShare = parseWorkoutLink(share);
  assert.equal(fromShare.workout.title, w.title);
  const wodFlag = parseWorkoutLink('https://djstar.github.io/pulse-timer/#wod');
  assert.deepEqual(wodFlag, { kind: 'wod' });
  const query = parseWorkoutLink('https://djstar.github.io/pulse-timer/?wod=1');
  assert.deepEqual(query, { kind: 'wod' });
  const jsonQuery = parseWorkoutLink(`https://example.test/?workout=${encodeURIComponent(JSON.stringify(w))}`);
  assert.equal(jsonQuery.workout.movements.length, 4);
  assert.equal(decodeWorkout(encoded).title, w.title);
});

test('repeating-loop mapping assigns each EMOM minute a movement', () => {
  const compiled = compileWorkout(parseWorkout(WOD_TEXT));
  const works = compiled.segments.filter((s) => s.phase === 'work');
  assert.equal(works.length, 20);
  assert.equal(works[0].movement.name, 'push-ups');
  assert.equal(works[1].movement.name, 'single-arm KB row');
  assert.equal(works[3].round, 4);
  assert.equal(works[4].movement.name, 'push-ups');
  assert.equal(compiled.cfg.rounds, 20);
  const sequential = compileWorkout({
    title: 'Once',
    timing: { loop: false, workSec: 60, prepSec: 0 },
    movements: [{ name: 'A' }, { name: 'B' }, { name: 'C' }],
  });
  assert.deepEqual(sequential.segments.filter((s) => s.phase === 'work').map((s) => s.movement.name), ['A', 'B', 'C']);
});

test('spoken work cues include the movement when one is prescribed', () => {
  assert.equal(phaseSpeech({ phase: 'work', round: 3, rounds: 8, cycle: 1, cycles: 1 }), 'Round 3. Work');
  const spoken = phaseSpeech({
    phase: 'work', round: 1, rounds: 20, cycle: 1, cycles: 1,
    movement: { name: 'Push-ups', reps: '12–15', notes: 'or floor press' },
  });
  assert.match(spoken, /Round 1/);
  assert.match(spoken, /12 to 15/);
  assert.match(spoken, /Push-ups/);
});

test('live movement edit keeps elapsed time and updates the current slot', () => {
  const compiled = compileWorkout({
    title: 'EMOM',
    timing: { prepSec: 0, workSec: 60, restSec: 0, loops: 5, loop: true },
    movements: [{ name: 'Swing', reps: '10' }, { name: 'Push-up', reps: '12' }],
  });
  let run = startRun(compiled.cfg, compiled.name, T0, compiled.segments);
  run = { ...run, workout: compiled.workout };
  const before = runElapsed(run, T0 + 15_000);
  run = editRunMovement(run, 0, { reps: '20', name: 'Swing' }, T0 + 15_000);
  const v = runView(run, T0 + 15_000);
  assert.equal(runElapsed(run, T0 + 15_000), before);
  assert.equal(v.seg.phase, 'work');
  assert.equal(v.seg.movement.reps, '20');
  assert.equal(v.paused, false);
  assert.ok(run.revision > 0);
  const { current, next } = currentAndNextMovement(v);
  assert.equal(current.reps, '20');
  assert.equal(next.name, 'Push-up');
});

test('adding a round mid-workout lengthens the plan without resetting the clock', () => {
  const compiled = compileWorkout({
    title: 'EMOM',
    timing: { prepSec: 0, workSec: 60, restSec: 0, loops: 5, loop: true },
    movements: [
      { name: 'Push-ups' }, { name: 'Row' }, { name: 'Squat' }, { name: 'Plank' },
    ],
  });
  let run = startRun(compiled.cfg, compiled.name, T0, compiled.segments);
  run = { ...run, workout: compiled.workout };
  assert.equal(run.segments.filter((s) => s.phase === 'work').length, 20);
  const elapsed = 5 * 60_000 + 10_000; // minute 6
  run = setRunLoops(run, 6, T0 + elapsed);
  const v = runView(run, T0 + elapsed);
  assert.equal(runElapsed(run, T0 + elapsed), elapsed);
  assert.equal(v.done, false);
  assert.equal(v.seg.movement.name, 'Row');
  assert.equal(run.segments.filter((s) => s.phase === 'work').length, 24);
  assert.equal(run.workout.timing.loops, 6);
});

test('swapping the workout mid-run keeps elapsed time and remaps the current minute', () => {
  const first = compileWorkout({
    title: 'First',
    timing: { prepSec: 0, workSec: 60, restSec: 0, loops: 2, loop: true },
    movements: [{ name: 'A' }, { name: 'B' }],
  });
  let run = startRun(first.cfg, first.name, T0, first.segments);
  run = { ...run, workout: first.workout };
  run = pauseRun(run, T0 + 90_000);
  const swapped = swapRunWorkout(run, {
    title: 'Second',
    timing: { prepSec: 0, workSec: 60, restSec: 0, loop: false },
    movements: [{ name: 'X' }, { name: 'Y' }, { name: 'Z' }],
  }, T0 + 90_000);
  const v = runView(swapped, T0 + 999_000);
  assert.equal(swapped.name, 'Second');
  assert.equal(runElapsed(swapped, T0 + 999_000), 90_000);
  assert.equal(v.paused, true);
  assert.equal(v.seg.movement.name, 'Y');
  assert.equal(v.segRemaining, 30_000);
});

test('fetchWod reads JSON through the provided fetch', async () => {
  const wod = await fetchWod(async () => ({
    ok: true,
    text: async () => readFile(new URL('./wod.json', import.meta.url), 'utf8'),
  }));
  assert.equal(wod.movements.length, 4);
  assert.equal(wod.movements[3].name, 'Fast swings');
  assert.equal(wod.movements[3].weight, '53 lb');
  assert.equal(wod.movements[3].reps, '15');
});

test('adding a round after Skip stays on the current work minute', () => {
  const compiled = compileWorkout({
    title: 'EMOM',
    timing: { prepSec: 10, workSec: 60, restSec: 0, loops: 5, loop: true },
    movements: [{ name: 'Squat' }, { name: 'Push-up' }, { name: 'Row' }, { name: 'Swing' }],
  });
  let run = startRun(compiled.cfg, compiled.name, T0, compiled.segments);
  run = { ...run, workout: compiled.workout };
  run = skipRun(run, T0 + 1_000);
  assert.equal(runView(run, T0 + 1_000).seg.phase, 'work');
  run = setRunLoops(run, 6, T0 + 2_000);
  const v = runView(run, T0 + 2_000);
  assert.equal(v.seg.phase, 'work');
  assert.equal(v.seg.movement.name, 'Squat');
  assert.equal(run.segments.filter((s) => s.phase === 'work').length, 24);
  assert.equal(runElapsed(run, T0 + 2_000), 2_000);
});

test('optional 6th WOD round expands the seed loop to 24 minutes', async () => {
  const wod = parseWorkout(await readFile(new URL('./wod.json', import.meta.url), 'utf8'));
  const six = compileWorkout({ ...wod, timing: { ...wod.timing, loops: 6 } });
  assert.equal(six.segments.filter((s) => s.phase === 'work').length, 24);
  assert.equal(workoutSummary({ ...wod, timing: { ...wod.timing, loops: 6 } }), '24 min · 4-move loop × 6');
});
