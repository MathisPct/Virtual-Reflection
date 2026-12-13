import { vec } from './space.js'
import { trace } from './optics.js'
import { cell, rise, beamHeight, perimeter } from './complex.js'
import { primary, railDistance, workshop } from './workshop.js'

function moveTo(actor, position) {
  actor.root.position.copy(position)
  actor.center.copy(position)
  actor.root.updateMatrixWorld(true)
  actor.bounds?.setFromCenterAndSize(actor.center, vec(2.2, 1.9, 2.2))
}

export function complexOptics(plan, actors) {
  const mirrors = actors.filter((a) => a.type === 'mirror')
  const receivers = actors.filter((a) => a.type === 'receiver')
  const receiver = receivers.at(-1)
  const required = []
  const gates = actors.filter((a) => a.type === 'gate')
  const circuits = plan.decks.map((deck) => {
    const y = deck.floor * rise + beamHeight
    const point = (x, z) => vec(x, y, z)
    const walls = perimeter(deck).map(({ x, z, dx, dz }) => [
      point(x - 3 * dz, z - 3 * dx),
      point(x + 3 * dz, z + 3 * dx),
    ])
    const local = actors.filter((a) => a.floor === deck.floor)
    const get = (type) => local.find((a) => a.type === type)
    const panels = local.filter((a) => a.type === 'mirror')
    const branch = panels.slice(0, deck.route.length - 2)
    const relay = receivers[deck.floor]
    const contacts = local.filter((a) => a.type === 'contact')
    const machine = workshop(deck.workshop)
    const shuttle = get('shuttle'),
      prism = get('prism'),
      combiner = get('combiner')
    const fork = prism.center
    walls.push([point(fork.x + 3, -deck.side * 3), point(fork.x + 9, -deck.side * 3)])
    for (const c of local.filter((a) => a.type === 'receiver'))
      walls.push([c.center.clone().sub(c.across), c.center.clone().add(c.across), c])
    for (const panel of panels) panel.stop = panel.slide?.offset
    required.push(...contacts, ...branch, relay)
    if (deck.floor) required.push(panels.at(-1), receiver)
    return {
      deck,
      point,
      walls,
      panels,
      branch,
      relay,
      machine,
      prism,
      shuttle,
      combiner,
      contacts,
    }
  })

  function step(a, move, turn) {
    const { machine } = circuits[a.floor]
    const state = machine.state
    if (a.type === 'prism') state.phase = (state.phase + turn + 3) % 3
    if (a.type === 'shuttle') {
      if (turn) state.bank *= -1
      state.slot = Math.max(0, Math.min(2, state.slot + move))
    }
    if (a.slide && move) {
      const offset = Math.max(-1, Math.min(1, a.stop + move))
      const delta = vec(a.slide.x, 0, a.slide.z).multiplyScalar((offset - a.stop) * 1.65)
      moveTo(a, a.center.clone().add(delta))
      a.stop = offset
    }
  }

  function tick(dt) {
    let changed = false
    for (const c of circuits) if (c.machine.tick(dt)) changed = true
    return changed
  }

  function update() {
    const lit = new Set(),
      paths = [],
      colors = [],
      open = [false, false],
      signals = []
    const beam = (color, points) => {
      paths.push(points)
      colors.push(color)
    }
    for (const {
      deck,
      point,
      walls,
      panels,
      branch,
      relay,
      machine,
      prism,
      shuttle,
      combiner,
      contacts,
    } of circuits) {
      const { floor, start, split, end, side } = deck
      const power = floor === 0 || open[floor - 1]
      const sig = machine.resolve(power)
      signals.push(sig)
      const { phase, bank, slot, height, stage } = machine.state
      const fork = point(split * cell, 0)
      const rail = point(fork.x, -side * railDistance(slot))
      prism.rotor.rotation.y = (-phase * Math.PI * 2) / 3
      shuttle.rotor.rotation.y = (side * bank * Math.PI) / 4
      moveTo(shuttle, rail)
      const lift = branch[0]
      moveTo(lift, vec(lift.center.x, fork.y - 2 + 2 * height, lift.center.z))
      if (!power) continue
      beam(7, [point(start * cell, 0), fork])
      beam(sig.bypass, [fork, combiner.center])
      const hit = contacts[sig.index]
      beam(sig.channel, [fork, rail, hit?.center ?? point(fork.x + bank * 9, rail.z)])
      for (let i = 0; i < stage; i++) lit.add(contacts[i])
      if (hit === contacts.at(-1)) {
        const high = hit.center.clone().add(vec(0, 2.9, 0))
        const corner = combiner.center.clone().add(vec(0, 2.9, 0))
        beam(sig.channel, [
          hit.center,
          high,
          vec(corner.x, high.y, high.z),
          corner,
          combiner.center,
        ])
      }
      const edges = walls.slice()
      for (const a of panels) {
        if (a.lift && height < 1) continue
        const axis = vec(1, 0, 0).applyQuaternion(a.rotor.quaternion).multiplyScalar(1.05)
        edges.push([a.center.clone().sub(axis), a.center.clone().add(axis), a])
      }
      const gate = [point((split + 1) * cell, -3), point((split + 1) * cell, 3)]
      const sideRay = trace(fork, vec(0, 0, side), [...edges, gate])
      const lateral = primary(phase + 1)
      beam(lateral, sideRay.points)
      const complete = sideRay.lit.has(relay) && branch.every((a) => sideRay.lit.has(a))
      const expected = machine.expose(complete, lateral)
      for (const a of sideRay.lit)
        if (a.type === 'mirror' || (a === relay && lateral === expected)) lit.add(a)
      open[floor] = sig.powered && lit.has(relay) && branch.every((a) => lit.has(a))
      if (!open[floor]) beam(sig.output, [combiner.center, point(gate[0].x, 0)])
      else if (!floor) {
        const bottom = point(end * cell, 0)
        beam(sig.output, [combiner.center, bottom, bottom.clone().add(vec(0, rise, 0))])
      } else {
        const tail = trace(combiner.center, vec(1, 0, 0), edges)
        for (const a of tail.lit) lit.add(a)
        beam(sig.output, tail.points)
      }
    }
    return {
      paths,
      colors,
      signals,
      points: paths.flat(),
      lit,
      open,
      unlocked: open[1] && required.every((a) => lit.has(a)),
    }
  }
  return { mirrors, receivers, gates, receiver, required, update, circuits, step, tick }
}
