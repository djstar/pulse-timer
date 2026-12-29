import * as E from './engine.js';
import { CuePlayer } from './audio.js';
import * as W from './workout.js';

const STORE_KEY = 'workout-timer.v1';
const CUE_HORIZON_MS = 2500;
const HISTORY_CAP = 500;

const BUILTIN_PRESETS = [
  { id: 'tabata', name: 'Tabata', cfg: { prepSec: 10, workSec: 20, restSec: 10, rounds: 8, cycles: 1, setRestSec: 60, coolSec: 0, workMode: 'timed' } },
  { id: 'hiit', name: 'HIIT 40/20', cfg: { prepSec: 10, workSec: 40, restSec: 20, rounds: 10, cycles: 1, setRestSec: 60, coolSec: 0, workMode: 'timed' } },
  { id: 'emom', name: 'EMOM 10', cfg: { prepSec: 10, workSec: 60, restSec: 0, rounds: 10, cycles: 1, setRestSec: 0, coolSec: 0, workMode: 'timed' } },
  { id: 'boxing', name: 'Boxing rounds', cfg: { prepSec: 10, workSec: 180, restSec: 60, rounds: 12, cycles: 1, setRestSec: 0, coolSec: 0, workMode: 'timed' } },
  { id: 'sets', name: 'Sets & rest', cfg: { prepSec: 5, workSec: 60, restSec: 90, rounds: 5, cycles: 1, setRestSec: 0, coolSec: 0, workMode: 'open' } },
];

const FIELDS = [
  { key: 'prepSec', label: 'Get ready', unit: 's', step: 5, min: 0 },
  { key: 'workSec', label: 'Work', unit: 's', step: 5, min: 1 },
  { key: 'restSec', label: 'Rest', unit: 's', step: 5, min: 0 },
  { key: 'rounds', label: 'Rounds', unit: '', step: 1, min: 1 },
  { key: 'cycles', label: 'Sets', unit: '', step: 1, min: 1, hint: 'Repeat all rounds this many times' },
  { key: 'setRestSec', label: 'Rest between sets', unit: 's', step: 15, min: 0, hint: 'Only used with 2 or more sets' },
  { key: 'coolSec', label: 'Cool down', unit: 's', step: 15, min: 0 },
];

const ICON = {
  play: '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M7 4v16l13-8z"/></svg>',
  pause: '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M6 4h4v16H6zm8 0h4v16h-4z"/></svg>',
  lap: '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M5 3h2v18H5zm3 1h11l-2.5 4L19 12H8z"/></svg>',
  reset: '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M12 5V1L7 6l5 5V7a5 5 0 1 1-5 5H5a7 7 0 1 0 7-7z"/></svg>',
  trash: '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M9 3h6l1 2h4v2H4V5h4zm-3 6h12l-1 12H7z"/></svg>',
  plus: '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M11 5h2v6h6v2h-6v6h-2v-6H5v-2h6z"/></svg>',
  minus: '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M5 11h14v2H5z"/></svg>',
  skip: '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M5 5v14l10-7zm11 0h3v14h-3z"/></svg>',
  back: '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M19 5v14L9 12zM5 5h3v14H5z"/></svg>',
  lock: '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M7 10V7a5 5 0 0 1 10 0v3h1v11H6V10zm2 0h6V7a3 3 0 0 0-6 0z"/></svg>',
  check: '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="m9 16.2-4.2-4.2-1.4 1.4L9 19 21 7l-1.4-1.4z"/></svg>',
  // Phase icons: shape differs per phase, so colour is never the only signal.
  work: '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M13 2 4 14h7l-1 8 9-12h-7z"/></svg>',
  rest: '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M12 3a9 9 0 1 0 9 9c0-.5 0-1-.1-1.4A5.5 5.5 0 0 1 13.4 3.1 9 9 0 0 0 12 3z"/></svg>',
  prep: '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm1 15h-2v-2h2zm0-4h-2V7h2z"/></svg>',
  setrest: '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M3 18h18v2H3zm2-9h4v7H5zm5-4h4v11h-4zm5 7h4v4h-4z"/></svg>',
  cool: '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M11 2h2v4.6l3.3-2 1 1.7L13 9v2h2l2.7-4.3 1.7 1-2 3.3H22v2h-4.6l2 3.3-1.7 1L15 13h-2v2l4.3 2.7-1 1.7-3.3-2V22h-2v-4.6l-3.3 2-1-1.7L11 15v-2H9l-2.7 4.3-1.7-1 2-3.3H2v-2h4.6l-2-3.3 1.7-1L9 11h2V9L6.7 6.3l1-1.7 3.3 2z"/></svg>',
  done: '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="m9 16.2-4.2-4.2-1.4 1.4L9 19 21 7l-1.4-1.4z"/></svg>',
};

const TAB_TITLES = { stopwatch: 'Stopwatch', interval: 'Tabata & intervals', timers: 'Timers', history: 'History' };

const $ = (sel, el = document) => el.querySelector(sel);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const uid = () => Math.random().toString(36).slice(2, 10);
const fmtSec = (s) => E.fmtCount(s * 1000);

// ---------------------------------------------------------------- state

function defaults() {
  return {
    version: 1,
    tab: 'stopwatch',
    swCounter: 1,
    stopwatches: [{ ...E.newStopwatch(uid(), 'Stopwatch 1') }],
    timers: [],
    customPresets: [],
    draft: { presetId: 'tabata', name: 'Tabata', cfg: { ...BUILTIN_PRESETS[0].cfg }, workout: null },
    wod: null,
    wodStatus: '',
    run: null,
    history: [],
    settings: { sound: true, voice: true, beeps: true, volume: 0.8, flash: true, wake: true, soundMode: 'always' },
    settingsRev: 3,
  };
}

function load() {
  const base = defaults();
  try {
    const saved = JSON.parse(localStorage.getItem(STORE_KEY));
    if (saved?.version === 1) {
      const settings = { ...base.settings, ...saved.settings };
      // Rev 2: cues default to audible on silent. Earlier saves stored the old 'mix' default.
      if ((saved.settingsRev ?? 1) < 2) settings.soundMode = 'always';
      if (settings.sound == null) settings.sound = !!(settings.beeps || settings.voice);
      return { ...base, ...saved, settings, settingsRev: 3 };
    }
  } catch { /* storage blocked or corrupt: start fresh */ }
  return base;
}

let state = load();
const ui = { locked: false, settingsOpen: false, swMarks: {}, liveEdit: false, liveSlot: 0, pasteOpen: false };
const player = new CuePlayer();
player.configure(state.settings);

function save() {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(state));
  } catch { /* private mode or quota: keep running in memory */ }
}

function commit(mutate) {
  const next = mutate(state);
  if (next) state = next;
  save();
  render();
  syncCues();
  player.setActive(hasLiveCues());
  updateWakeLock();
}

function addHistory(h, entry) {
  return [{ id: uid(), ...entry }, ...h].slice(0, HISTORY_CAP);
}

const announcer = $('#announcer');
function announce(text) {
  announcer.textContent = '';
  setTimeout(() => { announcer.textContent = text; }, 50);
}

// ---------------------------------------------------------------- rendering

function render() {
  const active = document.activeElement?.dataset?.key;

  document.querySelectorAll('.tabbar [data-tab]').forEach((b) => {
    if (b.dataset.tab === state.tab) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  });
  $('#view-title').textContent = TAB_TITLES[state.tab];
  document.title = `${TAB_TITLES[state.tab]} · Workout Timer`;
  const soundBtn = $('#sound-btn');
  const soundOn = player.soundOn;
  soundBtn.setAttribute('aria-pressed', String(soundOn));
  soundBtn.setAttribute('aria-label', soundOn ? 'Sound on' : 'Sound off');
  soundBtn.innerHTML = soundOn
    ? '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M4 9v6h4l5 4V5L8 9H4zm12.5 3a3.5 3.5 0 0 0-1.8-3.1v6.2A3.5 3.5 0 0 0 16.5 12zM14 4.2v2.1a6 6 0 0 1 0 11.4v2.1a8 8 0 0 0 0-15.6z"/></svg>'
    : '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M4 9v6h4l5 4V5L8 9H4zm12.7 3 2.1-2.1-1.4-1.4L15.3 10.6 13.2 8.5l-1.4 1.4 2.1 2.1-2.1 2.1 1.4 1.4 2.1-2.1 2.1 2.1 1.4-1.4z"/></svg>';

  const main = $('#main');
  main.innerHTML = { stopwatch: viewStopwatch, interval: viewInterval, timers: viewTimers, history: viewHistory }[state.tab]();
  renderRun();
  frame(true);

  if (active) {
    const el = document.querySelector(`[data-key="${CSS.escape(active)}"]`);
    if (el && !el.disabled) el.focus({ preventScroll: true });
  }
}

