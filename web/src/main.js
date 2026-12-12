import * as T from 'three'
import { makeMaterials } from './materials.js'
import { loadModels } from './space.js'
import { attachRoom } from './game.js'
import { screen } from './effects.js'
import { makeEnding } from './ending.js'
import { Sound } from './audio.js'

const $ = (id) => document.getElementById(id)
const canvas = $('view'),
  sound = new Sound()
const icon = (id) => '<svg aria-hidden="true"><use href="#' + id + '"/></svg>'
const pad = (n) => String(n).padStart(2, '0')
const names = {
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
  fx,
  room,
  mode,
  level = 1,
  calm = matchMedia('(prefers-reduced-motion: reduce)').matches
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
} catch {}

function setMode(m) {
  keys.clear()
  pointer = null
  mode = m
  document.body.dataset.mode = m
  $('menu').replaceChildren()
  $('ending').hidden = true
  canvas.style.cursor = ''
  $('hint').classList.remove('show')
  document.querySelectorAll('.down').forEach((b) => b.classList.remove('down'))
  if (m === 'game' || m === 'end') sound.start()
  dirty = true
}
function action(text, fn, symbol = 'play', cls = 'action') {
  const b = document.createElement('button')
  b.className = cls
  b.innerHTML = icon(symbol) + text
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
    m.map?.dispose()
    m.dispose()
  }
  palette.shared.fog.value = 0.017
  palette.shared.power.value = 1
  palette.shared.pulse.value = 0
  palette.shared.transit.value = 0
  $('markers').replaceChildren()
  hover = null
}
function home() {
  setMode('home')
  sound.enter('home')
  closeRoom()
  room = attachRoom(levels[0], 1, models, palette, callbacks)
  room.physics.tower.rotor.rotation.y = -Math.PI * 0.5
  room.refresh()
  $('menu').innerHTML = '<h1>Virtual<span>Reflection</span></h1>'
  action('Jouer', () => play(1), 'play', 'action primary')
  action('Niveaux', choose, 'grid')
  action('Comment jouer', help, 'help', 'sub')
  resize()
}
function choose() {
  setMode('levels')
  $('menu').innerHTML = '<h2>Niveaux</h2><div class="levels"></div>'
  ;['init', 's2', 's3'].forEach((image, i) => {
    const b = document.createElement('button')
    b.innerHTML =
      '<img alt="" src="./' +
      image +
      '.jpg"><span>Salle ' +
      pad(i + 1) +
      (solved & (1 << i) ? ' <b>✓</b>' : '') +
      '</span>'
    b.onclick = () => play(i + 1)
    document.querySelector('.levels').append(b)
  })
  action('Retour', home, 'back', 'sub')
}
function help() {
  const back = mode === 'pause' ? pause : home
  setMode('help')
  $('menu').innerHTML =
    '<h2>Comment jouer</h2>' +
    '<p>Guide le laser jusqu’au <b>récepteur</b> en traversant tous les miroirs reliés à la porte. Chaque témoin passe au cyan quand il reçoit le faisceau.</p>' +
    '<p><b>Explorer</b> — Fais glisser la vue. Touche une caméra ou utilise le bouton en bas à gauche pour changer de point de vue.</p>' +
    '<p><b>Piloter</b> — Sélectionne un miroir ou l’émetteur. Utilise les flèches pour le déplacer et les boutons de rotation pour le faire pivoter. Un appui bref affine l’angle. Touche le décor pour relâcher.</p>' +
    (touch
      ? ''
      : '<p><b>Clavier</b> — ZQSD / WASD ou flèches pour déplacer, A / Q et E ou glisser avec le clic droit pour tourner. Maj ralentit. Échap ou L ouvre la pause.</p>') +
    '<p>Quand tous les témoins brillent, rejoins la <b>sortie</b>.</p>'
  previousMenu = back
  action('Retour', back, 'back', 'sub')
}
function pause() {
  if (mode === 'game' || mode === 'end') previousMode = mode
  setMode('pause')
  $('menu').innerHTML = '<h2>Pause</h2>'
  action('Reprendre', resume, 'play', 'action primary')
  if (previousMode === 'game') {
    action(
      'Caméra précédente',
      () => {
        resume()
        room.previous()
      },
      'back',
    )
    action(
      'Retour au départ',
      () => {
        resume()
        room.teleport(room.spawn)
      },
      'cam',
    )
    action('Recommencer', () => play(level), 'turn')
    action('Comment jouer', help, 'help', 'sub')
  }
  const option = action(
    'Effets réduits · ' + (calm ? 'oui' : 'non'),
    () => {
      calm = !calm
      save('calm', calm)
      option.innerHTML = icon('full') + 'Effets réduits · ' + (calm ? 'oui' : 'non')
    },
    'full',
    'sub',
  )
  action('Menu principal', home, 'exit', 'sub')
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
  sound.ambience.sensors(result.lit.size, room.physics.mirrors.length + 1, result.unlocked)
  lights.forEach((el, i) => el.classList.toggle('lit', result.lit.has(room.physics.required[i])))
  $('leave').hidden = !result.unlocked
  if (result.unlocked && !previous?.unlocked) {
    solved |= 1 << (level - 1)
    save('solved', solved)
    hint('Porte ouverte · Rejoins la sortie')
  }
  if (previous?.unlocked && !result.unlocked) hint('Porte verrouillée', 1.8)
  angleLabel()
  dirty = true
}
function angleLabel() {
  const a = room.selected
  if (!a) return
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
    $('rotate').hidden = !a.rotatable
    angleLabel()
  }
  if (previous) sound.select(false, previous.type)
  if (a) sound.select(true, a.type)
  dirty = true
}
function next() {
  if (level < 3) play(level + 1)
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
  transit: (a) => {
    sound.jump()
    hover = null
    dirty = true
    $('cams').querySelector('span').textContent = label(a)
  },
}
function play(number) {
  closeRoom()
  level = number
  sound.enter('game')
  setMode('game')
  room = attachRoom(levels[level - 1], level, models, palette, {
    ...callbacks,
    portrait: innerWidth < innerHeight,
  })
  $('levelLabel').textContent = 'Salle ' + pad(level)
  $('panel').hidden = true
  $('cams').querySelector('span').textContent = 'Départ'
  $('sensors').replaceChildren()
  lights = room.physics.required.map((a) => {
    const i = document.createElement('i')
    i.title = a === room.physics.receiver ? 'Récepteur' : label(a)
    $('sensors').append(i)
    return i
  })
  markers = room.targets.map((a) => {
    const b = document.createElement('button')
    b.className = 'marker'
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
    [
      'Sélectionne une caméra pour te téléporter',
      'Change de caméra pour rejoindre les miroirs',
      'Les miroirs de cette salle pivotent sur place',
    ][level - 1],
    5,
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
  $('cams').disabled = room.travelling
}
function resize() {
  const w = innerWidth,
    h = innerHeight
  const ratio = Math.min(devicePixelRatio, Math.sqrt((touch ? 1000000 : 1850000) / (w * h)), 2)
  renderer.setSize(Math.round(w * ratio), Math.round(h * ratio), false)
  fx.resize(canvas.width, canvas.height)
  room.camera.aspect = w / h
  room.camera.updateProjectionMatrix()
  dirty = true
}
function hero() {
  const cam = room.camera,
    vertical = cam.aspect < 1
  const sway = calm ? 0 : 0.055 * Math.sin(time * 0.23)
  if (vertical) {
    cam.position.set(2.03 + sway, 2.31, -10.43)
    cam.lookAt(4.6, 1.08, -11.7)
  } else {
    cam.position.set(2.25 + sway, 2.46, -10.42)
    cam.lookAt(5.1, 1.88, -13.68)
  }
  cam.rotateZ(0.068)
  cam.fov = vertical ? 79 : Math.max(46, Math.min(69, 91 / cam.aspect))
  cam.updateProjectionMatrix()
  palette.shared.time.value = time
}
function control(dt, step = false) {
  if (!room.selected) return
  const down = (...codes) => Number(codes.some((c) => keys.has(c)))
  const fine = down('ShiftLeft', 'ShiftRight')
  const dx = down('KeyD', 'ArrowRight') - down('KeyA', 'ArrowLeft')
  const dz = down('KeyW', 'ArrowUp') - down('KeyS', 'ArrowDown')
  const turn = down('KeyE') - down('KeyQ')
  const move = ((step ? 0.025 : dt * 0.95) * (fine ? 0.2 : 1)) / (Math.hypot(dx, dz) || 1)
  const angle = (step ? 0.1 : dt * 25) * (fine ? 0.16 : 1)
  if (turn || dx || dz) room.change(dx * move, dz * move, turn * angle)
}
function keyOn(code) {
  if (mode !== 'game' || !room.selected || keys.has(code)) return
  keys.add(code)
  if (!code.startsWith('Shift')) {
    elapsedKey = 0
    control(0, true)
  }
}
function bind() {
  $('pauseBtn').onclick = pause
  $('release').onclick = () => room.select(null)
  $('leave').onclick = () => room.teleport(room.exit)
  $('cams').onclick = () => {
    const order = [room.spawn, ...room.anchors.filter((a) => a !== room.spawn)]
    room.teleport(order[(order.indexOf(room.active) + 1) % order.length])
  }
  $('cams').title = 'Point de vue suivant'
  $('cams').setAttribute('aria-label', 'Point de vue suivant')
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
      if (pointer.button === 2 && room.selected) room.change(0, 0, dx * (e.shiftKey ? 0.025 : 0.17))
      else {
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
  const dt = Math.min(0.09, Math.max(0, (now - lastTime) / 1000))
  lastTime = now
  time += dt
  if (dirty) settlingFrames = 2
  if (calm && !dirty && mode === 'home' && !settlingFrames) return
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
    room.tick(dt, ambience.tension)
    if (calm) palette.shared.transit.value = 0
    if (
      mode === 'game' &&
      (dirty || moving || room.travelling || Math.floor(time * 6) !== Math.floor((time - dt) * 6))
    )
      updateMarkers()
  } else if (mode === 'home') hero()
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
  ;[models, palette, levels] = await Promise.all([
    loadModels(),
    makeMaterials(),
    Promise.all([1, 2, 3].map((i) => fetch('./level' + i + '.json').then((r) => r.json()))),
  ])
  fx = screen(renderer, palette.shared)
  bind()
  home()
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
