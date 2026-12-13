// Level 4 is a sequence of authored test chambers. Each chamber explores one
// idea with the same rules everywhere:
// - light is a 3-bit RGB mask, beams never interact with each other,
// - a transformer adds its inputs (bitwise OR) and accepts two beams at most,
// - a filter keeps what the beam shares with its colour (bitwise AND),
// - a prism sends each primary through the face of that colour,
// - a splitter reflects and transmits the whole beam,
// - a receiver needs exactly its colour, a latch remembers it and opens a shutter.
// Seeds only permute the primaries, mirror the room and change starting
// angles, so every variant keeps the authored solution and readability.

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
export const validSeed = (s) => /^[1-9]\d{0,5}$/.test(String(s))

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
const fold = (a) => wrap(a + 90) - 90 // A segment looks the same after half a turn.

// Rooms are measured in metres. The entry wall is x = 0, the exit wall
// x = 6 * cols, and z spans ±3 * rows. Angles: 0 is +x, 90 is +z.
// `turn` marks an orientable part. `solve` holds the angle of the final state.
export const designs = [
  {
    key: 'fusion',
    title: 'Fusion',
    idea: 'Deux faisceaux qui entrent dans un transformateur en ressortent additionnés.',
    goal: 'Envoie du {x1} au récepteur.',
    cols: 4,
    rows: 3,
    entry: 0,
    exit: -6,
    items: [
      { id: 'e1', kind: 'emitter', at: [2.2, -6], color: R, angle: 0 },
      { id: 'm1', kind: 'mirror', at: [12, -6], solve: bounce(0, 90) },
      { id: 'e2', kind: 'emitter', at: [21.6, 0], color: G, angle: 180, turn: true, solve: 180 },
      { id: 'f1', kind: 'fusion', at: [12, 0], out: 90 },
      { id: 'x1', kind: 'receiver', at: [12, 6.9], facing: 90, color: R | G },
    ],
    solution: [['m1'], ['e2']],
    cameras: [
      [1.6, 5.1, 2.8, 12, 1.2, -1],
      [22.3, 5.1, 7.4, 10, 1.2, -2],
      [22.3, 5.1, -7.4, 11, 1.2, 2],
    ],
  },
  {
    key: 'complement',
    title: 'Complémentaires',
    idea: 'Un transformateur n’accepte que deux faisceaux. Au-delà, il sature et s’éteint.',
    goal: 'Envoie du {x1} au récepteur avec seulement deux faisceaux.',
    cols: 4,
    rows: 3,
    entry: 0,
    exit: -6,
    items: [
      // A secondary colour is already assembled in the corner.
      { id: 'e1', kind: 'emitter', at: [2.2, -5.5], color: R, angle: 0 },
      { id: 'e2', kind: 'emitter', at: [7, -8], color: G, angle: 90 },
      { id: 'f1', kind: 'fusion', at: [7, -5.5], out: 0 },
      { id: 'm1', kind: 'mirror', at: [14, -5.5], solve: bounce(0, 90) },
      // The red decoy starts inside the transformer.
      {
        id: 'e3',
        kind: 'emitter',
        at: [5, 0],
        color: R,
        angle: 0,
        turn: true,
        start: 0,
        solve: 180,
      },
      { id: 'e4', kind: 'emitter', at: [2.2, 5.5], color: B, angle: 0 },
      { id: 'm2', kind: 'mirror', at: [14, 5.5], solve: bounce(0, -90) },
      { id: 'f2', kind: 'fusion', at: [14, 0], out: 0 },
      { id: 'x1', kind: 'receiver', at: [21.8, 0], facing: 0, color: W },
    ],
    solution: [['m1'], ['m2'], ['e3']],
    cameras: [
      [1.5, 5.1, 2.4, 13, 1.2, -0.6],
      [22.3, 5.1, -7.4, 10, 1.2, 1.5],
      [22.3, 5.1, 7.4, 10, 1.2, -1.5],
    ],
  },
  {
    key: 'prism',
    title: 'Décomposition',
    idea: 'Le prisme sépare la lumière. Chaque couleur sort par la face de sa couleur.',
    goal: 'Envoie du {x1} et du {x2} avec une seule source blanche.',
    cols: 4,
    rows: 3,
    entry: -6,
    exit: 0,
    items: [
      { id: 'e1', kind: 'emitter', at: [2.2, 0], color: W, angle: 0 },
      { id: 'p1', kind: 'prism', at: [8, 0], faces: { [R]: -90, [G]: 0, [B]: 90 } },
      { id: 'm1', kind: 'mirror', at: [8, -6], solve: bounce(-90, 0) },
      { id: 'x1', kind: 'receiver', at: [21.8, -6], facing: 0, color: R },
      { id: 'm2', kind: 'mirror', at: [15, 0], solve: bounce(0, 90) },
      { id: 'm3', kind: 'mirror', at: [8, 6], solve: bounce(90, 0) },
      { id: 'f1', kind: 'fusion', at: [15, 6], out: 0 },
      { id: 'x2', kind: 'receiver', at: [21.8, 6], facing: 0, color: G | B },
    ],
    solution: [['m1'], ['m2'], ['m3']],
    cameras: [
      [1.6, 5.1, -3, 12, 1.2, 1.5],
      [12, 5.1, -7.8, 12, 1.2, 3],
      [12, 5.1, 7.8, 12, 1.2, -3],
      [22.4, 5.1, 2.8, 9, 1.2, -1],
    ],
  },
  {
    key: 'split',
    title: 'Partage',
    idea: 'La lame semi-réfléchissante renvoie une moitié du faisceau et laisse passer l’autre.',
    goal: 'Allume les récepteurs {x1} et {x2} en même temps.',
    cols: 4,
    rows: 3,
    entry: -6,
    exit: -6,
    items: [
      { id: 'e1', kind: 'emitter', at: [2.2, 0], color: B, angle: 0 },
      {
        id: 's1',
        kind: 'splitter',
        at: [6, 0],
        rail: { axis: [1, 0], stops: [0, 4, 8], start: 0 },
        solve: bounce(0, 90),
      },
      { id: 'e2', kind: 'emitter', at: [16, -7.8], color: R, angle: 90 },
      { id: 'f1', kind: 'fusion', at: [16, 0], out: 0 },
      { id: 'x1', kind: 'receiver', at: [21.8, 0], facing: 0, color: R | B },
      { id: 'e3', kind: 'emitter', at: [2.2, 5.5], color: G, angle: 0 },
      { id: 'f2', kind: 'fusion', at: [10, 5.5], out: 0 },
      { id: 'x2', kind: 'receiver', at: [21.8, 5.5], facing: 0, color: G | B },
    ],
    solution: [['s1', { stop: 1 }], ['s1']],
    cameras: [
      [1.6, 5.1, -3, 12, 1.2, 2],
      [22.3, 5.1, -7.4, 10, 1.2, 2],
      [15.8, 5.1, 7.9, 10, 1.2, -1],
    ],
  },
  {
    key: 'filters',
    title: 'Filtres',
    idea: 'Un filtre ne laisse passer que les couleurs qu’il contient. Jaune et magenta ne partagent que le rouge.',
    goal: 'Envoie du {x1} et du {x2}. Le filtre central sert aux deux faisceaux.',
    cols: 4,
    rows: 3,
    entry: 6,
    exit: 6,
    items: [
      { id: 'e1', kind: 'emitter', at: [2.2, -3], color: W, angle: 0 },
      {
        id: 'k1',
        kind: 'rack',
        at: [6.5, -3],
        axis: [0, 1],
        angle: 90,
        panes: [G | B, R | B, R | G],
        start: 0,
        solve: 1,
      },
      {
        id: 'k2',
        kind: 'rack',
        at: [12, -3],
        axis: [Math.SQRT1_2, Math.SQRT1_2],
        angle: -45,
        panes: [G | B, R | B, R | G],
        start: 1,
        solve: 2,
      },
      { id: 'x1', kind: 'receiver', at: [21.8, -3], facing: 0, color: R },
      { id: 'e2', kind: 'emitter', at: [12, 7.8], color: W, angle: -90 },
      {
        id: 'k3',
        kind: 'rack',
        at: [12, 3],
        axis: [1, 0],
        angle: 0,
        panes: [G | B, R | B, R | G],
        start: 2,
        solve: 0,
      },
      { id: 'x2', kind: 'receiver', at: [12, -6.9], facing: -90, color: G },
    ],
    solution: [['k1'], ['k2'], ['k3']],
    cameras: [
      [1.6, 5.1, 3.4, 11, 1.2, -1.5],
      [22.3, 5.1, 7.4, 10, 1.2, -2.5],
      [20.6, 5.1, -7.6, 10, 1.2, 1],
      [2, 5.1, -7.6, 10, 1.2, 0],
    ],
  },
  {
    key: 'memory',
    title: 'Mémoire',
    idea: 'Un verrou garde la lumière en mémoire et ouvre la vanne qui lui est reliée.',
    goal: 'Allume le verrou en {l1}, puis le récepteur en {x1}.',
    cols: 4,
    rows: 3,
    entry: -6,
    exit: 0,
    items: [
      { id: 'e1', kind: 'emitter', at: [10, -7.8], color: R, angle: 90 },
      { id: 'e2', kind: 'emitter', at: [2.2, 0], color: B, angle: 0, turn: true, solve: 180 },
      { id: 'e3', kind: 'emitter', at: [10, 7.8], color: G, angle: -90 },
      { id: 'v1', kind: 'shutter', from: [8.5, 4.3], to: [11.5, 4.3], latch: 'l1' },
      { id: 'f1', kind: 'fusion', at: [10, 0], out: 0 },
      { id: 'm1', kind: 'mirror', at: [17, 0], solve: bounce(0, 90) },
      { id: 'l1', kind: 'receiver', at: [17, -6.9], facing: -90, color: R | B, latch: 'l1' },
      { id: 'x1', kind: 'receiver', at: [17, 6.9], facing: 90, color: R | G },
    ],
    solution: [['e2', 0], ['m1', bounce(0, -90)], ['e2'], ['m1']],
    cameras: [
      [1.6, 5.1, -3, 12, 1.2, 1.5],
      [22.3, 5.1, -3.2, 12, 1.2, 1],
      [22.3, 5.1, 7.4, 12, 1.2, -1],
      [2, 5.1, 7.4, 13, 1.2, -1],
    ],
  },
  {
    key: 'spectrum',
    title: 'Spectre',
    idea: 'Une seule source blanche. Trois récepteurs. Tout ce que tu as appris.',
    goal: 'Allume {x1}, {x2} et {x3} avec la même source.',
    cols: 5,
    rows: 4,
    entry: 9,
    exit: -3,
    items: [
      { id: 'e1', kind: 'emitter', at: [2.2, 0], color: W, angle: 0 },
      { id: 's1', kind: 'splitter', at: [7, 0], solve: bounce(0, -90) },
      {
        id: 'k1',
        kind: 'rack',
        at: [7, -5],
        axis: [1, 0],
        angle: 0,
        panes: [G | B, R | B, R | G],
        start: 0,
        solve: 2,
      },
      { id: 'x1', kind: 'receiver', at: [7, -10.9], facing: -90, color: R | G },
      { id: 'p1', kind: 'prism', at: [13, 0], faces: { [R]: -90, [G]: 90, [B]: 0 } },
      { id: 'm1', kind: 'mirror', at: [13, -6], solve: bounce(-90, 0) },
      { id: 'm2', kind: 'mirror', at: [13, 6], solve: bounce(90, 0) },
      {
        id: 's2',
        kind: 'splitter',
        at: [19, 3.5],
        rail: { axis: [0, -1], stops: [0, 3.5], start: 0 },
        solve: bounce(0, -90),
      },
      { id: 'f1', kind: 'fusion', at: [19, -6], out: -90 },
      { id: 'x2', kind: 'receiver', at: [19, -10.9], facing: -90, color: R | B },
      { id: 'm3', kind: 'mirror', at: [25, 0], solve: bounce(0, 90) },
      { id: 'f2', kind: 'fusion', at: [25, 6], out: 90 },
      { id: 'x3', kind: 'receiver', at: [25, 10.9], facing: 90, color: G | B },
    ],
    solution: [['s1'], ['k1'], ['m1'], ['m2'], ['s2', { stop: 1 }], ['s2'], ['m3']],
    cameras: [
      [1.6, 5.2, 6.6, 14, 1.2, -1],
      [28.4, 5.2, -10.4, 14, 1.2, 2],
      [28.4, 5.2, 3.2, 15, 1.2, -2],
      [1.8, 5.2, -10.4, 13, 1.2, 2],
      [13, 5.2, 10.6, 15, 1.2, -2],
    ],
  },
]