function viewStopwatch() {
  const cards = state.stopwatches.map((sw) => {
    const running = sw.runningSince != null;
    const elapsed = E.swElapsed(sw, Date.now());
    const rows = E.lapRows(sw.laps);
    const every = sw.everyMin || 0;
    const laps = rows.length
      ? `<ol class="laps" aria-label="Laps, newest first">${rows.map((r) => `
          <li>
            <span>Lap ${r.n}${r.best ? '<span class="tag best">Fastest</span>' : ''}${r.worst ? '<span class="tag worst">Slowest</span>' : ''}</span>
            <span class="digits ${r.best ? 'best' : r.worst ? 'worst' : ''}">${E.fmtClock(r.split)}</span>
            <span class="digits muted">${E.fmtClock(r.total)}</span>
          </li>`).join('')}</ol>`
      : '';
    return `
      <article class="card" aria-label="${esc(sw.name)}">
        <div class="row spread">
          <button type="button" class="name-btn" data-action="sw-rename" data-id="${sw.id}" data-key="swn-${sw.id}" aria-label="${esc(sw.name)}, rename">${esc(sw.name)}</button>
          <button type="button" class="icon-btn" data-action="sw-delete" data-id="${sw.id}" data-key="swd-${sw.id}" aria-label="Delete ${esc(sw.name)}">${ICON.trash}</button>
        </div>
        <div class="digits sw-time" role="timer" data-live="sw:${sw.id}">${E.fmtClock(elapsed)}</div>
        ${sw.laps.length ? `<p class="muted" style="margin:0 0 .5rem">Current lap <span class="digits sw-lap-now" data-live="swlap:${sw.id}"></span></p>` : ''}
        <div class="row">
          <button type="button" class="btn ${running ? 'stop' : 'go'}" data-action="sw-toggle" data-id="${sw.id}" data-key="swt-${sw.id}">${running ? `${ICON.pause} Stop` : `${ICON.play} ${elapsed ? 'Resume' : 'Start'}`}</button>
          <button type="button" class="btn" data-action="sw-lap" data-id="${sw.id}" data-key="swl-${sw.id}" ${running ? '' : 'disabled'}>${ICON.lap} Lap</button>
          <button type="button" class="btn ghost" data-action="sw-reset" data-id="${sw.id}" data-key="swr-${sw.id}" ${elapsed ? '' : 'disabled'}>${ICON.reset} Reset</button>
        </div>
        <div class="field">
          <label for="swe-${sw.id}">Sound every <span class="muted">(minutes)</span><span class="hint">${every ? `Beeps and says the time every ${every === 1 ? 'minute' : `${every} minutes`}` : 'Off. Set above 0 to turn on'}</span></label>
          <span class="stepper">
            <button type="button" class="icon-btn" data-action="sw-every" data-id="${sw.id}" data-delta="-1" data-key="swe-dec-${sw.id}" aria-label="Decrease sound interval" ${every ? '' : 'disabled'}>${ICON.minus}</button>
            <input id="swe-${sw.id}" type="number" inputmode="numeric" min="0" max="${E.SW_EVERY_MAX_MIN}" step="1" value="${every}" data-sw-every="${sw.id}" data-key="swe-in-${sw.id}">
            <button type="button" class="icon-btn" data-action="sw-every" data-id="${sw.id}" data-delta="1" data-key="swe-inc-${sw.id}" aria-label="Increase sound interval" ${every >= E.SW_EVERY_MAX_MIN ? 'disabled' : ''}>${ICON.plus}</button>
          </span>
        </div>
        ${laps}
      </article>`;
  }).join('');
  return `
    ${cards || '<p class="empty">No stopwatches.</p>'}
    <p><button type="button" class="btn primary block" data-action="sw-add" data-key="sw-add">${ICON.plus} Add stopwatch</button></p>`;
}

function presetSummary(cfg) {
  const work = cfg.workMode === 'open' ? 'until done' : fmtSec(cfg.workSec);
  return `${work} / ${fmtSec(cfg.restSec)} × ${cfg.rounds}${cfg.cycles > 1 ? ` × ${cfg.cycles} sets` : ''}`;
}

function movementFields(m, i, prefix) {
  return `
    <div class="move-card" data-slot="${i}">
      <div class="row spread">
        <strong>Min ${i + 1}</strong>
        <button type="button" class="btn small ghost" data-action="${prefix}-del" data-index="${i}" data-key="${prefix}-del-${i}" aria-label="Remove minute ${i + 1}">Remove</button>
      </div>
      <div class="field"><label for="${prefix}-name-${i}">Movement</label><input id="${prefix}-name-${i}" class="text-input" data-move="${prefix}" data-index="${i}" data-field="name" data-key="${prefix}-name-${i}" value="${esc(m.name)}" autocomplete="off"></div>
      <div class="field"><label for="${prefix}-reps-${i}">Reps / target</label><input id="${prefix}-reps-${i}" class="text-input" data-move="${prefix}" data-index="${i}" data-field="reps" data-key="${prefix}-reps-${i}" value="${esc(m.reps)}" autocomplete="off"></div>
      <div class="field"><label for="${prefix}-weight-${i}">Weight</label><input id="${prefix}-weight-${i}" class="text-input" data-move="${prefix}" data-index="${i}" data-field="weight" data-key="${prefix}-weight-${i}" value="${esc(m.weight)}" autocomplete="off"></div>
      <div class="field"><label for="${prefix}-notes-${i}">Notes</label><input id="${prefix}-notes-${i}" class="text-input" data-move="${prefix}" data-index="${i}" data-field="notes" data-key="${prefix}-notes-${i}" value="${esc(m.notes)}" autocomplete="off"></div>
    </div>`;
}

function workoutBuilder(workout, prefix) {
  const w = W.normalizeWorkout(workout);
  return `
    <div class="card">
      <div class="field"><label for="${prefix}-title">Title</label><input id="${prefix}-title" class="text-input" data-wo="${prefix}" data-field="title" data-key="${prefix}-title" value="${esc(w.title)}"></div>
      <div class="field"><label for="${prefix}-notes">Notes</label><input id="${prefix}-notes" class="text-input" data-wo="${prefix}" data-field="notes" data-key="${prefix}-notes" value="${esc(w.notes)}"></div>
      <div class="field">
        <label for="${prefix}-loops">Rounds / loops<span class="hint">${w.timing.loop ? `${w.movements.length}-minute loop` : 'Play the list once'}</span></label>
        <span class="stepper">
          <button type="button" class="icon-btn" data-action="${prefix}-loops" data-delta="-1" data-key="${prefix}-loops-dec" aria-label="Decrease rounds" ${w.timing.loops <= 1 ? 'disabled' : ''}>${ICON.minus}</button>
          <input id="${prefix}-loops" type="number" inputmode="numeric" min="1" max="99" value="${w.timing.loops}" data-wo="${prefix}" data-field="loops" data-key="${prefix}-loops">
          <button type="button" class="icon-btn" data-action="${prefix}-loops" data-delta="1" data-key="${prefix}-loops-inc" aria-label="Increase rounds">${ICON.plus}</button>
        </span>
      </div>
      <label class="switch-row">Repeat movements as a loop <input type="checkbox" data-wo="${prefix}" data-field="loop" data-key="${prefix}-loop" ${w.timing.loop ? 'checked' : ''}></label>
    </div>
    <h3 class="section-title">Movements</h3>
    ${w.movements.map((m, i) => movementFields(m, i, prefix)).join('')}
    <p><button type="button" class="btn block" data-action="${prefix}-add" data-key="${prefix}-add">${ICON.plus} Add movement</button></p>`;
}

