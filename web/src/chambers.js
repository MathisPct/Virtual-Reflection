import layout from '../../Assets/Resources/Level4.json' with { type: 'json' }

// The same authored coordinates are read by the Unity scene. Each grid cell
// is six metres across. The middle gallery looks back towards the entrance.
export const R = 1,
  G = 2,
  B = 4,
  W = 7
export const spectrum = [
  0x303443, 0xff3527, 0x35ff66, 0xffdc27, 0x447aff, 0xff46dd, 0x23edff, 0xfffaff,
]
export const hues = ['éteint', 'rouge', 'vert', 'jaune', 'bleu', 'magenta', 'cyan', 'blanc']
export const cell = 6,
  beamHeight = 1.8,
  capacity = 2

const rad = (d) => (d * Math.PI) / 180
const deg = (r) => (r * 180) / Math.PI
export const wrap = (a) => ((((a + 180) % 360) + 360) % 360) - 180
const dir = (a) => [Math.cos(rad(a)), Math.sin(rad(a))]
// Orientation of a two-sided mirror sending a beam travelling along `from`
// towards `to`. A segment at angle a spans (cos a, sin a).
export function bounce(from, to) {
  const [ax, az] = dir(from),
    [bx, bz] = dir(to)
  return wrap(deg(Math.atan2(bz - az, bx - ax)) + 90)
}

export function levelFour() {
  const tiles = []
  const walls = []
  for (const [j, row] of layout.map.entries()) {
    for (const [i, kind] of [...row].entries()) {
      if (kind === ' ') continue
      const x = i * cell + 3,
        z = (j - 3) * cell
      const top = kind === 'H' ? 8.4 : 4.2
      const base = kind === '-' ? -3.7 : 0
      tiles.push({ x, z, top, base })
      for (const [dx, dz] of [
        [1, 0],
        [0, 1],
        [-1, 0],
        [0, -1],
      ]) {
        const neighbor = layout.map[j + dz]?.[i + dx]
        const exterior = !neighbor || neighbor === ' '
        const wx = x + dx * 3,
          wz = z + dz * 3
        if (exterior || (kind === 'H' && neighbor !== 'H'))
          walls.push({ x: wx, z: wz, dx, dz, bottom: exterior ? base : 4.2, top })
        if (kind === '-' && !exterior && neighbor !== '-')
          walls.push({ x: wx, z: wz, dx, dz, bottom: base, top: 0 })
      }
    }
  }
  const boundary = walls
    .filter((w) => w.bottom < beamHeight && w.top > beamHeight)
    .map(({ x, z, dx, dz }) => ({
      a: [x - 3 * dz, z - 3 * dx],
      b: [x + 3 * dz, z + 3 * dx],
    }))
  // Keep the white return duct separate from both coloured beams.
  const partitions = layout.partitions
  for (const { x, z, width } of partitions)
    boundary.push({ a: [x - width / 2, z], b: [x + width / 2, z] })
  // The two lanes use the same metal screens in the scene and in the ray tracer.
  for (const { x, z, width, depth } of layout.baffles) {
    const corners = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ].map(([u, v]) => [x + (u * width) / 2, z + (v * depth) / 2])
    corners.forEach((a, i) => boundary.push({ a, b: corners[(i + 1) % 4] }))
  }
  const items = [
    { id: 'red', kind: 'emitter', at: [2, -12], color: R, angle: 0 },
    { id: 'lock', kind: 'receiver', at: [15, -18.5], facing: -90, color: R, latch: 'gate' },
    { id: 'gate', kind: 'shutter', at: [24, -6], from: [24, -9], to: [24, -3], latch: 'gate' },
    {
      id: 'relay',
      kind: 'receiver',
      at: [layout.relay.x, layout.relay.z],
      facing: 180,
      color: R,
      latch: 'cyan',
    },
    { id: 'cyan', kind: 'emitter', at: [21, 4.6], color: G | B, angle: 90, requires: 'cyan' },
    ...layout.mirrors.map(({ id, x, z, angle, rail, stop }) => ({
      id,
      kind: 'mirror',
      at: [x, z],
      angle,
      rotatable: true,
      ...(rail
        ? { rail: { axis: rail === 1 ? [1, 0] : [0, 1], stops: [-1.6, 0, 1.6] }, stop: stop + 1 }
        : {}),
    })),
    { id: 'join', kind: 'fusion', at: [33, 0], out: 180, outputColor: W },
    { id: 'home', kind: 'receiver', at: [4.6, 0], facing: 180, color: W },
  ]
  return {
    tiles,
    walls,
    boundary,
    partitions,
    lintel: layout.lintel,
    baffles: layout.baffles,
    cyanHeight: layout.cyanHeight,
    items,
    cameras: layout.cameras,
    requiresMirrors: true,
  }
}

