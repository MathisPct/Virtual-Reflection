import * as T from 'three'
import { makeMaterials } from './materials.js'
import { loadModels } from './space.js'
import { attachRoom } from './game.js'
import { screen } from './post.js'
import { loadMenu, makeMenu } from './menu.js'
import { makeEnding } from './ending.js'
import { generateChamber } from './chamber-room.js'
import { hues, spectrum, validSeed, designs } from './chambers.js'
import { Sound } from './audio.js'

const $ = (id) => document.getElementById(id)
const canvas = $('view'),
  sound = new Sound()
const icon = (id) => '<svg aria-hidden="true"><use href="#' + id + '"/></svg>'
const pad = (n) => String(n).padStart(2, '0')
const complexNumber = 4
const randomSeed = () => 1 + Math.floor(Math.random() * 999999)
const names = {
  receiver: 'Récepteur',
  prism: 'Prisme',
  emitter: 'Émetteur',
  splitter: 'Lame',
  rack: 'Filtres',
  camera: 'Caméra',
  spawn: 'Départ',
  cabin: 'Cabine',
  tower: 'Émetteur',
  mirror: 'Miroir',
  exit: 'Sortie',
}
const label = (a) => names[a.type] + (a.id ? ' ' + pad(a.id) : '')
const keys = new Set()
const touch = matchMedia('(pointer:coarse)').matches
let renderer,
  palette,
  models,
  levels,
  menuAssets,
  fx,
  room,
  mode,
  level = 1,
  calm = matchMedia('(prefers-reduced-motion: reduce)').matches
// Level 4 progress: the seed, the current chamber and the furthest reached.
let seed = 0,
  chamber = 0,
  reached = 0
let previousMode,
  previousMenu,
  hintEnd = 0,
  lastTime = 0,
  time = 0,
  solved = 0
let pointer = null,
  hover = null,
  markers = [],
  lights = [],
  dirty = true,
  elapsedKey = 0
const save = (key, v) => {
  try {
    localStorage.setItem('vr.' + key, String(v))
  } catch {}
}
try {
  solved = Number(localStorage.getItem('vr.solved')) || 0
  sound.enabled = localStorage.getItem('vr.sound') !== 'false'
  if (localStorage.getItem('vr.calm') !== null) calm = localStorage.getItem('vr.calm') === 'true'
  const [s, c, r] = (localStorage.getItem('vr.chamber') || '').split(':').map(Number)
  if (validSeed(s) && designs[c] && designs[r]) [seed, chamber, reached] = [s, c, Math.max(c, r)]
} catch {}
const remember = () => save('chamber', seed + ':' + chamber + ':' + reached)