function viewInterval() {
  const d = state.draft;
  const presets = [...BUILTIN_PRESETS, ...state.customPresets];
  const compiled = d.workout ? W.compileWorkout(d.workout) : null;
  const segs = compiled ? compiled.segments : E.compileInterval(d.cfg);
  const total = E.plannedDuration(segs);
  const wod = state.wod;
  const fields = FIELDS.map((f) => {
    const v = d.cfg[f.key];
    const isWork = f.key === 'workSec';
    const disabled = isWork && d.cfg.workMode === 'open';
    const id = `f-${f.key}`;
    return `
      <div class="field">
        <label for="${id}">${f.label}${f.unit ? ` <span class="muted">(seconds)</span>` : ''}${f.hint ? `<span class="hint">${f.hint}</span>` : ''}
          ${f.unit && !disabled ? `<span class="hint">${fmtSec(v)}</span>` : ''}</label>
        <span class="stepper">
          <button type="button" class="icon-btn" data-action="step" data-field="${f.key}" data-delta="${-f.step}" data-key="dec-${f.key}" aria-label="Decrease ${f.label}" ${disabled || v <= f.min ? 'disabled' : ''}>${ICON.minus}</button>
          <input id="${id}" type="number" inputmode="numeric" min="${f.min}" step="1" value="${v}" data-field="${f.key}" data-key="in-${f.key}" ${disabled ? 'disabled' : ''}>
          <button type="button" class="icon-btn" data-action="step" data-field="${f.key}" data-delta="${f.step}" data-key="inc-${f.key}" aria-label="Increase ${f.label}" ${disabled ? 'disabled' : ''}>${ICON.plus}</button>
        </span>
      </div>
      ${isWork ? `
      <div class="field">
        <span id="wm-label"><strong>Work ends</strong><span class="hint">“When I tap” counts up for rep-based sets</span></span>
        <span class="seg-toggle" role="group" aria-labelledby="wm-label">
          <button type="button" data-action="workmode" data-mode="timed" data-key="wm-timed" aria-pressed="${d.cfg.workMode !== 'open'}">On time</button>
          <button type="button" data-action="workmode" data-mode="open" data-key="wm-open" aria-pressed="${d.cfg.workMode === 'open'}">When I tap</button>
        </span>
      </div>` : ''}`;
  }).join('');
  const isCustom = state.customPresets.some((p) => p.id === d.presetId);
  const wodMoves = wod ? wod.movements.map((m, i) => `<li><strong>Min ${i + 1}:</strong> ${esc(W.movementLabel(m))}</li>`).join('') : '';
  return `
    <section class="card wod-card" aria-labelledby="wod-h">
      <h2 class="section-title" id="wod-h" style="margin-top:0">Workout of the Day</h2>
      ${wod ? `
        <p class="wod-title"><strong>${esc(wod.title)}</strong>${wod.date ? ` <span class="muted">${esc(wod.date)}</span>` : ''}</p>
        <p class="muted">${esc(W.workoutSummary(wod))}</p>
        ${wod.notes ? `<p>${esc(wod.notes)}</p>` : ''}
        <ol class="wod-moves">${wodMoves}</ol>
        <div class="row">
          <button type="button" class="btn primary" data-action="wod-start" data-key="wod-start">${ICON.play} Start WOD</button>
          <button type="button" class="btn" data-action="wod-load" data-key="wod-load">Load into editor</button>
          <button type="button" class="btn ghost" data-action="wod-refresh" data-key="wod-refresh">Refresh</button>
        </div>` : `<p class="muted">${esc(state.wodStatus || 'Loading Workout of the Day…')}</p>
        <p><button type="button" class="btn" data-action="wod-refresh" data-key="wod-refresh">Retry</button></p>`}
    </section>
    <h2 class="section-title" id="custom-h">Custom workout</h2>
    <div class="row">
      <button type="button" class="btn" data-action="custom-new" data-key="custom-new">${ICON.plus} New EMOM</button>
      <button type="button" class="btn" data-action="custom-paste-toggle" data-key="custom-paste-toggle">Paste / import</button>
      ${d.workout ? `<button type="button" class="btn" data-action="custom-share" data-key="custom-share">Copy share link</button>` : ''}
    </div>
    ${ui.pasteOpen ? `
      <form class="card" data-form="workout-paste" style="margin-top:.75rem">
        <label for="paste-box"><strong>Paste EMOM lines or JSON</strong><span class="hint">Example: Min 1: 12-15 push-ups</span></label>
        <textarea id="paste-box" class="text-input paste-box" name="paste" rows="6" data-key="paste-box" placeholder="Min 1: 12-15 push-ups"></textarea>
        <p><button class="btn primary block" type="submit" data-key="paste-load">Load pasted workout</button></p>
      </form>` : ''}
    ${d.workout ? `
      <h2 class="section-title">${esc(d.workout.title)}</h2>
      ${workoutBuilder(d.workout, 'draft')}
      <p class="summary" aria-live="polite">${esc(W.workoutSummary(d.workout))} · Total ${total == null ? 'open' : E.fmtCount(total)}</p>
      <p><button type="button" class="btn primary block" data-action="run-start" data-key="run-start" style="min-height:3.75rem;font-size:1.2rem">${ICON.play} Start ${esc(d.workout.title)}</button></p>
      <div class="row">
        <button type="button" class="btn" data-action="preset-save" data-key="preset-save">Save as preset</button>
        <button type="button" class="btn ghost" data-action="custom-clear" data-key="custom-clear">Back to interval presets</button>
      </div>
    ` : `
    <h2 class="section-title" id="presets-h">Presets</h2>
    <div class="preset-list" role="group" aria-labelledby="presets-h">
      ${presets.map((p) => `
        <button type="button" class="preset" data-action="preset" data-id="${p.id}" data-key="pr-${p.id}" aria-pressed="${d.presetId === p.id}">
          <strong>${esc(p.name)}</strong><span>${p.workout ? esc(W.workoutSummary(p.workout)) : presetSummary(p.cfg)}</span>
        </button>`).join('')}
    </div>
    <h2 class="section-title">${esc(d.name)}</h2>
    <div class="card">${fields}</div>
    <p class="summary" aria-live="polite">${total == null ? `${segs.filter((s) => s.phase === 'work').length} sets, open-ended` : `Total ${E.fmtCount(total)} · ${segs.filter((s) => s.phase === 'work').length} work intervals`}</p>
    <p><button type="button" class="btn primary block" data-action="run-start" data-key="run-start" style="min-height:3.75rem;font-size:1.2rem" ${segs.length ? '' : 'disabled'}>${ICON.play} Start ${esc(d.name)}</button></p>
    <div class="row">
      <button type="button" class="btn" data-action="preset-save" data-key="preset-save">Save as preset</button>
      ${isCustom ? `<button type="button" class="btn ghost" data-action="preset-delete" data-key="preset-delete">${ICON.trash} Delete preset</button>` : ''}
    </div>`}
  `;
}

