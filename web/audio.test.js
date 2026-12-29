import { test } from 'node:test';
import assert from 'node:assert/strict';

function installAudioMocks() {
  const calls = { ctx: 0, resume: 0, speak: 0, audioPlay: 0, session: [] };
  class FakeContext {
    constructor() {
      calls.ctx += 1;
      this.state = 'suspended';
      this.currentTime = 0;
      this.sampleRate = 8000;
      this.destination = {};
    }
    resume() {
      calls.resume += 1;
      this.state = 'running';
      return Promise.resolve();
    }
    suspend() {
      this.state = 'suspended';
      return Promise.resolve();
    }
    createBuffer() { return {}; }
    createBufferSource() {
      return { buffer: null, connect() {}, start() {} };
    }
    createOscillator() {
      return { type: '', frequency: { value: 0 }, connect() { return this; }, start() {}, stop() {} };
    }
    createGain() {
      return {
        gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} },
        connect() { return this; },
      };
    }
  }
  globalThis.window = globalThis;
  globalThis.AudioContext = FakeContext;
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: {
      audioSession: {
        set type(v) { calls.session.push(v); },
        get type() { return calls.session.at(-1); },
      },
    },
  });
  globalThis.speechSynthesis = {
    speak() { calls.speak += 1; },
    cancel() {},
  };
  globalThis.SpeechSynthesisUtterance = class {
    constructor(text) { this.text = text; this.volume = 1; this.rate = 1; }
  };
  globalThis.Audio = class {
    constructor() { this.paused = true; }
    setAttribute() {}
    play() { calls.audioPlay += 1; this.paused = false; return Promise.resolve(); }
    pause() { this.paused = true; }
  };
  globalThis.URL = { createObjectURL: () => 'blob:silent' };
  return calls;
}

test('sound off: unlock, cues, and the silent carrier make no audio or speech calls', async () => {
  const calls = installAudioMocks();
  const { CuePlayer } = await import('./audio.js');
  const player = new CuePlayer();
  player.configure({ sound: false, beeps: true, voice: true, soundMode: 'always' });
  player.setActive(true);
  player.unlock();
  player.sync([{ key: 'k', wall: Date.now() + 10, kind: 'start', phase: 'work', text: 'Work' }]);
  player.test();
  assert.equal(calls.ctx, 0);
  assert.equal(calls.resume, 0);
  assert.equal(calls.speak, 0);
  assert.equal(calls.audioPlay, 0);
  assert.ok(!calls.session.includes('playback'));
});

test('sound on: unlock creates a context from a user gesture', async () => {
  const calls = installAudioMocks();
  const { CuePlayer } = await import(`./audio.js?sound-on=${Date.now()}`);
  const player = new CuePlayer();
  player.configure({ sound: true, beeps: true, voice: true, soundMode: 'always' });
  player.unlock();
  assert.equal(calls.ctx, 1);
  assert.ok(calls.resume >= 1);
});
