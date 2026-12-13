// The same integer draws and cell coordinates are used by ComplexPlan.cs.
// In plan space +x follows the trunk. Each deck has its own side circuit.
export const cell = 6,
  rise = 8,
  beamHeight = 1.8
export const validSeed = (s) => /^[1-9]\d{0,5}$/.test(String(s))

export function complexPlan(seed) {
  if (!validSeed(seed)) throw new RangeError('Graine attendue entre 1 et 999999')
  let state = Number(seed)
  function draw(n) {
    state ^= state << 13
    state ^= state >>> 17
    state ^= state << 5
    return (state >>> 0) % n
  }
  const sign = () => (draw(2) ? 1 : -1)
  const decks = [],
    mirrors = []
  let start = -draw(3)
  for (let floor = 0; floor < 2; floor++) {
    const split = start + 1 + draw(2),
      end = split + 3 + draw(2)
    const side = sign(),
      depth = 2 + draw(2),
      run = sign() * (2 + draw(2))
    const z = side * depth,
      x = split + run
    const turn = depth === 3 && draw(2) ? -side : side
    const tail = z + turn * (turn === side ? 1 + draw(2) : 1)
    const route = [
      [split, 0],
      [split, z],
      [x, z],
      [x, tail],
    ]
    if (draw(2)) {
      const along = turn === side ? sign() : Math.sign(run)
      route.push([x + along * (1 + draw(2)), tail])
    }
    const finish = [
      [split, 0],
      [end, 0],
    ]
    if (floor) finish.push([end, -side * (2 + draw(2))])
    const tiles = new Map()
    function tile(x, z, platform = false) {
      const key = x + ',' + z
      if (platform || !tiles.has(key)) tiles.set(key, { x, z, platform })
    }
    function corridor(path) {
      let [x, z] = path[0]
      tile(x, z, true)
      for (const [tx, tz] of path.slice(1)) {
        while (x !== tx || z !== tz) {
          x += Math.sign(tx - x)
          z += Math.sign(tz - z)
          tile(x, z, x === tx && z === tz)
        }
      }
    }
    corridor([[start, 0], ...finish])
    corridor(route)
    if (floor) tile(start - 1, 0, true) // Gallery overlooking the lower catwalk.
    // An observation bay widens the first elbow on the outside of the bend.
    tile(split - Math.sign(run), z, true)
    if (draw(2)) tile(split - Math.sign(run), z - side, true)
    const deck = { floor, start, split, side, end, route, finish, tiles, mirrors: [] }
    for (const path of [route, finish]) {
      for (let i = 1; i < path.length - 1; i++) {
        const [x, z] = path[i],
          [px, pz] = path[i - 1],
          [nx, nz] = path[i + 1]
        const dx = Math.sign(x - px),
          dz = Math.sign(z - pz)
        // The panel bisects the incoming and outgoing vectors.
        const solution = 45 * (dx + Math.sign(nx - x)) * (dz + Math.sign(nz - z))
        // Skip near-parallel starting faces, so the first impact is always visible.
        const direction = sign(),
          roll = draw(34)
        const angle = solution + direction * (20 + roll + (roll >= 17 ? 17 : 0))
        const offset = (sign() * (15 + draw(7))) / 10
        // The outside corner sees both arms of the bend. The final camera
        // instead looks down the main corridor through the second shutter.
        const final = path === finish
        const back = offset < 0 ? 1.55 : 1.95
        const across = Math.abs(offset)
        const mirror = {
          floor,
          x,
          z,
          angle,
          solution,
          eyeX: x * cell + (final ? -3.5 : dx * back - Math.sign(nx - x) * across),
          eyeZ: z * cell + (final ? side * 1.45 : dz * back - Math.sign(nz - z) * across),
          eyeY: final ? 3.35 : 4.12,
        }
        mirrors.push(mirror)
        deck.mirrors.push(mirror)
      }
    }
    decks.push(deck)
    start = end
  }
  return { seed: Number(seed), decks, mirrors }
}

// Inner walls are also the optical boundary of the room.
export function perimeter(deck) {
  const edges = []
  for (const { x, z } of deck.tiles.values()) {
    for (const [dx, dz] of [
      [1, 0],
      [0, 1],
      [-1, 0],
      [0, -1],
    ]) {
      if (!deck.tiles.has(x + dx + ',' + (z + dz))) {
        edges.push({ x: cell * (x + dx / 2), z: cell * (z + dz / 2), dx, dz })
      }
    }
  }
  return edges
}