function viewTimers() {
  const now = Date.now();
  const cards = state.timers.map((tm) => {
    const running = tm.runningSince != null;
    const rem = E.tmRemaining(tm, now);
    const untouched = rem === tm.durationMs && !running;
    return `
      <article class="card" aria-label="${esc(tm.name)}">
        <div class="row spread">
          <button type="button" class="name-btn" data-action="tm-rename" data-id="${tm.id}" data-key="tmn-${tm.id}" aria-label="${esc(tm.name)}, rename">${esc(tm.name)}</button>
          <button type="button" class="icon-btn" data-action="tm-delete" data-id="${tm.id}" data-key="tmd-${tm.id}" aria-label="Delete ${esc(tm.name)}">${ICON.trash}</button>
        </div>
        <div class="digits tm-time" role="timer" data-live="tm:${tm.id}">${E.fmtCount(rem)}</div>
        <p class="muted" style="margin:0 0 .5rem" data-live="tmnote:${tm.id}"></p>
        <div class="row">
          <button type="button" class="btn ${running ? 'stop' : 'go'}" data-action="tm-toggle" data-id="${tm.id}" data-key="tmt-${tm.id}">${running ? `${ICON.pause} Pause` : `${ICON.play} ${untouched ? 'Start' : 'Resume'}`}</button>
          <button type="button" class="btn ghost" data-action="tm-reset" data-id="${tm.id}" data-key="tmr-${tm.id}" ${untouched ? 'disabled' : ''}>${ICON.reset} Reset</button>
          <button type="button" class="btn small" data-action="tm-adjust" data-delta="-30000" data-id="${tm.id}" data-key="tmm-${tm.id}" aria-label="Subtract 30 seconds">−30 s</button>
          <button type="button" class="btn small" data-action="tm-adjust" data-delta="30000" data-id="${tm.id}" data-key="tmp-${tm.id}" aria-label="Add 30 seconds">+30 s</button>
        </div>
      </article>`;
  }).join('');
  const quick = [1, 3, 5, 10, 15, 30];
  return `
    ${cards || '<p class="empty">No timers yet. Start a quick one or make your own below.</p>'}
    <h2 class="section-title" id="quick-h">Quick start</h2>
    <div class="row" role="group" aria-labelledby="quick-h">
      ${quick.map((m) => `<button type="button" class="btn" data-action="tm-quick" data-min="${m}" data-key="q-${m}" aria-label="Start a ${m} minute timer">${m} min</button>`).join('')}
    </div>
    <h2 class="section-title">New timer</h2>
    <form class="card" data-form="tm-new">
      <div class="field"><label for="tm-name">Name</label><input id="tm-name" class="text-input" style="width:12rem" name="name" placeholder="Timer" autocomplete="off"></div>
      <div class="field"><label for="tm-h">Hours</label><input id="tm-h" class="text-input" style="width:5.5rem" name="h" type="number" inputmode="numeric" min="0" max="2376" value="0"></div>
      <div class="field"><label for="tm-m">Minutes</label><input id="tm-m" class="text-input" style="width:5.5rem" name="m" type="number" inputmode="numeric" min="0" max="59" value="5"></div>
      <div class="field"><label for="tm-s">Seconds</label><input id="tm-s" class="text-input" style="width:5.5rem" name="s" type="number" inputmode="numeric" min="0" max="59" value="0"></div>
      <p><button class="btn primary block" type="submit" data-key="tm-add">${ICON.plus} Add and start</button></p>
    </form>`;
}

function viewHistory() {
  if (!state.history.length) return '<p class="empty">Finished stopwatches, workouts and timers show up here.</p>';
  const items = state.history.map((h) => `
    <li class="card history-item">
      <strong>${esc(h.name)}</strong>
      <span class="digits">${h.kind === 'stopwatch' ? E.fmtClock(h.durationMs) : E.fmtCount(h.durationMs)}</span>
      <span class="muted">${esc(h.detail)}</span>
      <span class="when">${new Date(h.at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</span>
    </li>`).join('');
  return `
    <ul style="list-style:none;padding:0;margin:.5rem 0">${items}</ul>
    <p><button type="button" class="btn ghost block" data-action="history-clear" data-key="history-clear">${ICON.trash} Clear history</button></p>`;
}

// ---------------------------------------------------------------- run screen

function renderRun() {
  let el = $('#run');
  const behind = ['.app-header', '#main', '.tabbar', '#sound-banner', '.skip-link'].map((s) => $(s));
  if (!state.run) {
    if (el) el.remove();
    behind.forEach((b) => b && (b.inert = false));
    document.body.style.overflow = '';
    return;
  }
  const isNew = !el;
  if (isNew) {
    el = document.createElement('section');
    el.id = 'run';
    el.className = 'run';
    el.setAttribute('aria-label', 'Workout');
    document.body.append(el);
  }
  behind.forEach((b) => b && (b.inert = true));
  document.body.style.overflow = 'hidden';

  const v = E.runView(state.run, Date.now());
  const phase = v.done ? 'done' : v.seg.phase;
  el.dataset.phase = phase;
  el.classList.toggle('locked', ui.locked && !v.done);
  el.dataset.renderKey = renderKey(v);

  if (v.done) {
    const works = v.run.segments.filter((s, k) => s.phase === 'work' && k < v.run.index).length;
    el.innerHTML = `
      <div class="center">
        <h2 class="phase-name" id="phase-h" tabindex="-1">${ICON.done} DONE</h2>
        <div class="digits run-time" style="font-size:clamp(3.5rem,20vw,7rem)">${E.fmtCount(v.elapsed)}</div>
        <p class="run-meta">${esc(v.run.name)} complete · ${works} work intervals</p>
      </div>
      <div class="controls">
        <button type="button" class="btn" data-action="run-back" data-key="run-back">${ICON.back} Back</button>
        <button type="button" class="btn primary" data-action="run-again" data-key="run-again">${ICON.reset} Again</button>
        <button type="button" class="btn" data-action="run-close" data-key="run-close">${ICON.check} Close</button>
      </div>`;
  } else {
    const s = v.seg;
    const open = s.durationMs == null;
    const meta = s.round
      ? `Round ${s.round} of ${s.rounds}${s.cycles > 1 ? ` · Set ${s.cycle} of ${s.cycles}` : ''}`
      : s.phase === 'setrest' ? `Set ${s.cycle} of ${s.cycles} done` : '';
    const moves = W.currentAndNextMovement(v);
    const nextPhase = v.next ? `Next: ${E.PHASES[v.next.phase].label}${v.next.durationMs != null ? ` ${E.fmtCount(v.next.durationMs)}` : ''}` : 'Last interval';
    const nextMove = moves.next ? `Up next: ${W.movementLabel(moves.next)}` : '';
    const currentMove = moves.current ? W.movementLabel(moves.current) : (s.phase !== 'work' && moves.next ? W.movementLabel(moves.next) : '');
    el.innerHTML = `
      <div class="top">
        <span class="run-sub">${esc(v.run.name)}${v.paused ? ' · <strong>Paused</strong>' : ''}</span>
        <span class="row">
          ${ui.locked ? '' : `<button type="button" class="btn small" data-action="run-edit" data-key="run-edit">Edit</button>`}
          <button type="button" class="btn small" data-action="run-end" data-key="run-end">End</button>
        </span>
      </div>
      <button type="button" class="btn primary" data-action="sound-enable" data-live="run-sound" hidden style="margin-top:.5rem">Tap to turn on sound</button>
      <div class="center">
        <h2 class="phase-name" id="phase-h" tabindex="-1">${ICON[s.phase]} ${E.PHASES[s.phase].short}</h2>
        ${currentMove ? `<p class="run-move" data-live="run-move">${esc(currentMove)}</p>` : ''}
        <div class="digits run-time" role="timer" data-live="run-time"></div>
        ${open ? '<p class="run-sub">Counting up. Tap Done when you finish the set.</p>' : ''}
        ${meta ? `<p class="run-meta">${meta}</p>` : ''}
        ${open ? '' : '<div class="progress" aria-hidden="true"><div data-live="run-progress"></div></div>'}
        <p class="run-sub" data-live="run-total"></p>
        ${nextMove ? `<p class="run-sub">${esc(nextMove)}</p>` : `<p class="run-sub">${nextPhase}</p>`}
      </div>
      <div class="controls">
        ${open ? `<button type="button" class="btn primary wide" data-action="run-skip" data-key="run-done">${ICON.check} Done with set</button>` : ''}
        <button type="button" class="btn" data-action="run-back" data-key="run-back">${ICON.back} Back</button>
        <button type="button" class="btn ${open ? '' : 'primary'}" data-action="run-toggle" data-key="run-toggle">${v.paused ? `${ICON.play} Resume` : `${ICON.pause} Pause`}</button>
        <button type="button" class="btn" data-action="run-skip" data-key="run-skip">${ICON.skip} Skip</button>
        <button type="button" class="btn" data-action="run-adjust" data-delta="-10000" data-key="run-minus" aria-label="Subtract 10 seconds" ${open ? 'disabled' : ''}>−10 s</button>
        <button type="button" class="btn unlock" data-action="run-lock" data-key="run-lock" aria-pressed="${ui.locked}">${ICON.lock} ${ui.locked ? 'Unlock' : 'Lock'}</button>
        <button type="button" class="btn" data-action="run-adjust" data-delta="10000" data-key="run-plus" aria-label="Add 10 seconds" ${open ? 'disabled' : ''}>+10 s</button>
      </div>
      ${ui.liveEdit && !ui.locked ? liveEditorHtml(v) : ''}`;
  }
  if (ui.liveEdit && !ui.locked) $('#live-h', el)?.focus({ preventScroll: true });
  else if (isNew) $('#phase-h', el)?.focus({ preventScroll: true });
}