function setMode(m) {
  keys.clear()
  pointer = null
  mode = m
  document.body.dataset.mode = m
  $('menu').replaceChildren()
  $('menu').scrollTop = 0
  $('ending').hidden = true
  canvas.style.cursor = ''
  $('hint').classList.remove('show')
  document.querySelectorAll('.down').forEach((b) => b.classList.remove('down'))
  if (m === 'game' || m === 'end') sound.start()
  dirty = true
}
function action(text, fn, cls = 'action') {
  const b = document.createElement('button')
  b.className = cls
  b.textContent = text
  b.onclick = fn
  $('menu').append(b)
  return b
}
function hint(text, seconds = 4) {
  $('hint').textContent = text
  $('hint').classList.add('show')
  hintEnd = time + seconds
}
function closeRoom() {
  if (!room) return
  const keep = new Set(Object.values(palette.mats))
  const meshes = new Set(
    Object.values(models)
      .flat()
      .map((x) => x.geo),
  )
  const geo = new Set(),
    mats = new Set()
  room.scene.traverse((o) => {
    if (o.isInstancedMesh) o.dispose()
    if (o.geometry && !meshes.has(o.geometry)) geo.add(o.geometry)
    if (o.material && !keep.has(o.material)) mats.add(o.material)
  })
  for (const g of geo) g.dispose()
  for (const m of mats) {
    if (m.map !== menuAssets.wide && m.map !== menuAssets.compact) m.map?.dispose()
    m.dispose()
  }
  palette.shared.power.value = 1
  palette.shared.pulse.value = 0
  palette.shared.transit.value = 0
  $('markers').replaceChildren()
  hover = null
}
function home() {
  setMode('home')
  if (!room?.fitMenu) {
    sound.enter('home')
    closeRoom()
    room = makeMenu(menuAssets, models, palette, $('menu'))
  }
  $('menu').innerHTML = '<h1>Virtual Reflection</h1>'
  action('Jouer', () => play(1), 'action primary')
  action('Niveaux', choose)
  resize()
}
function choose() {
  setMode('levels')
  $('menu').innerHTML = '<h2>Choix du niveau</h2><div class="levels"></div>'
  for (let i = 0; i < complexNumber; i++) {
    const b = document.createElement('button')
    const done = solved & (1 << i)
    b.textContent = i + 1
    b.setAttribute('aria-label', 'Salle ' + (i + 1) + (done ? ' terminée' : ''))
    b.classList.toggle('solved', !!done)
    b.onclick = () => play(i + 1)
    document.querySelector('.levels').append(b)
  }
  const back = action('‹', home, 'back')
  back.setAttribute('aria-label', 'Retour')
  resize()
}
function help() {
  const back = mode === 'pause' ? pause : home
  setMode('help')
  $('menu').innerHTML =
    '<h2>Comment jouer</h2>' +
    '<p>Guide le laser jusqu’au <b>récepteur</b> en traversant tous les miroirs reliés à la porte. Chaque témoin passe au cyan quand il reçoit le faisceau.</p>' +
    '<p><b>Explorer</b> — Fais glisser la vue. Repère une caméra dans le décor et sélectionne-la pour t’y téléporter. Regarde aussi au-dessus de toi.</p>' +
    '<p><b>Piloter</b> — Sélectionne un miroir ou l’émetteur. Utilise les flèches pour le déplacer et les boutons de rotation pour le faire pivoter. Un appui bref affine l’angle. Touche le décor pour relâcher.</p>' +
    (touch
      ? ''
      : '<p><b>Clavier</b> — ZQSD / WASD ou flèches pour déplacer, A / Q et E ou glisser avec le clic droit pour tourner. Maj ralentit. Échap ou L ouvre la pause.</p>') +
    '<p><b>Salle 4</b> — Sept chambres, une idée par chambre. Le bandeau de couleur au-dessus d’un récepteur indique la couleur attendue. Sa sphère montre ce qu’il reçoit.</p>' +
    '<p><b>Couleurs</b> — La lumière s’additionne : rouge + vert = jaune, vert + bleu = cyan, rouge + bleu = magenta, et deux couleurs complémentaires donnent du blanc. Un filtre ne garde que les couleurs qu’il contient.</p>' +
    '<p><b>Transformateur</b> — Il additionne au plus deux faisceaux et les renvoie par sa buse. Ses deux voyants comptent les entrées. Au troisième faisceau, il sature et s’éteint.</p>' +
    '<p><b>Rails et filtres</b> — Les flèches déplacent les miroirs sur rail et les chariots de filtres d’un cran. Un verrou garde la lumière en mémoire et ouvre la vanne reliée par son câble.</p>' +
    '<p>Quand tous les témoins brillent, rejoins la <b>sortie</b>.</p>'
  previousMenu = back
  action('Retour', back)
}
function seedControls() {
  setMode('help')
  previousMenu = pause
  $('menu').innerHTML =
    '<h2>Salle 04</h2><p>La graine change les couleurs, l’orientation des chambres et les angles de départ. Saisis un nombre de 1 à 999999.</p>'
  const box = document.createElement('form')
  box.id = 'seedForm'
  box.innerHTML =
    '<label for="seed">Graine</label><input id="seed" inputmode="numeric" required pattern="[1-9][0-9]{0,5}" maxlength="6" title="Nombre de 1 à 999999"><button>Lancer</button>'
  $('menu').append(box)
  const field = $('seed')
  field.value = seed
  box.onsubmit = (e) => {
    e.preventDefault()
    if (validSeed(field.value)) play(complexNumber, Number(field.value), 0)
  }
  const rooms = document.createElement('div')
  rooms.className = 'levels chambers'
  designs.forEach((d, i) => {
    const b = document.createElement('button')
    b.textContent = i + 1
    b.title = d.title
    b.setAttribute('aria-label', 'Chambre ' + (i + 1) + ' · ' + d.title)
    b.disabled = i > reached
    b.classList.toggle('solved', i < reached)
    b.classList.toggle('current', i === chamber)
    b.onclick = () => play(complexNumber, seed, i)
    rooms.append(b)
  })
  $('menu').append(rooms)
  action('Nouvelle graine', () => play(complexNumber, randomSeed(), 0))
  const copy = action('Copier le lien', async () => {
    const link = new URL(location.href)
    link.search = ''
    link.searchParams.set('seed', seed)
    link.searchParams.set('salle', chamber + 1)
    try {
      await navigator.clipboard.writeText(link.href)
      copy.textContent = 'Lien copié'
    } catch {
      copy.textContent = 'Graine ' + seed + ' · chambre ' + (chamber + 1)
    }
  })
  action('Retour', pause)
}
function pause() {
  if (mode === 'game' || mode === 'end') previousMode = mode
  setMode('pause')
  $('menu').innerHTML = '<h2>Pause</h2>'
  action('Reprendre', resume, 'action primary')
  if (previousMode === 'game') {
    if (!room.travelling && room.hasPrevious)
      action('Caméra précédente', () => {
        resume()
        room.previous()
      })
    if (!room.travelling && room.active !== room.spawn)
      action('Retour au départ', () => {
        resume()
        room.teleport(room.spawn)
      })
    if (room.level.plan)
      action('Graine ' + seed + ' · chambre ' + (chamber + 1) + '/' + designs.length, seedControls)
    action('Recommencer', () => play(level, seed, chamber))
    action('Comment jouer', help)
  }
  const option = action('Effets réduits · ' + (calm ? 'oui' : 'non'), () => {
    calm = !calm
    save('calm', calm)
    option.textContent = 'Effets réduits · ' + (calm ? 'oui' : 'non')
  })
  action('Menu principal', home)
}
function resume() {
  setMode(previousMode)
}
function escape() {
  if (mode === 'pause') resume()
  else if (mode === 'game' || mode === 'end') pause()
  else if (mode === 'levels') home()
  else if (mode === 'help') previousMenu()
}
function update(result, previous) {
  sound.ambience.sensors(
    result.progress ?? result.lit.size,
    room.level.plan ? room.physics.required.length : room.physics.mirrors.length + 1,
    result.unlocked,
  )
  lights.forEach((el, i) => el.classList.toggle('lit', result.lit.has(room.physics.required[i])))
  $('leave').hidden = !result.unlocked
  const plan = room.level.plan
  if (plan && previous) {
    const fusions = plan.items.filter((i) => i.kind === 'fusion')
    const full = (r, f) => (r.sim.hits.get(f)?.count ?? 0) > 2
    if (fusions.some((f) => full(result, f) && !full(previous, f)))
      hint('Transformateur saturé · Il n’accepte que deux faisceaux.', 4)
    for (const a of room.physics.required) {
      if (!result.satisfied.has(a) || previous.satisfied.has(a) || result.unlocked) continue
      hint(
        a.item.latch && !previous.latched.has(a.item.latch)
          ? 'Verrou mémorisé · La vanne reliée s’ouvre.'
          : 'Récepteur ' + hues[a.item.color] + ' alimenté',
        3,
      )
    }
    for (const a of room.physics.required)
      if (!result.satisfied.has(a) && previous.satisfied.has(a) && !result.unlocked)
        hint('Récepteur ' + hues[a.item.color] + ' éteint', 2)
  }
  if (result.unlocked && !previous?.unlocked) {
    if (!plan || chamber === designs.length - 1) {
      solved |= 1 << (level - 1)
      save('solved', solved)
    }
    hint(
      plan && chamber < designs.length - 1
        ? 'Porte ouverte · Passe à la chambre suivante'
        : 'Porte ouverte · Rejoins la sortie',
    )
  }
  if (previous?.unlocked && !result.unlocked) hint('Porte verrouillée', 1.8)
  angleLabel()
  dirty = true
}
function angleLabel() {
  const a = room.selected
  if (!a) return
  if (a.type === 'rack') {
    $('angle').textContent = hues[a.item.panes[a.stop]]
    return
  }
  if (a.slide) $('selected').textContent = label(a) + ' · Rail ' + (a.stop + 1) + '/' + a.stops
  const value = -T.MathUtils.radToDeg(a.rotor.rotation.y - a.initialAngle)
  $('angle').textContent = ((Math.round(((value % 360) + 360) * 10) % 3600) / 10).toFixed(1) + '°'
}
function selection(a, previous) {
  keys.clear()
  $('panel').hidden = !a
  $('hint').classList.remove('show')
  if (a) {
    $('selected').textContent = label(a) + (a.type === 'mirror' && !a.required ? ' · Relais' : '')
    $('move').hidden = !a.movable
    $('move').classList.toggle('linear', !!a.slide)
    if (a.type === 'rack') hint('Les flèches font glisser le chariot d’un filtre à l’autre.', 3)
    else if (a.slide)
      hint('Les flèches déplacent la pièce sur son rail. A/Q et E la font pivoter.', 3)
    else if (a.type === 'emitter') hint('Oriente l’émetteur avec A/Q et E.', 3)
    $('rotate').hidden = !a.rotatable
    $('angle').hidden = false
    angleLabel()
  }
  if (previous) sound.select(false, previous.type)
  if (a) sound.select(true, a.type)
  dirty = true
}
function next() {
  if (level < complexNumber) play(level + 1)
  else if (chamber < designs.length - 1) play(complexNumber, seed, chamber + 1)
  else {
    closeRoom()
    sound.enter('end')
    setMode('end')
    const subject = String(1 + Math.floor(Math.random() * 30)).padStart(4, '0')
    room = makeEnding(models, palette, (ready) => {
      $('ending').hidden = false
      if (!ready)
        $('ending').innerHTML =
          '<h2>Simulation terminée</h2><p>Tu étais le sujet nº ' +
          subject +
          '. 29 autres ont vécu la même simulation.</p>'
      else $('ending').insertAdjacentHTML('beforeend', '<p><b>Appuie pour revenir au menu</b></p>')
    })
    resize()
  }
}
const callbacks = {
  selection,
  update,
  next,
  calm: () => calm,
  transit: () => {
    sound.jump()
    hover = null
    dirty = true
  },
}
function play(number, chosenSeed, index) {
  closeRoom()
  level = number
  sound.enter('game')
  setMode('game')
  let data
  if (number === complexNumber) {
    if (chosenSeed !== undefined && chosenSeed !== seed) reached = chamber = 0
    seed = chosenSeed ?? (seed || randomSeed())
    chamber = index ?? chamber
    reached = Math.max(reached, chamber)
    remember()
    data = generateChamber(seed, chamber, models)
  } else data = levels[level - 1]
  room = attachRoom(data, level, models, palette, {
    ...callbacks,
    portrait: innerWidth < innerHeight,
  })
  $('levelLabel').textContent = 'Salle ' + pad(level) + (data.plan ? ' · ' + seed : '')
  $('circuit').hidden = $('signal').hidden = !data.plan
  if (data.plan) {
    const { plan } = data
    $('circuit').textContent = plan.index + 1 + '/' + plan.count + ' · ' + plan.title
    $('signal').textContent = plan.goal
    const goal = plan.items.find((i) => i.kind === 'receiver' && !i.latch) ?? plan.items[0]
    $('circuit').style.borderColor = '#' + spectrum[goal.color].toString(16).padStart(6, '0')
  }
  $('panel').hidden = true
  $('sensors').replaceChildren()
  lights = room.physics.required.map((a) => {
    const i = document.createElement('i')
    i.title = data.plan ? (a.item.latch ? 'Verrou ' : 'Récepteur ') + hues[a.item.color] : label(a)
    if (a.type === 'receiver') i.className = 'receiver'
    if (data.plan) {
      i.className = 'goal' + (a.item.latch ? ' latch' : '')
      i.style.setProperty('--c', '#' + spectrum[a.item.color].toString(16).padStart(6, '0'))
    }
    $('sensors').append(i)
    return i
  })
  markers = room.targets.map((a) => {
    const b = document.createElement('button')
    b.className = 'marker'
    if (data.plan && room.anchors.includes(a)) b.classList.add('device')
    b.setAttribute('aria-label', label(a))
    b.innerHTML =
      icon(
        a.type === 'exit'
          ? 'exit'
          : a.type === 'spawn'
            ? 'back'
            : a.movable !== undefined
              ? 'turn'
              : 'cam',
      ) +
      '<span>' +
      label(a) +
      '</span>'
    b.onclick = () => {
      if (mode === 'game') room.clicked(a)
    }
    $('markers').append(b)
    return { a, b }
  })
  update(room.result)
  resize()
  hint(
    data.plan
      ? data.plan.idea
      : [
          'Sélectionne une caméra pour te téléporter',
          'Change de caméra pour rejoindre les miroirs',
          'Les miroirs de cette salle pivotent sur place',
        ][level - 1],
    data.plan ? 7 : 5,
  )
}
function updateMarkers() {
  for (const { a, b } of markers) {
    const p = a === room.selected ? null : room.project(a)
    b.hidden = !p
    if (!p) continue
    b.disabled = a === room.exit && !room.result.unlocked
    b.style.left = p.x + 'px'
    b.style.top = Math.max(24, p.y - (a.rotatable ? Math.min(55, innerHeight * 0.09) : 0)) + 'px'
    b.classList.toggle('focus', hover === a)
  }
  $('markers').hidden = room.travelling
}
function resize() {
  const w = innerWidth,
    h = innerHeight
  const ratio = Math.min(devicePixelRatio, Math.sqrt((touch ? 1350000 : 3150000) / (w * h)), 2)
  renderer.setSize(Math.round(w * ratio), Math.round(h * ratio), false)
  fx.resize(canvas.width, canvas.height)
  room.camera.aspect = w / h
  if (mode === 'home' || mode === 'levels') room.fitMenu()
  room.camera.updateProjectionMatrix()
  dirty = true
}
function control(dt, step = false) {
  if (!room.selected) return
  const down = (...codes) => Number(codes.some((c) => keys.has(c)))
  const fine = down('ShiftLeft', 'ShiftRight')
  const dx = down('KeyD', 'ArrowRight') - down('KeyA', 'ArrowLeft')
  const dz = down('KeyW', 'ArrowUp') - down('KeyS', 'ArrowDown')
  const turn = down('KeyE') - down('KeyQ')
  // Rail stops are handled once in keyOn, continuous controls once per frame.
  const move = room.selected.slide
    ? 0
    : ((step ? 0.025 : dt * 0.95) * (fine ? 0.2 : 1)) / (Math.hypot(dx, dz) || 1)
  const angle = (step ? 0.1 : dt * 25) * (fine ? 0.16 : 1)
  if (turn || dx || dz) room.change(dx * move, dz * move, turn * angle)
}
function keyOn(code) {
  if (mode !== 'game' || !room.selected || keys.has(code)) return
  keys.add(code)
  if (!code.startsWith('Shift')) {
    elapsedKey = 0
    const dx = { KeyD: 1, ArrowRight: 1, KeyA: -1, ArrowLeft: -1 }[code] ?? 0
    const dz = { KeyW: 1, ArrowUp: 1, KeyS: -1, ArrowDown: -1 }[code] ?? 0
    if (room.selected.slide && (dx || dz)) room.change(dx, dz, 0)
    else control(0, true)
  }
}
function bind() {
  $('how').onclick = help
  $('pauseBtn').onclick = pause
  $('release').onclick = () => room.select(null)
  $('leave').onclick = () => room.teleport(room.exit)
  function soundIcon() {
    $('sound').innerHTML = icon(sound.enabled ? 'audio' : 'mute')
    $('sound').setAttribute('aria-pressed', String(sound.enabled))
  }
  soundIcon()
  $('sound').onclick = () => {
    sound.enabled = !sound.enabled
    save('sound', sound.enabled)
    soundIcon()
    if (sound.enabled) sound.start()
    else sound.suspend()
  }
  // The Unity rig also runs in the menu. Browsers need a user gesture first.
  function unlockAudio() {
    if (sound.ctx?.state !== 'running') sound.start()
  }
  window.addEventListener('click', unlockAudio)
  window.addEventListener('keydown', unlockAudio)
  $('fullscreen').hidden = !document.fullscreenEnabled
  $('fullscreen').onclick = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
      else await document.documentElement.requestFullscreen()
    } catch {
      $('fullscreen').hidden = true
    }
  }
  for (const b of document.querySelectorAll('[data-key]')) {
    if (!b.children.length) b.innerHTML = icon('arrow')
    b.onpointerdown = (e) => {
      e.preventDefault()
      b.setPointerCapture(e.pointerId)
      b.classList.add('down')
      keyOn(b.dataset.key)
    }
    b.onlostpointercapture = () => {
      b.classList.remove('down')
      keys.delete(b.dataset.key)
    }
    b.onclick = (e) => {
      if (e.detail === 0) {
        keyOn(b.dataset.key)
        keys.delete(b.dataset.key)
      }
    }
  }
  window.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.altKey || e.metaKey || e.repeat) return
    if (e.code === 'Escape' || e.code === 'KeyL') {
      escape()
      return
    }
    if (e.code === 'Space' || e.code === 'Enter') {
      if (mode === 'end' && room.ready) home()
      else if (mode === 'home' && document.activeElement === document.body) play(1)
      return
    }
    if (mode !== 'game') return
    if (e.code.startsWith('Arrow')) e.preventDefault()
    keyOn(e.code)
  })
  window.addEventListener('keyup', (e) => keys.delete(e.code))
  window.addEventListener('blur', () => {
    keys.clear()
    pointer = null
  })
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      sound.suspend()
      if (mode === 'game' || mode === 'end') pause()
    } else if (sound.ctx) sound.start()
    lastTime = performance.now()
  })
  window.addEventListener('resize', resize)
  canvas.oncontextmenu = (e) => e.preventDefault()
  canvas.onpointerdown = (e) => {
    if (pointer || !['game', 'end'].includes(mode)) return
    pointer = { id: e.pointerId, x: e.clientX, y: e.clientY, button: e.button, drag: false }
    canvas.setPointerCapture(e.pointerId)
  }
  canvas.onpointermove = (e) => {
    if (pointer?.id === e.pointerId) {
      const dx = e.clientX - pointer.x,
        dy = e.clientY - pointer.y
      if (!pointer.drag && Math.hypot(dx, dy) < 4) return
      pointer.drag = true
      if (pointer.button === 2 && room.selected) {
        room.change(0, 0, dx * (e.shiftKey ? 0.025 : 0.17))
      } else {
        const speed = e.pointerType === 'touch' ? -2.6 / Math.min(innerWidth, innerHeight) : 0.004
        room.rotateView(dx * speed, dy * speed)
      }
      pointer.x = e.clientX
      pointer.y = e.clientY
      dirty = true
    } else if (mode === 'game' && !room.travelling && e.pointerType === 'mouse') {
      const hit = room.pick(e.clientX, e.clientY)
      if (hit !== hover) {
        hover = hit
        dirty = true
      }
      canvas.style.cursor = hit ? 'pointer' : 'grab'
    }
  }
  canvas.onpointerup = (e) => {
    if (pointer?.id !== e.pointerId) return
    if (!pointer.drag && pointer.button === 0) {
      if (mode === 'game') room.clicked(room.pick(e.clientX, e.clientY))
      if (mode === 'end' && room.ready) home()
    }
    pointer = null
  }
  canvas.onpointercancel = () => {
    pointer = null
  }
}

