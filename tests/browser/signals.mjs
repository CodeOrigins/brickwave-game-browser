import assert from 'node:assert/strict';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { entry, looks, withChrome } from './chrome.mjs';

const [directory, baseline, revision] = process.argv.slice(2);
assert.ok(directory && (!revision || (baseline && revision === '--industrial-update' && !process.env.BRICKWAVE_GAME_DIR)),
  'Usage: node tests\\browser\\signals.mjs output-directory [original-signals-directory [--industrial-update]]');
const rate = 24000;
const names = ['paddle', 'catch', 'wall', 'armor', 'brick', 'launch', 'miss', 'clear', 'loss', 'win',
  'drifter', 'carrier', 'blast', 'warp', 'repair', 'laser', 'hold', 'shield', 'lightning', 'hazard',
  'open', 'warning', 'close', 'escape', 'flip', 'slide', 'fuse', 'deliver', 'parcel-late', 'rebuild',
  'impact-blast', 'fire-burst', 'descend'];
const labNames = ['pin', 'relay', 'lift', 'bank'];
const burst = [[0, 'brick', 'brick'], [16, 'brick', 'armor'], [32, 'wall'], [48, 'brick', 'paddle'],
  [64, 'brick', 'brick'], [80, 'catch', 'brick'], [96, 'wall'], [112, 'brick'], [128, 'brick'],
  [144, 'brick'], [160, 'brick']];

// Replace only the output device. Keep the bank chosen by the UI and the game's play path.
async function render(steps, rate) {
  const ends = steps.flatMap(([ms, ...events]) => events.flatMap(name =>
    sound.cues[name].map(([delay, duration]) => ms / 1000 + delay + duration)));
  const frames = Math.round((Math.max(...ends) + .25) * rate);
  const ctx = sound.context = new OfflineAudioContext(1, frames, rate);
  sound.master = ctx.createGain();
  sound.master.connect(ctx.destination);
  const times = [];
  function fire([ms, ...events]) {
    times.push([1000 * ctx.currentTime, ...events]);
    for (const name of events) sound.play(name);
  }
  const stops = steps.slice(1).map(([ms]) => ctx.suspend(ms / 1000));
  fire(steps[0]);
  const rendered = ctx.startRendering();
  for (const [i, stop] of stops.entries()) {
    await stop;
    fire(steps[i + 1]);
    await ctx.resume();
  }
  const samples = (await rendered).getChannelData(0);
  sound.stop();
  return { times, pcm: Array.from(samples, sample => Math.round(sample * 32767)) };
}

function measure(name, pcm) {
  const result = { peak: 0, attacksMs: [], lastActiveMs: 0 };
  const window = rate / 100;
  let previous = 0;
  for (let i = 0; i < pcm.length; i += window) {
    const peak = Math.max(...pcm.slice(i, i + window).map(Math.abs)) / 32767;
    if (peak > .02 && peak > previous * 3) result.attacksMs.push(i * 1000 / rate);
    if (peak > .002) result.lastActiveMs = (i + window) * 1000 / rate;
    result.peak = Math.max(result.peak, peak);
    previous = peak;
  }
  result.onsetMs = pcm.findIndex(v => Math.abs(v) > 32767 * .002) * 1000 / rate;
  result.silenceMs = (pcm.length - pcm.findLastIndex(v => v !== 0) - 1) * 1000 / rate;
  const onTime = name === 'descend' ? result.onsetMs >= 70 && result.onsetMs < 85 : result.onsetMs >= 0 && result.onsetMs < 5;
  assert.ok(result.peak > .02 && result.peak < 1 && onTime && result.silenceMs >= 200, `${name}: ${JSON.stringify(result)}`);
  return result;
}