// --- Optics ----------------------------------------------------------------

const half = { mirror: 1.05, splitter: 1.05, filter: 1.1, receiver: 0.85 }
const box = { fusion: 0.62, prism: 0.62, emitter: 0.55 }

// Position and angle of each part in the given state.
export function pose(item, state) {
  const s = state?.[item.id] ?? {}
  const angle = s.angle ?? item.angle
  let [x, z] = item.at
  if (item.rail) {
    const stop = item.rail.stops[s.stop ?? item.stop]
    x += item.rail.axis[0] * stop
    z += item.rail.axis[1] * stop
  }
  return { x, z, angle }
}

function square(owner, x, z, h, angle = 0) {
  const [cx, cz] = dir(angle)
  const corners = [
    [1, 1],
    [-1, 1],
    [-1, -1],
    [1, -1],
  ].map(([u, v]) => [x + h * (u * cx - v * cz), z + h * (u * cz + v * cx)])
  return corners.map((c, i) => ({ a: c, b: corners[(i + 1) % 4], owner }))
}
function line(owner, x, z, angle, h) {
  const [cx, cz] = dir(angle)
  return { a: [x - cx * h, z - cz * h], b: [x + cx * h, z + cz * h], owner }
}

// Static and moving obstacles for one state of the room.
export function segments(plan, state, latched) {
  const L = plan.length,
    H = plan.half
  const segs = plan.boundary?.slice() ?? [
    { a: [0, -H], b: [L, -H] },
    { a: [L, -H], b: [L, H] },
    { a: [L, H], b: [0, H] },
    { a: [0, H], b: [0, -H] },
  ]
  for (const item of plan.items) {
    const { x, z, angle } = pose(item, state)
    const k = item.kind
    if (k === 'mirror' || k === 'splitter') segs.push(line(item, x, z, angle, half[k]))
    else if (k === 'filter') segs.push(line(item, x, z, angle, half.filter))
    else if (k === 'rack') {
      const stop = state?.[item.id]?.stop ?? item.stop
      item.panes.forEach((color, i) => {
        const offset = (i - stop) * 2.4
        const [ax, az] = item.axis
        segs.push({
          ...line(item, x + ax * offset, z + az * offset, item.angle, 1.18),
          filter: color,
        })
      })
    } else if (k === 'emitter') segs.push(...square(item, x, z, box.emitter, angle))
    else if (k === 'fusion' || k === 'prism')
      segs.push(...square(item, x, z, box[k], item.out ?? 0))
    else if (k === 'receiver') {
      segs.push(line(item, x, z, item.facing + 90, half.receiver))
      const [fx, fz] = dir(item.facing)
      segs.push(...square(null, x + fx * 1.05, z + fz * 1.05, 0.62, item.facing))
    } else if (k === 'wall' || (k === 'shutter' && !latched?.has(item.latch)))
      segs.push({ a: item.from, b: item.to, owner: k === 'shutter' ? item : null })
  }
  return segs
}

function cast(o, d, segs, skip) {
  let nearest = 60,
    hit = null
  for (const s of segs) {
    if (s === skip) continue
    const ex = s.b[0] - s.a[0],
      ez = s.b[1] - s.a[1]
    const cross = d[0] * ez - d[1] * ex
    if (Math.abs(cross) < 1e-9) continue
    const ax = s.a[0] - o[0],
      az = s.a[1] - o[1]
    const t = (ax * ez - az * ex) / cross
    if (t <= 1e-6 || t >= nearest) continue
    const u = (ax * d[1] - az * d[0]) / cross
    if (u < -1e-6 || u > 1 + 1e-6) continue
    nearest = t
    hit = s
  }
  return { seg: hit, point: [o[0] + d[0] * nearest, o[1] + d[1] * nearest] }
}