const renderKey = (v) => `${v.run.index}:${v.done}:${v.paused}:${v.run.revision}:${ui.liveEdit ? 1 : 0}:${ui.locked ? 1 : 0}`;

function liveEditorHtml(v) {
  const works = W.workSegments(v.run);
  const loops = v.run.workout?.timing?.loops ?? v.run.cfg?.rounds ?? 1;
  const slots = works.map((s, i) => {
    const current = v.seg?.phase === 'work' && v.seg.workIndex === i;
    const m = s.movement ?? { ...W.emptyMovement(), name: `Round ${s.round}` };
    return `
      <article class="move-card ${current ? 'current' : ''}" ${current ? 'aria-current="true"' : ''}>
        <button type="button" class="name-btn" data-action="live-slot" data-index="${i}" data-key="live-slot-${i}" aria-expanded="${ui.liveSlot === i}">
          Min ${i + 1}${current ? ' · now' : ''} · ${esc(W.movementLabel(m) || 'No movement')}
        </button>
        ${ui.liveSlot === i ? `
          <div class="field"><label for="live-name-${i}">Movement</label><input id="live-name-${i}" class="text-input" data-live-move data-index="${i}" data-field="name" data-key="live-name-${i}" value="${esc(m.name)}"></div>
          <div class="field"><label for="live-reps-${i}">Reps / target</label><input id="live-reps-${i}" class="text-input" data-live-move data-index="${i}" data-field="reps" data-key="live-reps-${i}" value="${esc(m.reps)}"></div>
          <div class="field"><label for="live-weight-${i}">Weight</label><input id="live-weight-${i}" class="text-input" data-live-move data-index="${i}" data-field="weight" data-key="live-weight-${i}" value="${esc(m.weight)}"></div>
          <div class="field"><label for="live-notes-${i}">Notes</label><input id="live-notes-${i}" class="text-input" data-live-move data-index="${i}" data-field="notes" data-key="live-notes-${i}" value="${esc(m.notes)}"></div>
        ` : ''}
      </article>`;
  }).join('');
  return `
    <div class="live-sheet" role="dialog" aria-modal="true" aria-labelledby="live-h">
      <div class="live-mini">
        <p class="run-sub" id="live-h" tabindex="-1">Edit workout. Clock keeps running</p>
        <div class="digits" data-live="live-time" role="timer"></div>
        <p class="run-sub" data-live="live-move"></p>
      </div>
      <div class="live-body">
        <div class="field">
          <label for="live-loops">Rounds / loops</label>
          <span class="stepper">
            <button type="button" class="icon-btn" data-action="live-loops" data-delta="-1" data-key="live-loops-dec" aria-label="Decrease rounds" ${loops <= 1 ? 'disabled' : ''}>${ICON.minus}</button>
            <input id="live-loops" type="number" min="1" max="99" value="${loops}" data-key="live-loops" data-live-loops>
            <button type="button" class="icon-btn" data-action="live-loops" data-delta="1" data-key="live-loops-inc" aria-label="Increase rounds">${ICON.plus}</button>
          </span>
        </div>
        <div class="row">
          <button type="button" class="btn" data-action="live-wod" data-key="live-wod">Load WOD</button>
          <button type="button" class="btn" data-action="live-paste" data-key="live-paste">Paste workout</button>
        </div>
        ${slots}
        <p><button type="button" class="btn primary block" data-action="live-close" data-key="live-close">Done editing</button></p>
      </div>
    </div>`;
}

// ---------------------------------------------------------------- per-frame updates

function setText(sel, text) {
  const el = document.querySelector(sel);
  if (el && el.textContent !== text) el.textContent = text;
  return el;
}

/** Update live digits; commit state when a run changes phase or a timer expires. */
function frame(skipTransitions = false) {
  const now = Date.now();

  if (state.run && !skipTransitions) {
    const prev = state.run;
    const next = E.normalize(prev, now);
    if (next !== prev) {
      onPhaseChange(prev, next);
      return;
    }
  }

  for (const sw of state.stopwatches) {
    const t = E.swElapsed(sw, now);
    const mark = sw.everyMin > 0 && sw.runningSince != null ? Math.floor(t / (sw.everyMin * 60_000)) : 0;
    if (mark > (ui.swMarks[sw.id] ?? mark)) flash();
    ui.swMarks[sw.id] = mark;
    setText(`[data-live="sw:${sw.id}"]`, E.fmtClock(t));
    if (sw.laps.length) setText(`[data-live="swlap:${sw.id}"]`, E.fmtClock(t - sw.laps.at(-1).at));
  }

  for (const tm of state.timers) {
    const rem = E.tmRemaining(tm, now);
    const el = setText(`[data-live="tm:${tm.id}"]`, E.fmtCount(rem));
    el?.classList.toggle('overtime', rem < 0);
    setText(`[data-live="tmnote:${tm.id}"]`, rem < 0 ? `Finished. Overtime ${E.fmtCount(rem).slice(1)}` : `of ${E.fmtCount(tm.durationMs)}`);
    if (!skipTransitions && rem <= 0 && !tm.alerted && tm.runningSince != null) {
      announce(`${tm.name} finished`);
      flash();
      commit((s) => ({
        ...s,
        timers: s.timers.map((x) => (x.id === tm.id ? { ...x, alerted: true } : x)),
        history: addHistory(s.history, { kind: 'timer', name: tm.name, at: now - tm.durationMs, durationMs: tm.durationMs, detail: 'Timer finished' }),
      }));
      return;
    }
  }

  if (state.run) {
    const v = E.runView(state.run, now);
    const runEl = $('#run');
    if (runEl && runEl.dataset.renderKey !== renderKey(v)) renderRun();
    if (!v.done) {
      const open = v.segRemaining == null;
      setText('[data-live="run-time"]', E.fmtCount(open ? v.segElapsed : v.segRemaining));
      const bar = $('[data-live="run-progress"]');
      if (bar) bar.style.width = `${Math.min(100, (v.segElapsed / v.seg.durationMs) * 100)}%`;
      setText('[data-live="run-total"]', `Elapsed ${E.fmtCount(v.elapsed)}${v.remainingTotal != null ? ` · Left ${E.fmtCount(v.remainingTotal)}` : ''}`);
      if (ui.liveEdit) {
        setText('[data-live="live-time"]', E.fmtCount(open ? v.segElapsed : v.segRemaining));
        const moves = W.currentAndNextMovement(v);
        setText('[data-live="live-move"]', W.movementLabel(moves.current || moves.next) || E.PHASES[v.seg.phase].label);
      }
    }
  }

  const needsSound = hasLiveCues() && !player.unlocked && player.soundOn;
  $('#sound-banner').hidden = !needsSound || !!state.run;
  const runSound = $('[data-live="run-sound"]');
  if (runSound) runSound.hidden = !needsSound;
}