function wav(pcm) {
  const header = Buffer.alloc(44);
  header.write('RIFF');
  header.writeUInt32LE(36 + pcm.length * 2, 4);
  header.write('WAVEfmt ', 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(rate, 24);
  header.writeUInt32LE(rate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(pcm.length * 2, 40);
  return Buffer.concat([header, Buffer.from(Int16Array.from(pcm).buffer)]);
}

function comparePcm(current, previous) {
  assert.equal(current.length, previous.length, 'Rendered length changed');
  let changedSamples = 0, maxDelta = 0;
  for (let i = 0; i < current.length; i += 2) {
    const delta = Math.abs(current.readInt16LE(i) - previous.readInt16LE(i));
    if (delta) changedSamples++;
    maxDelta = Math.max(delta, maxDelta);
  }
  return { changedSamples, maxDelta };
}

const prior = baseline ? readdirSync(baseline).filter(name => looks.includes(name)) : [];
if (baseline) {
  const expected = !revision && !process.env.BRICKWAVE_GAME_DIR && prior.length === 2 ? ['retro', 'modern'] : looks;
  assert.deepEqual(prior.sort(), expected.toSorted());
}
const rendered = new Map();
for (const style of looks) {
  await withChrome(async ({ open, click, evaluate, errors, product, chooseOptions }) => {
    const dir = join(directory, style);
    mkdirSync(dir, { recursive: true });
    await open();
    await chooseOptions({ style });
    assert.deepEqual(await evaluate('Object.keys(sound.cues).sort()'), names.toSorted());
    const previous = {};
    const record = steps => evaluate(`(${render})(${JSON.stringify(steps)}, ${rate})`);
    async function bank(events) {
      const cues = {};
      const samples = [];
      for (const name of events) {
        const { pcm } = await record([[0, name]]);
        cues[name] = { offsetMs: samples.length * 1000 / rate, ...measure(name, pcm) };
        for (const [other, bank] of rendered) {
          assert.ok(pcm.some((value, i) => value !== bank[name][i]), `${style}/${name} identical to ${other}`);
        }
        previous[name] = pcm;
        samples.push(...pcm);
      }
      return { cues, samples };
    }
    const { cues, samples } = await bank(names);
    const { pcm, times } = await record(burst);
    const mix = { times, ...measure('burst', pcm) };
    const evidence = {
      browser: product, style, rate, cues, mix,
      method: 'UI selection, Sound.play into OfflineAudioContext, mono PCM. Onset/active >0.002, 10 ms peak windows, attacks >0.02 and >3x prior. Synthetic stress burst. Not a listening test.'
    };
    const file = wav(samples);
    writeFileSync(join(dir, 'cues.wav'), file);
    writeFileSync(join(dir, 'burst.wav'), wav(pcm));
    evidence.example = ['wall', 'paddle', 'catch', 'armor', 'brick', 'fire-burst', 'blast', 'impact-blast', 'escape', 'clear'];
    evidence.exampleStepMs = 800;
    const clip = evidence.example.flatMap(name => {
      const start = Math.round(cues[name].offsetMs * rate / 1000);
      const end = start + Math.round(cues[name].lastActiveMs * rate / 1000) + rate / 10;
      return samples.slice(start, end).concat(Array(rate * evidence.exampleStepMs / 1000 - (end - start)).fill(0));
    });
    writeFileSync(join(dir, 'contacts.wav'), wav(clip));
    if (prior.includes(style)) {
      const path = join(baseline, style);
      const before = readFileSync(join(path, 'cues.wav'));
      const original = JSON.parse(readFileSync(join(path, 'signals.json')));
      assert.equal(original.rate, rate);
      const compare = (name, current, previous) => {
        if (revision && style === 'industrial') {
          // A different tail length alone is not a new machine attack.
          const bytes = rate * .1 * Int16Array.BYTES_PER_ELEMENT;
          const delta = comparePcm(current.subarray(0, bytes), previous.subarray(0, bytes));
          assert.ok(delta.maxDelta > .02 * 32767, `Industrial/${name}: missing new attack`);
          return { firstMs: 100, ...delta };
        }
        const delta = comparePcm(current, previous);
        assert.ok(delta.maxDelta <= (['wall', 'warp'].includes(name) ? 0 : 1), `${style}/${name}: PCM changed`);
        return delta;
      };
      evidence.baselineComparison = Object.keys(original.cues).map(name => {
        const slice = (bank, cues) => {
          const offsets = Object.values(cues).map(c => c.offsetMs).sort((a, b) => a - b);
          const start = cues[name].offsetMs;
          const end = offsets.find(offset => offset > start);
          return bank.subarray(44 + 2 * Math.round(start * rate / 1000),
            end === undefined ? bank.length : 44 + 2 * Math.round(end * rate / 1000));
        };
        return { name, ...compare(name, slice(file, cues), slice(before, original.cues)) };
      });
      evidence.burstComparison = compare('burst', wav(pcm).subarray(44), readFileSync(join(path, 'burst.wav')).subarray(44));
    }
    writeFileSync(join(dir, 'signals.json'), JSON.stringify(evidence, null, 2) + '\n');
    if (entry === 'develop') {
      await click('#lab-toggle');
      assert.deepEqual(await evaluate('Object.keys(sound.cues).sort()'), [...names, ...labNames].sort());
      const lab = await bank(labNames);
      writeFileSync(join(dir, 'lab.wav'), wav(lab.samples));
      writeFileSync(join(dir, 'lab.json'), JSON.stringify({ browser: product, style, rate, cues: lab.cues }, null, 2) + '\n');
    }
    rendered.set(style, previous);
    assert.deepEqual(errors, []);
    assert.equal(cues.paddle.attacksMs.length, 1);
    assert.equal(cues.catch.attacksMs.length, style === 'retro' ? 3 : 2);
    assert.ok(cues.catch.lastActiveMs > cues.paddle.lastActiveMs * 2);
    console.log(style, names.length, 'cues; burst peak', mix.peak.toFixed(3), 'silent tail ms', mix.silenceMs);
  });
}
