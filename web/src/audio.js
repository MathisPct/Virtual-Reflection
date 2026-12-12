const rnd = (n) => 1 + Math.floor(Math.random() * n)
export class Sound {
  constructor() {
    this.enabled = true
    this.clips = new Map()
    this.beat = 0
  }
  start() {
    if (!this.enabled || !window.AudioContext) return
    if (!this.ctx) {
      this.ctx = new AudioContext()
      this.master = this.ctx.createGain()
      this.master.connect(this.ctx.destination)
      this.hum = this.ctx.createGain()
      this.hum.gain.value = 0.015
      this.hum.connect(this.master)
      for (const frequency of [49, 99, 150]) {
        const osc = this.ctx.createOscillator()
        osc.frequency.value = frequency
        osc.connect(this.hum)
        osc.start()
      }
    }
    this.ctx.resume().catch(() => {})
  }
  play(name, volume = 0.25, loop = false) {
    if (!this.enabled) return
    if (!this.clips.has(name)) this.clips.set(name, new Audio('./audio/' + name + '.mp3'))
    const sound = this.clips.get(name)
    if (loop && !sound.paused) return
    sound.loop = loop
    sound.volume = volume
    sound.currentTime = 0
    sound.play().catch(() => {})
  }
  ambiance(ending = false) {
    this.stop(ending ? 'deep_steampunk_1' : 'mausic_loop')
    this.play(ending ? 'mausic_loop' : 'deep_steampunk_1', ending ? 0.48 : 0.24, true)
  }
  select(on) {
    this.play(on ? 'click_' + rnd(6) : 'out_1', 0.35)
  }
  jump() {
    this.play('teleport_' + rnd(4), 0.28)
  }
  stop(name) {
    this.clips.get(name)?.pause()
  }
  pause() {
    for (const a of this.clips.values()) a.pause()
    this.ctx?.suspend().catch(() => {})
  }
  tone(hz, vol, duration, end = hz) {
    if (!this.ctx || !this.enabled) return
    const t = this.ctx.currentTime,
      o = this.ctx.createOscillator(),
      g = this.ctx.createGain()
    o.frequency.setValueAtTime(hz, t)
    o.frequency.exponentialRampToValueAtTime(end, t + duration)
    g.gain.setValueAtTime(0, t)
    g.gain.linearRampToValueAtTime(vol, t + 0.012)
    g.gain.exponentialRampToValueAtTime(0.0001, t + duration)
    o.connect(g).connect(this.master)
    o.start(t)
    o.stop(t + duration)
  }
  tick(dt, tension, power) {
    if (!this.ctx || !this.enabled) return
    this.hum.gain.setTargetAtTime(0.013 * power, this.ctx.currentTime, 0.015)
    this.beat -= dt
    if (this.beat <= 0) {
      this.beat = 1.28 - 0.69 * tension
      this.tone(80, 0.02 + 0.12 * tension, 0.29, 39)
    }
  }
}
