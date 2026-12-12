import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Ambience, waveforms } from '../src/ambience.js'
import { Sound } from '../src/audio.js'

const close = (value, expected, tolerance = 0.001) =>
  assert.ok(Math.abs(value - expected) < tolerance, value + ' vs ' + expected)

function run(a, seconds) {
  const events = []
  for (let i = 0; i < seconds * 60; i++) {
    a.step(1 / 60, (sound, gain, pitch) => events.push({ sound, gain, pitch, at: i / 60 }))
  }
  return events
}

test('Unity ballast harmonics, crackle and double heartbeat at both common sample rates', () => {
  for (const rate of [44100, 48000]) {
    const { hum, buzz, heart } = waveforms(rate)
    assert.equal(hum.length, rate * 2)
    assert.equal(buzz.length, (rate * 35) / 100)
    assert.equal(heart.length, (rate * 6) / 10)
    // Project the two-second loop onto the original hum frequencies.
    for (const [hz, amplitude] of [
      [50, 0.048],
      [100, 0.3],
      [200, 0.168],
      [300, 0.084],
      [1200, 0.03],
    ]) {
      let sum = 0
      for (let i = 0; i < hum.length; i++) sum += hum[i] * Math.sin((2 * Math.PI * hz * i) / rate)
      close(sum / rate, amplitude)
    }
    close(buzz[0], -0.0258547)
    assert.ok(Math.abs(buzz.at(-1)) < 0.0001)
    assert.ok(heart[Math.round(0.0045 * rate)] > 0.88)
    assert.ok(Math.abs(heart[Math.round(0.21 * rate)]) < 0.02)
    assert.ok(heart[Math.round(0.225 * rate)] > 0.59)
    assert.ok(Math.abs(heart.at(-1)) < 0.001)
  }
})

test('Relays count towards tension, heart fades in above 35% and recedes after relocking', () => {
  const a = new Ambience(() => 0.5)
  a.sensors(0, 0, false)
  assert.deepEqual(run(a, 3), [])
  close(a.humGain, 0.055)
  a.sensors(1, 5, false)
  assert.deepEqual(run(a, 8), [])
  close(a.tension, 0.32)
  a.sensors(2, 5, false)
  run(a, 0.2)
  assert.ok(a.tension > 0.32 && a.tension < 0.35)
  const rising = run(a, 5)
  assert.ok(rising.length > 4)
  assert.ok(rising[0].gain < rising.at(-1).gain)
  close(a.tension, 0.49)
  a.sensors(3, 5, true)
  run(a, 8)
  close(a.tension, 1)
  close(a.humGain, 0.14)
  const full = run(a, 12)
  assert.equal(full.length, 23)
  for (const e of full) {
    assert.equal(e.sound, 'heart')
    close(e.gain, 0.55)
  }
  a.sensors(0, 5, false)
  assert.ok(run(a, 2).length > 0)
  assert.deepEqual(run(a, 5), [])
  close(a.tension, 0.15)
})

test('A blackout cuts the hum and triggers a stronger crackle on recovery', () => {
  const sequence = [0, 0, 0.5]
  const a = new Ambience(() => sequence.shift() ?? 0.5)
  const [cut] = run(a, 0.25)
  assert.equal(cut.sound, 'buzz')
  close(cut.gain, 0.25 * 0.8 * 0.49)
  close(a.power, 0.02)
  close(a.humGain, 0.055 * 0.02)
  close(a.humPitch, 0.9608)
  const [restart] = run(a, 0.25)
  assert.equal(restart.sound, 'buzz')
  assert.ok(restart.gain > cut.gain)
  assert.ok(a.burst > 0)
  assert.equal(a.supply, 1)
  run(a, 0.5)
  close(a.power, 1)
})

test('The muted game still updates lights and tension without a browser audio context', () => {
  const sound = new Sound()
  sound.enabled = false
  sound.enter('game')
  sound.ambience.sensors(3, 3, true)
  assert.ok(sound.tick(4).tension > 0.99)
  sound.enter('end')
  close(sound.tick(0.1).tension, 0.15)
  sound.enter('home')
  assert.equal(sound.track, null)
})
