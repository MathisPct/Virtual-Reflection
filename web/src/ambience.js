// Port of Assets/Scripts/Ambience/BackroomsAmbience.cs. The clips have fixed
// seeds in Unity. Only the timing and pitch of the electrical faults vary.
function unityRandom(seed) {
  // Subtractive generator used by System.Random(int) in the Unity runtime.
  const max = 2147483647
  const values = new Int32Array(55)
  let a = 161803398 - seed,
    b = 1
  values[54] = a
  for (let i = 1; i < 55; i++) {
    const index = ((21 * i) % 55) - 1
    values[index] = b
    b = (a - b + max) % max
    a = values[index]
  }
  for (let pass = 0; pass < 4; pass++)
    for (let i = 0; i < 55; i++) values[i] = (values[i] - values[(i + 31) % 55] + max) % max
  let i = 0
  return () => {
    const value = (values[i] - values[(i + 21) % 55] + max) % max
    values[i] = value
    i = (i + 1) % 55
    return value / max
  }
}

export function waveforms(sampleRate) {
  const tau = 2 * Math.PI
  function clip(duration, sample) {
    const data = new Float32Array(Math.round(duration * sampleRate))
    for (let i = 0; i < data.length; i++) data[i] = sample(i / sampleRate, i)
    return data
  }
  const hiss = unityRandom(1234),
    noise = unityRandom(42)
  // Two whole seconds of mains hum, ballast harmonics and fluorescent whine.
  const hum = clip(2, (t) => {
    const phase = tau * 100 * t
    return (
      0.6 *
      (0.5 * Math.sin(phase) +
        0.28 * Math.sin(2 * phase) +
        0.14 * Math.sin(3 * phase) +
        0.08 * Math.sin(0.5 * phase) +
        0.05 * Math.sin(12 * phase) +
        0.04 * (2 * hiss() - 1))
    )
  })
  let gate = 1
  const buzz = clip(0.35, (t, i) => {
    if (i % Math.floor(sampleRate / 60) === 0) gate = noise() < 0.6 ? 1 : 0.1
    const saw = 2 * (100 * t - Math.floor(100 * t + 0.5))
    return (0.55 * saw + 0.45 * (2 * noise() - 1)) * gate * (1 - t / 0.35) * 0.8
  })
  const heart = clip(0.6, (t) => {
    const second = Math.max(0, t - 0.22)
    return (
      Math.sin(tau * 55 * t) * Math.exp(-22 * t) +
      0.7 * Math.sin(tau * 48 * second) * Math.exp(-26 * second)
    )
  })
  return { hum, buzz, heart }
}

export class Ambience {
  constructor(random = Math.random) {
    this.random = random
    this.tension = this.target = 0.15
    this.velocity = this.phase = this.burst = this.stutter = this.blackout = 0
    this.power = this.tube = this.supply = 1
    this.shimmer = this.from = this.to = this.pulse = 0
  }
  sensors(lit, total, unlocked) {
    this.target = unlocked ? 1 : 0.15 + 0.85 * (total ? lit / total : 0)
  }
  step(dt, play) {
    // SmoothDamp with the original 1.2 s response, including velocity when
    // the beam moves back and forth across a sensor.
    const omega = 2 / 1.2,
      x = omega * dt
    const decay = 1 / (1 + x + 0.48 * x * x + 0.235 * x ** 3)
    const offset = this.tension - this.target
    const temp = (this.velocity + omega * offset) * dt
    this.velocity = (this.velocity - omega * temp) * decay
    this.tension = this.target + (offset + temp) * decay
    const t = this.tension
    this.electricity(dt, play)
    this.phase += (dt * (55 + 60 * t)) / 60
    if (this.phase >= 1) {
      this.phase -= 1
      if (t > 0.35) play('heart', (0.55 * (t - 0.35)) / 0.65, 1)
    }
    const peak = (at) => Math.exp(-(((this.phase - at) / 0.05) ** 2))
    this.pulse = (peak(0.02) + 0.6 * peak(0.24)) * Math.max(0, (t - 0.175) / 0.825)
    this.humGain = (0.04 + 0.1 * t) * this.power
    this.humPitch = 1 + (this.power - 1) * 0.04
  }
  electricity(dt, play) {
    const t = this.tension,
      random = this.random
    const buzz = (strength) => play('buzz', 0.25 * strength * (0.4 + 0.6 * t), 0.85 + 0.35 * random())
    if (this.blackout > 0) {
      this.blackout -= dt
      this.supply = Math.max(0.02, this.supply - 12 * dt)
      if (this.blackout <= 0) {
        this.supply = 1
        this.burst = Math.max(this.burst, 0.5)
        this.stutter = 0
        buzz(1)
      }
    } else if (random() < 0.07 * t * t * dt) {
      this.blackout = 0.4 + random() * (0.4 + 1.2 * t)
      buzz(0.8)
    }
    if (this.burst <= 0 && random() < (0.05 + 1.55 * t) * dt) {
      this.burst = 0.08 + random() * (0.22 + t)
      this.stutter = 0
      buzz(0.6)
    }
    if (this.burst > 0) {
      this.burst -= dt
      this.stutter -= dt
      if (this.stutter <= 0) {
        this.stutter = 0.02 + 0.09 * random()
        this.tube =
          random() < 0.55 ? 1 - 0.45 * (1 + t) * (0.6 + 0.4 * random()) : 0.85 + 0.25 * random()
      }
    } else this.tube = 1

    // Smooth noise at 9 Hz substitutes for Mathf.PerlinNoise.
    this.shimmer += dt * 9
    if (this.shimmer >= 1) {
      this.shimmer -= 1
      this.from = this.to
      this.to = random() - 0.5
    }
    const s = this.shimmer
    const drift = this.from + (this.to - this.from) * s * s * (3 - 2 * s)
    this.power = (this.tube + drift * 0.06 * (0.4 + t)) * this.supply
  }
}
