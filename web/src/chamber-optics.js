import { MathUtils } from 'three'
import { vec } from './space.js'
import { simulate, beamHeight, spectrum, capacity, R, G, B } from './chambers.js'

const cyan = 0x23ffe6,
  alarm = 0xff2a12,
  idle = 0x151721

// Connects the authored chamber to its Three.js actors. Rotations are read
// from the rotors, rails and filter racks keep a discrete stop.
export function chamberOptics(plan, actors) {
  const parts = plan.items.map((item) => ({ item, actor: actors.find((a) => a.key === item.id) }))
  const of = (kind) => parts.filter((p) => p.item.kind === kind).map((p) => p.actor)
  const join = of('fusion')[0].item
  const mirrors = [...of('mirror'), ...of('splitter')]
  const receivers = of('receiver')
  const window = actors.find((a) => a.type === 'window')
  const shutters = [...of('shutter'), window]
  const required = [...receivers, ...mirrors]
  const stops = new Map()
  for (const { item, actor } of parts) {
    if (item.rail || item.kind === 'rack') {
      stops.set(actor, item.stop)
      actor.stop = item.stop
      actor.stops = item.rail ? item.rail.stops.length : item.panes.length
    }
  }
  let latched = new Set()

  function state() {
    const s = {}
    for (const { item, actor } of parts) {
      const entry = {}
      if (item.rotatable) entry.angle = -MathUtils.radToDeg(actor.rotor.rotation.y)
      if (stops.has(actor)) entry.stop = stops.get(actor)
      s[item.id] = entry
    }
    return s
  }

  function place(actor) {
    const item = actor.item
    const stop = stops.get(actor)
    const [x, z] = item.at
    const offset = offsets(actor)[stop]
    const p = vec(x, beamHeight, z).addScaledVector(actor.axis, offset)
    actor.root.position.copy(p)
    actor.center.copy(p)
    actor.root.updateMatrixWorld(true)
    if (item.kind === 'rack') actor.bounds?.setFromObject(actor.root)
    else actor.bounds?.setFromCenterAndSize(p, vec(2.2, 1.9, 2.2))
  }

  // Rails and racks move one stop at a time, towards +axis for a positive move.
  function offsets(actor) {
    const item = actor.item
    if (item.rail) return item.rail.stops
    return item.panes.map((_, k) => ((item.panes.length - 1) / 2 - k) * 2.4)
  }
  function step(actor, move) {
    if (actor.disabled || !stops.has(actor) || !move) return
    const list = offsets(actor)
    const now = list[stops.get(actor)]
    let next = -1
    list.forEach((o, i) => {
      if ((o - now) * move > 1e-6 && (next < 0 || Math.abs(o - now) < Math.abs(list[next] - now)))
        next = i
    })
    if (next < 0) return
    stops.set(actor, next)
    actor.stop = next
    place(actor)
  }

  function update() {
    const sim = simulate(plan, state(), latched)
    latched = sim.latched
    window.open = sim.solved
    // The lenses sit on different horizontal planes, including when both
    // beams retrace the same route during a carriage adjustment.
    const paths = sim.paths.map(({ color, points }) => {
      const height = color === (G | B) ? plan.cyanHeight : beamHeight
      return points.map(([x, z]) => vec(x, height, z))
    })
    const actorOf = (item) => parts.find((p) => p.item === item)?.actor
    const lit = new Set()
    for (const item of sim.touched) {
      if (['mirror', 'splitter', 'rack'].includes(item.kind)) lit.add(actorOf(item))
    }
    const satisfied = new Set([...sim.satisfied].map(actorOf))
    for (const a of satisfied) lit.add(a)
    return {
      paths,
      colors: sim.paths.map((p) => p.color),
      points: paths.flat(),
      lit,
      satisfied,
      progress: required.filter((a) => lit.has(a)).length,
      latched: new Set(latched),
      inputs: sim.hits.get(join)?.color ?? 0,
      sim,
      unlocked: sim.solved,
    }
  }

  const emission = (a, color, scale = 2) =>
    a.indicator.uniforms.emission.value.set(color).multiplyScalar(scale)
  // Each port shows its own input. The core stays dark until both are lit.
  function paint(result) {
    const { sim } = result
    for (const { item, actor } of parts) {
      const hit = sim.hits.get(item)
      if (item.kind === 'mirror') {
        emission(actor, result.lit.has(actor) ? cyan : idle, 1.25)
      } else if (item.kind === 'emitter' && item.requires) {
        emission(actor, latched.has(item.requires) ? spectrum[item.color] : idle, 1.2)
      } else if (item.kind === 'receiver') {
        if (result.satisfied.has(actor)) emission(actor, item.latch ? cyan : spectrum[item.color])
        else if (hit?.color) emission(actor, spectrum[hit.color], 0.9)
        else emission(actor, item.latch ? alarm : idle, 0.7)
        const lamp = actor.lamps?.[0]
        if (lamp) lamp.uniforms.emission.value.set(latched.has(item.latch) ? 0xffac55 : 0x805034)
      } else if (item.kind === 'fusion') {
        const saturated = hit?.count > capacity
        const out = sim.outputs.get(item) ?? 0
        emission(actor, saturated ? alarm : out ? spectrum[out] : idle, saturated ? 2.4 : 2)
        actor.lamps?.forEach((lamp, i) => {
          const color = i === 0 ? R : G | B
          lamp.uniforms.emission.value
            .set(spectrum[color])
            .multiplyScalar(hit?.color & color ? 2 : 0.18)
        })
      } else if (item.kind === 'prism')
        emission(actor, hit?.color ? spectrum[hit.color] : idle, 1.4)
      else if (item.kind === 'rack') emission(actor, spectrum[item.panes[stops.get(actor)]], 2)
      else if (item.kind === 'shutter') {
        const open = latched.has(item.latch)
        actor.lamps?.forEach((lamp) =>
          lamp.uniforms.emission.value.set(open ? cyan : alarm).multiplyScalar(1.6),
        )
      }
    }
  }

  // Shutters sink into the floor after their latch.
  for (const a of shutters) {
    a.opening = 0
    a.open = false
  }
  function animate(dt) {
    for (const a of shutters) {
      if (a !== window) a.open = latched.has(a.item.latch)
      const target = a.open ? 1 : 0
      a.opening = MathUtils.clamp(a.opening + (target ? dt : -dt) * 0.8, 0, 1)
      a.root.position.y =
        a.center.y + (a === window ? 4.3 : -2.95) * MathUtils.smoothstep(a.opening, 0, 1)
    }
  }
  const moving = () => shutters.some((a) => a.opening !== (a.open ? 1 : 0))

  return {
    plan,
    shutters,
    mirrors,
    receivers,
    receiver: receivers.at(-1),
    required,
    update,
    step,
    paint,
    animate,
    moving,
    parts,
  }
}