function onPhaseChange(prev, next) {
  const v = E.runView(next, Date.now());
  if (v.done) {
    const works = next.segments.filter((s) => s.phase === 'work').length;
    announce(`${next.name} complete`);
    ui.liveEdit = false;
    commit((s) => ({
      ...s,
      run: next,
      history: addHistory(s.history, { kind: 'interval', name: next.name, at: next.startedAt, durationMs: v.elapsed, detail: W.historyDetail(next, { completed: true, worksDone: works }) }),
    }));
  } else {
    const move = v.seg.movement ? W.movementLabel(v.seg.movement) : '';
    if (!state.settings.voice) announce(`${E.PHASES[v.seg.phase].label}${v.seg.round ? `, round ${v.seg.round} of ${v.seg.rounds}` : ''}${move ? `, ${move}` : ''}`);
    commit((s) => ({ ...s, run: next }));
  }
  flash();
}

function flash() {
  if (!state.settings.flash || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const f = $('#flash');
  f.classList.remove('on');
  void f.offsetWidth; // restart the animation
  f.classList.add('on');
}

function loop() {
  frame();
  requestAnimationFrame(loop);
}

// ---------------------------------------------------------------- cues, wake lock

function isAnythingRunning() {
  return (state.run && !state.run.done && state.run.runningSince != null)
    || state.stopwatches.some((s) => s.runningSince != null)
    || state.timers.some((t) => t.runningSince != null);
}

/** Something running that can make a sound. A plain stopwatch can't, so it never claims audio. */
function hasLiveCues() {
  return (state.run && !state.run.done && state.run.runningSince != null)
    || state.stopwatches.some((s) => s.runningSince != null && s.everyMin > 0)
    || state.timers.some((t) => t.runningSince != null && !t.alerted);
}

function syncCues() {
  const now = Date.now();
  const cues = [];
  if (state.run) cues.push(...E.intervalCues(state.run, now, CUE_HORIZON_MS));
  for (const tm of state.timers) if (!tm.alerted) cues.push(...E.timerCues(tm, now, CUE_HORIZON_MS));
  const named = state.stopwatches.length > 1;
  for (const sw of state.stopwatches) {
    for (const c of E.stopwatchCues(sw, now, CUE_HORIZON_MS)) cues.push(named ? { ...c, text: `${sw.name}, ${c.text}` } : c);
  }
  player.sync(cues);
}

let wakeLock = null;
async function updateWakeLock() {
  const want = state.settings.wake && isAnythingRunning() && document.visibilityState === 'visible';
  try {
    if (want && !wakeLock && 'wakeLock' in navigator) {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => { wakeLock = null; });
    } else if (!want && wakeLock) {
      await wakeLock.release();
      wakeLock = null;
    }
  } catch { wakeLock = null; /* denied (e.g. Low Power Mode) */ }
}

// ---------------------------------------------------------------- actions

const mapById = (list, id, fn) => list.map((x) => (x.id === id ? fn(x) : x));

function swHistory(s, sw, now) {
  const t = E.swElapsed(sw, now);
  if (!t) return s.history;
  const rows = E.lapRows(sw.laps);
  const best = rows.find((r) => r.best);
  const detail = sw.laps.length ? `${sw.laps.length} laps${best ? ` · fastest ${E.fmtClock(best.split)}` : ''}` : 'No laps';
  return addHistory(s.history, { kind: 'stopwatch', name: sw.name, at: now - t, durationMs: t, detail, laps: sw.laps });
}

function setDraftField(s, key, value) {
  const f = FIELDS.find((x) => x.key === key);
  const v = Math.max(f.min, Math.min(key.endsWith('Sec') ? 86_400 : 999, Math.round(Number(value) || 0)));
  return { ...s, draft: { presetId: null, name: 'Custom', cfg: { ...s.draft.cfg, [key]: v } } };
}

