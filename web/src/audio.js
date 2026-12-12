import { Ambience, waveforms } from './ambience.js'

const rnd = (n) => 1 + Math.floor(Math.random() * n)
const url = (name) => './audio/' + name + '.mp3'
const endingFade = Float32Array.from({ length: 65 }, (_, i) => {
  const x = i / 64
  return 0.6 * x * x * (3 - 2 * x)
})

export class Sound {
  constructor() {
    this.enabled = true
    this.clips = new Map()
    this.voices = new Set()
    this.enter('home')
  }
  setup() {
    const ctx = (this.ctx = new AudioContext())
    // Leave the original gains intact except when loud transients coincide.
    this.master = ctx.createDynamicsCompressor()
    this.master.threshold.value = -2
    this.master.knee.value = 2
    this.master.ratio.value = 18
    this.master.attack.value = 0.001
    this.master.release.value = 0.12
    this.master.connect(ctx.destination)
    for (const [name, data] of Object.entries(waveforms(ctx.sampleRate))) {
      const buffer = ctx.createBuffer(1, data.length, ctx.sampleRate)
      buffer.copyToChannel(data, 0)
      this.clips.set(name, buffer)
    }
    this.hum = this.voice(this.clips.get('hum'), 0, 1, ctx.currentTime, true)
    // Stream the long stereo tracks to avoid retaining ~60 MB of PCM on mobile.
    this.player = new Audio()
    this.player.loop = true
    this.music = ctx.createGain()
    ctx.createMediaElementSource(this.player).connect(this.music).connect(this.master)
  }
  start() {
    if (!this.enabled || document.hidden || !window.AudioContext) return
    if (!this.ctx) this.setup()
    if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {})
    this.stream()
    if (!this.timer) {
      this.next = this.ctx.currentTime
      this.timer = setInterval(() => this.schedule(), 30)
    }
  }
  suspend() {
    clearInterval(this.timer)
    this.timer = null
    this.player?.pause()
    this.frames.length = 0
    if (!this.enabled) this.stopVoices()
    this.ctx?.suspend().catch(() => {})
  }
  stopVoices() {
    for (const source of this.voices) source.stop()
    this.voices.clear()
  }
  enter(scene) {
    this.ambience = new Ambience()
    this.frames = []
    this.stopVoices()
    const track = scene === 'game' ? 'deep_steampunk_1' : scene === 'end' ? 'mausic_loop' : null
    if (track === this.track) return
    this.track = track
    this.player?.pause()
    this.fallback?.stop()
    this.fallback = null
    this.loaded = null
    if (this.ctx) {
      // WebKit can drain buffered media even after pause().
      this.music.gain.cancelScheduledValues(0)
      this.music.gain.setValueAtTime(0, this.ctx.currentTime)
      this.stream()
    }
  }
  stream() {
    if (!this.enabled || document.hidden || !this.track || this.fallback) return
    const name = this.track
    const player = this.player
    if (this.loaded !== name) {
      this.loaded = name
      player.src = url(name)
      this.fadeIn = name === 'mausic_loop'
      if (!this.fadeIn) this.music.gain.setValueAtTime(1, this.ctx.currentTime)
    }
    if (!player.paused) return
    const fade = () => {
      if (this.track !== name || !this.fadeIn) return
      this.fadeIn = false
      this.music.gain.setValueCurveAtTime(endingFade, this.ctx.currentTime, 4)
    }
    player
      .play()
      .then(fade)
      .catch(async (error) => {
        if (error.name === 'AbortError' || this.track !== name) return
        // Some mobile browsers allow a gesture-unlocked AudioContext but block
        // HTML media playback on a later scene transition.
        const buffer = await this.decode(name)
        if (!buffer || this.track !== name || this.fallback || !player.paused) return
        this.fallback = this.voice(buffer, 1, 1, this.ctx.currentTime, true, this.music).source
        fade()
      })
  }
  async decode(name) {
    try {
      const response = await fetch(url(name))
      if (!response.ok) throw new Error(response.statusText)
      return await this.ctx.decodeAudioData(await response.arrayBuffer())
    } catch (error) {
      console.warn('Audio unavailable:', name, error)
    }
  }
  voice(buffer, volume, pitch, when, loop = false, output = this.master) {
    const source = this.ctx.createBufferSource(),
      gain = this.ctx.createGain()
    source.buffer = buffer
    source.loop = loop
    source.playbackRate.value = pitch
    gain.gain.value = volume
    source.connect(gain).connect(output)
    if (!loop) {
      this.voices.add(source)
      source.onended = () => this.voices.delete(source)
    }
    source.start(when)
    return { source, gain: gain.gain }
  }
  async effect(name, volume) {
    if (!this.enabled || !this.ctx || document.hidden) return
    const scene = this.ambience
    if (!this.clips.has(name)) this.clips.set(name, this.decode(name))
    const clip = await this.clips.get(name)
    if (clip && this.enabled && !document.hidden && this.ambience === scene)
      this.voice(clip, volume, 1, this.ctx.currentTime)
  }
  select(on, type) {
    this.effect(on ? 'click_' + rnd(6) : 'out_1', type === 'tower' ? 0.58 : 0.53)
  }
  jump() {
    this.effect('teleport_' + rnd(4), 1)
  }
  // Run on the audio clock, independent of render speed, including in pause.
  schedule() {
    if (document.hidden || this.ctx.state !== 'running') return
    const now = this.ctx.currentTime
    this.next = Math.max(this.next, now - 0.2)
    const a = this.ambience
    while (this.next < now + 0.055) {
      const when = Math.max(now, this.next)
      a.step(1 / 60, (name, gain, pitch) => this.voice(this.clips.get(name), gain, pitch, when))
      this.hum.gain.setTargetAtTime(a.humGain, when, 0.024)
      this.hum.source.playbackRate.setTargetAtTime(a.humPitch, when, 0.005)
      // Keep the picture on the audible event, not the end of the lookahead.
      const { tension, supply, power, pulse } = a
      this.frames.push({ when, tension, supply, power, pulse })
      if (this.frames.length > 12) this.frames.shift()
      this.next += 1 / 60
    }
  }
  // Keep the lights and breathing alive even before audio is unlocked or when muted.
  tick(dt) {
    if (this.timer && this.ctx.state === 'running') {
      const now = this.ctx.currentTime - (this.ctx.outputLatency || 0)
      while (this.frames.length > 1 && this.frames[1].when <= now) this.frames.shift()
      return this.frames[0] || this.ambience
    }
    while (dt > 0) {
      const step = Math.min(dt, 1 / 60)
      this.ambience.step(step, () => {})
      dt -= step
    }
    return this.ambience
  }
}
