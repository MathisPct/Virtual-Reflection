import { vec } from './space.js'
import { cast, trace } from './optics.js'
import { cell, rise, beamHeight, perimeter } from './complex.js'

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
    const panels = mirrors.filter((a) => a.floor === deck.floor)
    const branch = panels.slice(0, deck.route.length - 2)
    const relay = receivers[deck.floor]
    required.push(...branch, relay)
    if (deck.floor) required.push(panels.at(-1), receiver)
    return { deck, point, walls, panels, branch, relay }
  })
  // Each splitter transmits straight on and reflects sideways. Resolve the
  // side circuit first so opening AND losing a relay take effect this frame.
  function update() {
    const lit = new Set(),
      paths = [],
      open = [false, false]
    const trunk = []
    for (const { deck, point, walls, panels, branch, relay } of circuits) {
      const { floor, start, split, end, side } = deck
      const fork = point(split * cell, 0)
      trunk.push(point(start * cell, 0), fork)
      const edges = walls.slice()
      for (const a of panels) {
        const axis = vec(1, 0, 0).applyQuaternion(a.rotor.quaternion).multiplyScalar(1.05)
        edges.push([a.center.clone().sub(axis), a.center.clone().add(axis), a])
      }
      for (const a of receivers.filter((a) => a.floor === floor)) {
        edges.push([a.center.clone().sub(a.across), a.center.clone().add(a.across), a])
      }
      const gate = [point((split + 1) * cell, -3), point((split + 1) * cell, 3)]
      const sideRay = trace(fork, vec(0, 0, side), [...edges, gate])
      paths.push(sideRay.points)
      for (const a of sideRay.lit) lit.add(a)
      open[floor] = lit.has(relay) && branch.every((a) => lit.has(a))
      if (!open[floor]) {
        trunk.push(cast(fork, vec(1, 0, 0), [gate]).point)
        break
      }
      if (!floor) trunk.push(point(end * cell, 0))
      else {
        const tail = trace(fork, vec(1, 0, 0), edges)
        for (const a of tail.lit) lit.add(a)
        trunk.push(...tail.points.slice(1))
      }
    }
    paths.unshift(trunk)
    return { paths, points: paths.flat(), lit, open, unlocked: required.every((a) => lit.has(a)) }
  }
  return { mirrors, receivers, gates, receiver, required, update }
}