const actions = {
  'sw-add': () => commit((s) => ({
    ...s,
    swCounter: s.swCounter + 1,
    stopwatches: [...s.stopwatches, E.newStopwatch(uid(), `Stopwatch ${s.swCounter + 1}`)],
  })),
  'sw-toggle': (id) => {
    const sw = state.stopwatches.find((x) => x.id === id);
    announce(sw.runningSince != null ? `${sw.name} stopped at ${E.fmtSpoken(E.swElapsed(sw, Date.now()))}` : `${sw.name} started`);
    commit((s) => ({ ...s, stopwatches: mapById(s.stopwatches, id, (x) => E.swToggle(x, Date.now())) }));
  },
  'sw-lap': (id) => {
    const now = Date.now();
    commit((s) => ({ ...s, stopwatches: mapById(s.stopwatches, id, (x) => E.swLap(x, now)) }));
    const sw = state.stopwatches.find((x) => x.id === id);
    const r = E.lapRows(sw.laps)[0];
    if (r) announce(`Lap ${r.n}, ${E.fmtSpoken(r.split)}`);
  },
  'sw-reset': (id) => {
    const now = Date.now();
    commit((s) => {
      const sw = s.stopwatches.find((x) => x.id === id);
      return { ...s, history: swHistory(s, sw, now), stopwatches: mapById(s.stopwatches, id, E.swReset) };
    });
    announce('Reset. Saved to history');
  },
  'sw-every': (id, el) => setSwEvery(id, (state.stopwatches.find((x) => x.id === id).everyMin || 0) + Number(el.dataset.delta)),
  'sw-rename': (id) => {
    const sw = state.stopwatches.find((x) => x.id === id);
    const name = prompt('Stopwatch name', sw.name)?.trim();
    if (name) commit((s) => ({ ...s, stopwatches: mapById(s.stopwatches, id, (x) => ({ ...x, name: name.slice(0, 40) })) }));
  },
  'sw-delete': (id) => {
    const sw = state.stopwatches.find((x) => x.id === id);
    if (!confirm(`Delete ${sw.name}?`)) return;
    const now = Date.now();
    commit((s) => ({ ...s, history: swHistory(s, sw, now), stopwatches: s.stopwatches.filter((x) => x.id !== id) }));
    announce(`${sw.name} deleted`);
  },

  preset: (id) => {
    const p = [...BUILTIN_PRESETS, ...state.customPresets].find((x) => x.id === id);
    if (p.workout) return loadWorkoutDraft(p.workout, p.id);
    commit((s) => ({ ...s, draft: { presetId: p.id, name: p.name, cfg: { ...p.cfg }, workout: null } }));
  },
  step: (_, el) => commit((s) => setDraftField(s, el.dataset.field, s.draft.cfg[el.dataset.field] + Number(el.dataset.delta))),
  workmode: (_, el) => commit((s) => ({ ...s, draft: { ...s.draft, presetId: null, name: 'Custom', cfg: { ...s.draft.cfg, workMode: el.dataset.mode } } })),
  'preset-save': () => {
    const name = prompt('Preset name', state.draft.name === 'Custom' ? '' : `${state.draft.name} (copy)`)?.trim();
    if (!name) return;
    const workout = state.draft.workout ? W.cloneWorkout(state.draft.workout) : null;
    const cfg = workout ? W.workoutToCfg(workout) : { ...state.draft.cfg };
    const p = { id: `c-${uid()}`, name: name.slice(0, 40), cfg, workout };
    commit((s) => ({ ...s, customPresets: [...s.customPresets, p], draft: { presetId: p.id, name: p.name, cfg: { ...p.cfg }, workout } }));
    announce(`Saved preset ${p.name}`);
  },
  'preset-delete': () => {
    const p = state.customPresets.find((x) => x.id === state.draft.presetId);
    if (!p || !confirm(`Delete preset ${p.name}?`)) return;
    commit((s) => ({ ...s, customPresets: s.customPresets.filter((x) => x.id !== p.id), draft: { ...s.draft, presetId: null, name: 'Custom' } }));
  },

  'run-start': () => {
    ui.locked = false;
    ui.liveEdit = false;
    commit((s) => ({ ...s, run: startDraftRun(s, Date.now()) }));
  },
  'run-toggle': () => commit((s) => ({ ...s, run: s.run.runningSince != null ? E.pauseRun(s.run, Date.now()) : E.resumeRun(s.run, Date.now()) })),
  'run-skip': () => commit((s) => ({ ...s, run: E.skipRun(s.run, Date.now()) })),
  'run-back': () => commit((s) => ({ ...s, run: E.backRun(s.run, Date.now()) })),
  'run-adjust': (_, el) => commit((s) => ({ ...s, run: E.adjustRun(s.run, Date.now(), Number(el.dataset.delta)) })),
  'run-lock': () => {
    ui.locked = !ui.locked;
    if (ui.locked) ui.liveEdit = false;
    announce(ui.locked ? 'Controls locked' : 'Controls unlocked');
    renderRun();
    $('[data-key="run-lock"]')?.focus();
  },
  'run-end': () => {
    if (!confirm('End this workout?')) return;
    const now = Date.now();
    commit((s) => {
      const v = E.runView(s.run, now);
      const works = s.run.segments.filter((x, k) => x.phase === 'work' && k < v.run.index).length;
      return { ...s, run: null, history: addHistory(s.history, { kind: 'interval', name: s.run.name, at: s.run.startedAt, durationMs: v.elapsed, detail: W.historyDetail(s.run, { completed: false, worksDone: works }) }) };
    });
    player.cancelAll();
    $('[data-key="run-start"]')?.focus();
  },
  'run-again': () => commit((s) => ({ ...s, run: E.startRun({ ...s.run.cfg, workout: s.run.workout }, s.run.name, Date.now(), s.run.segments) })),
  'run-close': () => {
    commit((s) => ({ ...s, run: null }));
    $('[data-key="run-start"]')?.focus();
  },

  'tm-quick': (_, el) => {
    const m = Number(el.dataset.min);
    addTimer(`${m} min`, m * 60_000);
  },
  'tm-toggle': (id) => commit((s) => ({ ...s, timers: mapById(s.timers, id, (x) => E.tmToggle(x, Date.now())) })),
  'tm-reset': (id) => commit((s) => ({ ...s, timers: mapById(s.timers, id, E.tmReset) })),
  'tm-adjust': (id, el) => commit((s) => ({ ...s, timers: mapById(s.timers, id, (x) => E.tmAdjust(x, Date.now(), Number(el.dataset.delta))) })),
  'tm-rename': (id) => {
    const tm = state.timers.find((x) => x.id === id);
    const name = prompt('Timer name', tm.name)?.trim();
    if (name) commit((s) => ({ ...s, timers: mapById(s.timers, id, (x) => ({ ...x, name: name.slice(0, 40) })) }));
  },
  'tm-delete': (id) => {
    const tm = state.timers.find((x) => x.id === id);
    if (!confirm(`Delete ${tm.name}?`)) return;
    commit((s) => ({ ...s, timers: s.timers.filter((x) => x.id !== id) }));
    announce(`${tm.name} deleted`);
  },

  'history-clear': () => {
    if (confirm('Clear all history?')) commit((s) => ({ ...s, history: [] }));
  },
  'sound-enable': () => {
    player.unlock();
    syncCues();
    announce('Sound on');
  },

  'wod-refresh': () => refreshWod(true),
  'wod-load': () => { if (state.wod) loadWorkoutDraft(state.wod, 'wod'); },
  'wod-start': () => {
    if (!state.wod) return;
    loadWorkoutDraft(state.wod, 'wod');
    actions['run-start']();
  },
  'custom-new': () => loadWorkoutDraft({
    title: 'Custom EMOM',
    timing: { prepSec: 10, workSec: 60, restSec: 0, loops: 5, loop: true },
    movements: [{ name: 'Movement 1' }, { name: 'Movement 2' }, { name: 'Movement 3' }, { name: 'Movement 4' }],
  }),
  'custom-clear': () => commit((s) => ({ ...s, draft: { presetId: 'tabata', name: 'Tabata', cfg: { ...BUILTIN_PRESETS[0].cfg }, workout: null } })),
  'custom-paste-toggle': () => { ui.pasteOpen = !ui.pasteOpen; render(); },
  'custom-share': async () => {
    if (!state.draft.workout) return;
    const url = W.workoutShareUrl(state.draft.workout, location.href);
    try {
      await navigator.clipboard.writeText(url);
      announce('Share link copied');
    } catch {
      prompt('Copy this workout link', url);
    }
  },
  'draft-add': () => updateDraftWorkout((w) => ({ ...w, movements: [...w.movements, W.emptyMovement()] })),
  'draft-del': (_, el) => updateDraftWorkout((w) => ({ ...w, movements: w.movements.filter((_, i) => i !== Number(el.dataset.index)) })),
  'draft-loops': (_, el) => updateDraftWorkout((w) => ({ ...w, timing: { ...w.timing, loops: w.timing.loops + Number(el.dataset.delta) } })),

  'run-edit': () => {
    if (ui.locked || !state.run || state.run.done) return;
    ui.liveEdit = true;
    const v = E.runView(state.run, Date.now());
    ui.liveSlot = v.seg?.phase === 'work' ? (v.seg.workIndex ?? 0) : 0;
    renderRun();
    announce('Workout editor open. The clock is still running');
  },
  'live-close': () => {
    ui.liveEdit = false;
    renderRun();
    $('[data-key="run-edit"]')?.focus();
  },
  'live-slot': (_, el) => {
    ui.liveSlot = Number(el.dataset.index);
    renderRun();
    $(`[data-key="live-name-${ui.liveSlot}"]`)?.focus();
  },
  'live-loops': (_, el) => {
    const next = (state.run.workout?.timing?.loops ?? state.run.cfg.rounds ?? 1) + Number(el.dataset.delta);
    commit((s) => ({ ...s, run: W.setRunLoops(s.run, next, Date.now()) }));
    announce(`Rounds set to ${state.run.workout?.timing?.loops ?? state.run.cfg.rounds}`);
  },
  'live-wod': async () => {
    await refreshWod(false);
    if (!state.wod || !state.run) return;
    commit((s) => ({ ...s, run: W.swapRunWorkout(s.run, state.wod, Date.now()) }));
    announce(`Loaded ${state.wod.title}. Clock kept running`);
  },
  'live-paste': () => {
    const text = prompt('Paste EMOM lines or JSON workout');
    if (!text) return;
    try {
      const workout = W.parseWorkout(text);
      commit((s) => ({ ...s, run: W.swapRunWorkout(s.run, workout, Date.now()) }));
      announce(`Loaded ${workout.title}. Clock kept running`);
    } catch (err) {
      announce(err.message || 'Could not read that workout');
    }
  },
};

function startDraftRun(s, now) {
  if (s.draft.workout) {
    const compiled = W.compileWorkout(s.draft.workout);
    return E.startRun({ ...compiled.cfg, workout: compiled.workout }, compiled.name, now, compiled.segments);
  }
  return E.startRun(s.draft.cfg, s.draft.name, now);
}

function loadWorkoutDraft(workout, presetId = null) {
  const compiled = W.compileWorkout(workout);
  commit((s) => ({
    ...s,
    tab: 'interval',
    draft: { presetId, name: compiled.name, cfg: compiled.cfg, workout: compiled.workout },
  }));
}

function updateDraftWorkout(mut) {
  if (!state.draft.workout) return;
  const workout = W.normalizeWorkout(mut(W.cloneWorkout(state.draft.workout)));
  const compiled = W.compileWorkout(workout);
  commit((s) => ({ ...s, draft: { ...s.draft, presetId: null, name: compiled.name, cfg: compiled.cfg, workout: compiled.workout } }));
}

async function refreshWod(tell) {
  try {
    const wod = await W.fetchWod();
    state = { ...state, wod, wodStatus: '' };
    save();
    render();
    if (tell) announce(`Loaded ${wod.title}`);
  } catch {
    if (!state.wod) {
      state = { ...state, wodStatus: 'Could not load Workout of the Day. Retry when you are online.' };
      render();
    } else if (tell) announce('Could not refresh. Showing the last saved Workout of the Day');
  }
}

async function applyWorkoutLink() {
  let link = null;
  try { link = W.parseWorkoutLink(location.href); } catch { announce('Could not read the workout link'); return; }
  if (!link) return;
  if (link.kind === 'wod') {
    await refreshWod(false);
    if (state.wod) {
      if (state.run && !state.run.done) commit((s) => ({ ...s, run: W.swapRunWorkout(s.run, state.wod, Date.now()) }));
      else loadWorkoutDraft(state.wod, 'wod');
    }
    return;
  }
  if (state.run && !state.run.done) {
    commit((s) => ({ ...s, run: W.swapRunWorkout(s.run, link.workout, Date.now()) }));
    announce(`Loaded ${link.workout.title}. Clock kept running`);
  } else {
    loadWorkoutDraft(link.workout);
  }
}

