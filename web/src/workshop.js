// RGB masks. A beam carries one primary, the optical combiner adds two.
export const spectrum = [
  0x303443, 0xff3527, 0x35ff66, 0xffdc27, 0x447aff, 0xff46dd, 0x23edff, 0xfffaff,
]
export const hues = ['éteint', 'rouge', 'vert', 'jaune', 'bleu', 'magenta', 'cyan', 'blanc']
export const modes = ['Libre', 'Défi', 'Expert']
export const seconds = [0, 30, 15]
export const nextSeed = (seed) => ((Number(seed) - 1 + 7919) % 999999) + 1
export const railDistance = (slot) => (slot + 1) * 6
export const primary = (phase) => 1 << (phase % 3)
export const mix = (phase) => primary(phase) | primary(phase + 2)

// Draw after both floor plans so old seeds keep their routes and angles.
// Each contact has its own rail stop. Opposite banks force a change of yaw.
export function designWorkshop(draw, floor, difficulty) {
  const phase = draw(3)
  const bank = draw(2) ? 1 : -1
  const swap = draw(2) ? 1 : 2
  const slots = [0, 1, 2]
  const take = () => slots.splice(draw(slots.length), 1)[0]
  const motor = { kind: 'Levage', slot: take(), bank, color: primary(phase + swap) }
  const relay = { kind: 'Relais', slot: take(), bank: -bank, color: primary(phase + 3 - swap) }
  const combiner = { kind: 'Fusion', slot: take(), bank: draw(2) ? 1 : -1, color: mix(phase) }
  const contacts = difficulty + floor >= 2 ? [motor, relay, combiner] : [motor, combiner]
  return {
    contacts,
    exposure: contacts.length === 3 ? primary(phase + swap + 1) : 0,
    target: primary(phase + 1),
    phase: (phase + 3 - swap) % 3,
    bank: -bank,
    slot: relay.slot,
    duration: seconds[difficulty],
  }
}

export function workshop(spec) {
  const { contacts, duration } = spec
  const state = {
    phase: spec.phase,
    bank: spec.bank,
    slot: spec.slot,
    stage: 0,
    remaining: 0,
    height: 0,
    calibrated: !spec.exposure,
  }
  const locked = () => state.stage === contacts.length
  function resolve(power) {
    const { phase, bank, slot } = state
    const index = contacts.findIndex((c) => c.bank === bank && c.slot === slot)
    const channel = primary(phase)
    const bypass = primary(phase + 2)
    const output = power ? bypass | (index === contacts.length - 1 ? channel : 0) : 0
    const active =
      power &&
      index >= 0 &&
      contacts[index].color === (index === contacts.length - 1 ? output : channel)
    if (!power && !locked()) state.stage = 0
    if (active && index === state.stage && (index === 0 || state.calibrated)) state.stage++
    state.holding = active && index === state.stage - 1
    if (!state.stage || locked()) state.remaining = 0
    else if (state.holding) state.remaining = duration
    return {
      channel,
      bypass,
      output,
      index,
      active,
      powered: locked() && active && index === contacts.length - 1,
    }
  }
  // The upper receiver remembers its first exposure even if the lift times out.
  // Leave the motor fed while aligning the opposite wing, then return to the prism.
  function expose(complete, color) {
    if (complete && state.stage === 1 && state.holding && color === spec.exposure)
      state.calibrated = true
    return state.calibrated ? spec.target : spec.exposure
  }
  // No global clock. While the last contact is fed the lift waits indefinitely.
  function tick(dt) {
    const before = state.height
    const second = Math.ceil(state.remaining)
    if (!state.holding && state.remaining > 0) {
      state.remaining = Math.max(0, state.remaining - dt)
      if (!state.remaining) state.stage = 0
    }
    state.height = state.stage ? Math.min(1, before + dt * 0.8) : Math.max(0, before - dt * 0.8)
    return state.height !== before || second !== Math.ceil(state.remaining)
  }
  return { state, resolve, tick, locked, expose }
}
