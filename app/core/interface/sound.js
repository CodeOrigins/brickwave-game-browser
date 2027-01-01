'use strict';

const noiseBuffers = new WeakMap();
function noiseSource(context) {
  if (!noiseBuffers.has(context)) {
    const buffer = context.createBuffer(1, 12000, 24000);
    const data = buffer.getChannelData(0);
    let seed = 125;
    for (let i = 0; i < data.length; i++) {
      seed = seed * 16807 % 2147483647;
      data[i] = seed / 1073741824 - 1;
    }
    noiseBuffers.set(context, buffer);
  }
  const source = context.createBufferSource();
  source.buffer = noiseBuffers.get(context);
  return source;
}

// [start, duration, initial Hz, final Hz, waveform, peak gain, optional attack and glide] in seconds.
function playCue(context, output, notes) {
  // Queue on a whole render block: the clock can advance four 128-frame quanta during setup.
  const clock = context.currentTime;
  const now = clock > 0 && context.state === 'running' ? clock + 512 / context.sampleRate : clock;
  for (const [delay, duration, hz, endHz, waveform, volume, attack = .004, glide = duration] of notes) {
    const noise = waveform === 'noise';
    const source = noise ? noiseSource(context) : context.createOscillator();
    const tone = noise ? source.connect(context.createBiquadFilter()) : source;
    const gain = context.createGain();
    const start = now + delay;
    const end = start + duration;
    tone.type = noise ? 'bandpass' : waveform;
    tone.frequency.setValueAtTime(hz, start);
    tone.frequency.exponentialRampToValueAtTime(endHz, start + glide);
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(volume, start + attack);
    gain.gain.exponentialRampToValueAtTime(.0001, end);
    tone.connect(gain).connect(output);
    source.start(start);
    source.stop(end);
  }
}

class Sound {
  enabled = true;
  voiced = new Set();

  beginFrame() {
    this.voiced.clear();
  }

  present(name) {
    // Play one transient per kind per frame, even when a blast clears several rows.
    if (this.cues && !this.voiced.has(name)) this.play(name);
    if (['brick', 'armor', 'blast', 'wall', 'fire-burst', 'impact-blast', 'rebuild'].includes(name)) this.voiced.add(name);
  }

  unlock() {
    if (!this.enabled) return;
    if (!this.context) {
      if (!window.AudioContext) {
        this.unavailable('audioUnsupported');
        return;
      }
      try {
        this.context = new AudioContext();
      } catch (error) {
        if (!(error instanceof DOMException)) throw error;
        this.unavailable('audioError', error);
        return;
      }
      this.master = this.context.createGain();
      this.master.connect(this.context.destination);
    }
    if (this.context.state === 'suspended') {
      this.context.resume().catch(error => this.unavailable('audioError', error));
    }
  }

  unavailable(key, error) {
    this.enabled = false;
    this.stop();
    if (error) console.warn('Could not start Web Audio:', error);
    disableSound(key);
  }

  toggle() {
    this.enabled = !this.enabled;
    if (this.enabled) this.unlock();
    else this.stop();
    if (this.master) this.master.gain.value = this.enabled ? 1 : 0;
  }

  stop() {
    if (!this.channel) return;
    // Retire the whole group, including notes scheduled later in a jingle.
    if (this.enabled && this.context.state === 'running') {
      const now = this.context.currentTime;
      this.channel.gain.setValueAtTime(1, now);
      this.channel.gain.linearRampToValueAtTime(0, now + .003);
    } else {
      this.channel.disconnect();
    }
    this.channel = null;
  }

  play(name) {
    if (!this.enabled || !this.context) return;
    if (!this.channel) {
      this.channel = this.context.createGain();
      this.channel.connect(this.master);
    }
    playCue(this.context, this.channel, this.cues[name]);
  }
}