// --- Seeded variants -------------------------------------------------------

function random(seed) {
  let state = Number(seed) >>> 0 || 1
  return (n) => {
    state ^= state << 13
    state ^= state >>> 17
    state ^= state << 5
    return (state >>> 0) % n
  }
}
const orders = [
  [R, G, B],
  [R, B, G],
  [G, R, B],
  [G, B, R],
  [B, R, G],
  [B, G, R],
]
export const permute = (color, order) =>
  [R, G, B].reduce((sum, bit, i) => (color & bit ? sum | order[i] : sum), 0)

function crossings(paths) {
  const lines = []
  for (const { points } of paths)
    for (let i = 1; i < points.length; i++) lines.push([points[i - 1], points[i]])
  let count = 0,
    length = 0
  for (let i = 0; i < lines.length; i++) {
    const [p, q] = lines[i]
    length += Math.hypot(q[0] - p[0], q[1] - p[1])
    for (let j = i + 1; j < lines.length; j++) {
      const [r, s] = lines[j]
      const d = (q[0] - p[0]) * (s[1] - r[1]) - (q[1] - p[1]) * (s[0] - r[0])
      if (Math.abs(d) < 1e-9) continue
      const t = ((r[0] - p[0]) * (s[1] - r[1]) - (r[1] - p[1]) * (s[0] - r[0])) / d
      const u = ((r[0] - p[0]) * (q[1] - p[1]) - (r[1] - p[1]) * (q[0] - p[0])) / d
      if (t > 0.02 && t < 0.98 && u > 0.02 && u < 0.98) count++
    }
  }
  return { count, length }
}