// WebKit can present the previous canvas for a frame when switching scenes.
// Flush the last static view before suspending unnecessary GPU work.
let settlingFrames = 0
function frame(now) {
  const elapsed = Math.max(0, (now - lastTime) / 1000)
  const dt = Math.min(0.09, elapsed)
  lastTime = now
  time += dt
  if (dirty) settlingFrames = 2
  if (calm && !dirty && (mode === 'home' || mode === 'levels') && !settlingFrames) return
  let render = true
  if (mode === 'game' || mode === 'end') {
    if (mode === 'game') {
      elapsedKey += dt
      if (keys.size && elapsedKey > 0.22) control(dt)
      if (time > hintEnd) $('hint').classList.remove('show')
    }
    const moving = room.travelling
    // On devices opting for reduced motion the view is entirely static
    // between inputs. Let the audio clock and HUD advance without redrawing.
    if (mode === 'game' && calm && !dirty && !moving && !room.doorMoving()) render = false
    const ambience = sound.tick(dt)
    if (mode === 'game') {
      // Keep short sputters gentler than a full loss of power.
      palette.shared.power.value = calm ? 1 : 0.66 * ambience.supply + 0.34 * ambience.power
      palette.shared.pulse.value = calm ? 0 : ambience.pulse
    }
    room.tick(dt, ambience.tension, elapsed)
    if (calm) palette.shared.transit.value = 0
    if (
      mode === 'game' &&
      (dirty || moving || room.travelling || Math.floor(time * 6) !== Math.floor((time - dt) * 6))
    )
      updateMarkers()
  } else if (mode === 'home' || mode === 'levels') room.idle(time, calm, sound.tick(dt).power)
  else if (!dirty) return
  if (!render && !settlingFrames) return
  if (dirty || room.travelling || room.doorMoving?.()) settlingFrames = 2
  else if (settlingFrames) settlingFrames--
  dirty = false
  room.cull?.()
  fx.render(room.scene, room.camera)
}

async function start() {
  renderer = new T.WebGLRenderer({
    canvas,
    alpha: false,
    antialias: false,
    powerPreference: 'high-performance',
  })
  ;[models, palette, levels, menuAssets] = await Promise.all([
    loadModels(),
    makeMaterials(),
    Promise.all([1, 2, 3].map((i) => fetch('./level' + i + '.json').then((r) => r.json()))),
    loadMenu(),
  ])
  fx = screen(renderer, palette.shared, touch)
  bind()
  const query = new URLSearchParams(location.search)
  const linked = query.get('seed')
  const room4 = Number(query.get('salle')) - 1
  if (validSeed(linked)) play(complexNumber, Number(linked), designs[room4] ? room4 : 0)
  else home()
  lastTime = performance.now()
  frame(lastTime)
  $('loading').remove()
  renderer.setAnimationLoop(frame)
  if (import.meta.env.DEV)
    window.vr = {
      get room() {
        return room
      },
      play,
      home,
      next,
      pause,
      frame,
      renderer,
      fx,
      get mode() {
        return mode
      },
    }
}
start().catch((e) => {
  console.error(e)
  $('loading').textContent =
    'Chargement impossible. Vérifie ta connexion et la prise en charge de WebGL 2, puis recharge la page.'
})