function sources(plan, state, outputs, latched) {
  const list = []
  for (const item of plan.items) {
    const { x, z, angle } = pose(item, state)
    const from = (a, offset, color) => {
      const [dx, dz] = dir(a)
      list.push({ origin: [x + dx * offset, z + dz * offset], d: [dx, dz], color, from: item })
    }
    if (item.kind === 'emitter' && (!item.requires || latched.has(item.requires)))
      from(angle, 1, item.color)
    const out = outputs.get(item)
    if (!out) continue
    if (item.kind === 'fusion') from(item.out, 0.8, out)
    if (item.kind === 'prism')
      for (const bit of [R, G, B]) if (out & bit) from(item.faces[bit], 0.8, bit)
  }
  return list
}

export function trace(plan, state, latched, outputs) {
  const segs = segments(plan, state, latched)
  const paths = [],
    hits = new Map(),
    touched = new Set()
  const queue = sources(plan, state, outputs, latched).map((s) => ({ ...s, skip: null }))
  let budget = 64
  while (queue.length && budget-- > 0) {
    let { origin, d, color, skip } = queue.shift()
    let points = [origin]
    for (let bounce = 0; bounce < 30; bounce++) {
      const { seg, point } = cast(points.at(-1), d, segs, skip)
      points.push(point)
      const owner = seg?.owner
      if (!seg) break
      if (owner) touched.add(owner)
      if (seg.filter !== undefined || owner?.kind === 'filter') {
        const next = color & (seg.filter ?? owner.color)
        paths.push({ points, color })
        if (!next) {
          points = null
          break
        }
        color = next
        points = [point]
        skip = seg
        continue
      }
      if (owner?.kind === 'mirror' || owner?.kind === 'splitter') {
        const [ex, ez] = [seg.b[0] - seg.a[0], seg.b[1] - seg.a[1]]
        const n = Math.hypot(ex, ez)
        const nx = -ez / n,
          nz = ex / n
        const dot = d[0] * nx + d[1] * nz
        // A ray normal to a mirror returns into its source. Stop drawing
        // there instead of doubling its brightness along the whole path.
        if (plan.requiresMirrors && Math.abs(dot) > 0.99985) break
        if (owner.kind === 'splitter') queue.push({ origin: point, d: [...d], color, skip: seg })
        d = [d[0] - 2 * dot * nx, d[1] - 2 * dot * nz]
        skip = seg
        continue
      }
      if (owner && ['fusion', 'prism', 'receiver'].includes(owner.kind)) {
        const entry = hits.get(owner) ?? { color: 0, count: 0 }
        entry.color |= color
        entry.count++
        hits.set(owner, entry)
      }
      break
    }
    if (points) paths.push({ points, color })
  }
  return { paths, hits, touched }
}

// Resolve transformer and prism outputs until they are stable. A transformer
// with more than two beams saturates and turns off.
export function simulate(plan, state = {}, latched = new Set()) {
  latched = new Set(latched)
  let result
  for (let pass = 0; pass < 4; pass++) {
    const outputs = new Map()
    for (let i = 0; i < 12; i++) {
      result = trace(plan, state, latched, outputs)
      let changed = false
      for (const item of plan.items) {
        if (item.kind !== 'fusion' && item.kind !== 'prism') continue
        const h = result.hits.get(item)
        let out = h?.color ?? 0
        if (item.kind === 'fusion' && h?.count > capacity) out = 0
        if (item.outputColor && out !== item.outputColor) out = 0
        if ((outputs.get(item) ?? 0) !== out) changed = true
        outputs.set(item, out)
      }
      if (!changed) break
    }
    result.outputs = outputs
    let latchedNow = false
    for (const item of plan.items) {
      if (item.kind !== 'receiver' || !item.latch || latched.has(item.latch)) continue
      if (result.hits.get(item)?.color === item.color) {
        latched.add(item.latch)
        latchedNow = true
      }
    }
    if (!latchedNow) break
  }
  const receivers = plan.items.filter((i) => i.kind === 'receiver')
  const satisfied = new Set(
    receivers.filter(
      (r) => (r.latch && latched.has(r.latch)) || result.hits.get(r)?.color === r.color,
    ),
  )
  return {
    ...result,
    latched,
    satisfied,
    solved:
      receivers.every((r) => satisfied.has(r)) &&
      (!plan.requiresMirrors ||
        (plan.items.every((i) => i.kind !== 'mirror' || result.touched.has(i)) &&
          result.outputs.get(plan.items.find((i) => i.kind === 'fusion')) === W)),
  }
}