export function chamberPlan(seed, index) {
  if (!validSeed(seed)) throw new RangeError('Graine attendue entre 1 et 999999')
  if (!Number.isInteger(index) || !designs[index]) throw new RangeError('Salle inconnue')
  const draw = random(Number(seed) * 31 + index * 977 + 7)
  for (let i = 0; i < 3; i++) draw(2) // Mix nearby seeds before the first choice.
  const order = orders[draw(6)]
  const flip = draw(2) ? -1 : 1
  const design = designs[index]
  const color = (c) => permute(c, order)
  const z = (v) => v * flip
  const a = (v) => (v === undefined ? v : wrap(v * flip))
  const point = ([x, y]) => [x, z(y)]
  const items = design.items.map((item) => {
    const at = item.at ?? item.from.map((v, k) => (v + item.to[k]) / 2)
    const out = { ...item, at: point(at) }
    for (const key of ['angle', 'out', 'facing']) out[key] = a(item[key])
    if (item.kind !== 'rack') for (const key of ['solve', 'start']) out[key] = a(item[key])
    if (item.color !== undefined) out.color = color(item.color)
    if (item.panes) out.panes = item.panes.map(color)
    if (item.faces)
      out.faces = Object.fromEntries(
        Object.entries(item.faces).map(([c, v]) => [color(Number(c)), a(v)]),
      )
    if (item.from) out.from = point(item.from)
    if (item.to) out.to = point(item.to)
    if (item.axis) out.axis = point(item.axis)
    if (item.rail) out.rail = { ...item.rail, axis: point(item.rail.axis) }
    if (item.rail) out.stop = item.rail.start
    if (item.kind === 'rack') out.stop = item.start
    out.rotatable = ['mirror', 'splitter'].includes(item.kind) || !!item.turn
    out.solve ??= out.angle
    return out
  })
  const plan = {
    seed: Number(seed),
    index,
    count: designs.length,
    key: design.key,
    title: design.title,
    idea: design.idea,
    cols: design.cols,
    rows: design.rows,
    length: design.cols * cell,
    half: design.rows * 3,
    entry: z(design.entry),
    exit: z(design.exit),
    order,
    flip,
    items,
    cameras: design.cameras.map(([x, y, zz, tx, ty, tz]) => [x, y, z(zz), tx, ty, z(tz)]),
  }
  plan.goal = design.goal.replace(
    /\{(\w+)\}/g,
    (_, id) => hues[items.find((i) => i.id === id).color],
  )
  plan.solution = design.solution.map(([id, value]) => {
    const item = items.find((i) => i.id === id)
    if (value === undefined) return [id, item.kind === 'rack' ? { stop: item.solve } : item.solve]
    if (typeof value === 'number') return [id, a(value)]
    return [id, value]
  })
  // Rotatable parts start away from their solution. Among a few draws keep
  // the tidiest opening: fewer crossing beams, shorter stray rays.
  const free = items.filter((i) => i.rotatable && i.start === undefined)
  let best = null
  for (let attempt = 0; attempt < 10; attempt++) {
    const angles = free.map((i) => {
      const roll = 25 + draw(46)
      return wrap(i.solve + (draw(2) ? roll : -roll))
    })
    free.forEach((i, k) => (i.angle = angles[k]))
    for (const i of items) if (i.rotatable && i.start !== undefined) i.angle = i.start
    const result = simulate(plan)
    if (result.solved) continue
    const { count, length } = crossings(result.paths)
    const score = count + length / 40
    if (!best || score < best.score) best = { score, angles }
  }
  free.forEach((i, k) => (i.angle = best.angles[k]))
  return plan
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
  const segs = [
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

function sources(plan, state, outputs) {
  const list = []
  for (const item of plan.items) {
    const { x, z, angle } = pose(item, state)
    const from = (a, offset, color) => {
      const [dx, dz] = dir(a)
      list.push({ origin: [x + dx * offset, z + dz * offset], d: [dx, dz], color, from: item })
    }
    if (item.kind === 'emitter') from(angle, 0.75, item.color)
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
  const queue = sources(plan, state, outputs).map((s) => ({ ...s, skip: null }))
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
    solved: receivers.every((r) => satisfied.has(r)),
  }
}

// Apply the authored solution one move at a time.
export function solve(plan, onStep) {
  const state = {}
  let latched = new Set()
  for (const [id, value] of plan.solution) {
    const entry = (state[id] ??= {})
    if (typeof value === 'number') entry.angle = value
    else Object.assign(entry, value)
    const result = simulate(plan, state, latched)
    latched = result.latched
    onStep?.(id, result, state)
  }
  return { state, latched, result: simulate(plan, state, latched) }
}