function setSwEvery(id, value) {
  commit((s) => ({ ...s, stopwatches: mapById(s.stopwatches, id, (x) => E.swSetEvery(x, value)) }));
  const m = state.stopwatches.find((x) => x.id === id).everyMin;
  announce(m ? `Sound every ${m === 1 ? 'minute' : `${m} minutes`}` : 'Interval sound off');
}

function toggleSound() {
  const next = !player.soundOn;
  const settings = { ...state.settings, sound: next };
  if (next && !settings.beeps && !settings.voice) {
    settings.beeps = true;
    settings.voice = true;
  }
  state = { ...state, settings };
  player.configure(settings);
  if (next) player.unlock();
  else player.cancelAll();
  save();
  render();
  announce(next ? 'Sound on' : 'Sound off');
}

function addTimer(name, durationMs) {
  const tm = E.tmToggle(E.newTimer(uid(), name, durationMs), Date.now());
  commit((s) => ({ ...s, timers: [...s.timers, tm] }));
  announce(`${name} timer started`);
}

// ---------------------------------------------------------------- settings dialog

function openSettings() {
  const st = state.settings;
  const dlg = document.createElement('dialog');
  dlg.setAttribute('aria-labelledby', 'settings-h');
  dlg.innerHTML = `
    <div class="dlg-body">
      <div class="row spread"><h2 id="settings-h">Settings</h2><button type="button" class="btn small" data-close>Done</button></div>
      <div class="card">
        <label class="switch-row">Sound <input type="checkbox" name="sound" ${st.sound !== false ? 'checked' : ''}></label>
        <label class="switch-row">Spoken cues <input type="checkbox" name="voice" ${st.voice ? 'checked' : ''}></label>
        <label class="switch-row">Beeps <input type="checkbox" name="beeps" ${st.beeps ? 'checked' : ''}></label>
        <label class="switch-row">Volume <input type="range" name="volume" min="0.1" max="1" step="0.1" value="${st.volume}"></label>
        <label class="switch-row">Flash the screen on each phase <input type="checkbox" name="flash" ${st.flash ? 'checked' : ''}></label>
        <label class="switch-row">Keep screen on while timing <input type="checkbox" name="wake" ${st.wake ? 'checked' : ''}></label>
      </div>
      <h3 class="section-title" id="sm-h">Sound with music</h3>
      <div class="card" role="radiogroup" aria-labelledby="sm-h">
        <label class="switch-row"><span>Mix with my music<span class="hint">Never touches other audio or your AirPods; the silent switch mutes cues</span></span><input type="radio" name="soundMode" value="mix" ${st.soundMode !== 'always' ? 'checked' : ''}></label>
        <label class="switch-row"><span>Always audible<span class="hint">Plays even on silent. While a cue is due it pauses other audio, and AirPods set to switch automatically move to this phone</span></span><input type="radio" name="soundMode" value="always" ${st.soundMode === 'always' ? 'checked' : ''}></label>
      </div>
      <p><button type="button" class="btn block" data-test>Play a test cue</button></p>
      <p class="muted">Keep this page open with the screen on. iPhone pauses web pages when the screen locks, so cues stop until you come back. The timers themselves stay correct.</p>
    </div>`;
  document.body.append(dlg);
  dlg.addEventListener('change', (e) => {
    const t = e.target;
    const value = t.type === 'checkbox' ? t.checked : t.type === 'range' ? Number(t.value) : t.value;
    const settings = { ...state.settings, [t.name]: value };
    if (t.name === 'sound' && value && !settings.beeps && !settings.voice) {
      settings.beeps = true;
      settings.voice = true;
    }
    state = { ...state, settings };
    player.configure(state.settings);
    if (player.soundOn) player.unlock();
    else player.cancelAll();
    save();
    render();
    updateWakeLock();
  });
  dlg.addEventListener('click', (e) => {
    if (e.target.closest('[data-close]')) dlg.close();
    if (e.target.closest('[data-test]')) player.test();
  });
  dlg.addEventListener('close', () => {
    dlg.remove();
    $('#settings-btn').focus();
  });
  dlg.showModal();
}

// ---------------------------------------------------------------- wiring

document.addEventListener('click', (e) => {
  if (e.target.closest('#sound-btn')) return toggleSound();
  if (player.soundOn) player.unlock(); // every tap is a chance to satisfy iOS's gesture rule
  const tab = e.target.closest('[data-tab]');
  if (tab) {
    commit((s) => ({ ...s, tab: tab.dataset.tab }));
    return;
  }
  if (e.target.closest('#settings-btn')) return openSettings();
  if (e.target.closest('#sound-enable')) return actions['sound-enable']();
  const el = e.target.closest('[data-action]');
  if (el && !el.disabled && actions[el.dataset.action]) actions[el.dataset.action](el.dataset.id, el);
});

document.addEventListener('change', (e) => {
  const t = e.target;
  if (t.matches('#main input[data-field]')) commit((s) => setDraftField(s, t.dataset.field, t.value));
  else if (t.matches('#main input[data-sw-every]')) setSwEvery(t.dataset.swEvery, t.value);
  else if (t.matches('[data-wo="draft"]')) {
    const field = t.dataset.field;
    updateDraftWorkout((w) => {
      if (field === 'title' || field === 'notes') return { ...w, [field]: t.value };
      if (field === 'loop') return { ...w, timing: { ...w.timing, loop: t.checked } };
      if (field === 'loops') return { ...w, timing: { ...w.timing, loops: t.value } };
      return w;
    });
  } else if (t.matches('[data-move="draft"]')) {
    const i = Number(t.dataset.index);
    updateDraftWorkout((w) => ({
      ...w,
      movements: w.movements.map((m, k) => (k === i ? { ...m, [t.dataset.field]: t.value } : m)),
    }));
  } else if (t.matches('[data-live-move]')) {
    const i = Number(t.dataset.index);
    commit((s) => ({ ...s, run: W.editRunMovement(s.run, i, { [t.dataset.field]: t.value }, Date.now()) }));
    announce('Movement updated');
  } else if (t.matches('[data-live-loops]')) {
    commit((s) => ({ ...s, run: W.setRunLoops(s.run, t.value, Date.now()) }));
  }
});

document.addEventListener('submit', (e) => {
  const paste = e.target.closest('[data-form="workout-paste"]');
  if (paste) {
    e.preventDefault();
    try {
      const workout = W.parseWorkout(new FormData(paste).get('paste'));
      ui.pasteOpen = false;
      if (state.run && !state.run.done) {
        commit((s) => ({ ...s, run: W.swapRunWorkout(s.run, workout, Date.now()) }));
        announce(`Loaded ${workout.title}. Clock kept running`);
      } else {
        loadWorkoutDraft(workout);
        announce(`Loaded ${workout.title}`);
      }
    } catch (err) {
      announce(err.message || 'Could not read that workout');
    }
    return;
  }
  const form = e.target.closest('[data-form="tm-new"]');
  if (!form) return;
  e.preventDefault();
  const f = new FormData(form);
  const ms = ((Number(f.get('h')) || 0) * 3600 + (Number(f.get('m')) || 0) * 60 + (Number(f.get('s')) || 0)) * 1000;
  if (ms < 1000) {
    announce('Set at least one second');
    return;
  }
  addTimer(String(f.get('name') || '').trim().slice(0, 40) || `Timer ${state.timers.length + 1}`, ms);
});

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    frame();
    syncCues();
  }
  updateWakeLock();
});

window.addEventListener('hashchange', () => { applyWorkoutLink(); });

setInterval(syncCues, 250);

if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}

render();
updateWakeLock();
refreshWod(false).then(() => applyWorkoutLink());
requestAnimationFrame(loop);
