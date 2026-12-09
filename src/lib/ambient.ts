/** Procedural soundscapes with WebAudio — no audio files needed */
export type Soundscape = 'off' | 'hujan' | 'perapian' | 'ombak' | 'cokelat' | 'malam'

export const SOUNDSCAPES: { id: Soundscape; label: string; emoji: string }[] = [
  { id: 'off', label: 'Hening', emoji: '🤫' },
  { id: 'hujan', label: 'Hujan', emoji: '🌧️' },
  { id: 'perapian', label: 'Perapian', emoji: '🔥' },
  { id: 'ombak', label: 'Ombak', emoji: '🌊' },
  { id: 'malam', label: 'Malam', emoji: '🦗' },
  { id: 'cokelat', label: 'Fokus', emoji: '🟤' },
]

let ctx: AudioContext | null = null
let master: GainNode | null = null
let nodes: AudioNode[] = []
let timers: number[] = []
let current: Soundscape = 'off'

function noiseBuffer(c: AudioContext, kind: 'white' | 'pink' | 'brown') {
  const len = c.sampleRate * 4
  const buf = c.createBuffer(1, len, c.sampleRate)
  const d = buf.getChannelData(0)
  let last = 0
  let b0 = 0,
    b1 = 0,
    b2 = 0
  for (let i = 0; i < len; i++) {
    const w = Math.random() * 2 - 1
    if (kind === 'white') d[i] = w * 0.5
    else if (kind === 'brown') {
      last = (last + 0.02 * w) / 1.02
      d[i] = last * 3.2
    } else {
      b0 = 0.99765 * b0 + w * 0.099046
      b1 = 0.963 * b1 + w * 0.2965164
      b2 = 0.57 * b2 + w * 1.0526913
      d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.12
    }
  }
  return buf
}

function loop(c: AudioContext, kind: 'white' | 'pink' | 'brown') {
  const s = c.createBufferSource()
  s.buffer = noiseBuffer(c, kind)
  s.loop = true
  s.start()
  nodes.push(s)
  return s
}

export function currentSoundscape() {
  return current
}

export function setVolume(v: number) {
  if (master && ctx) master.gain.setTargetAtTime(v, ctx.currentTime, 0.3)
}

export function playSoundscape(kind: Soundscape, volume = 0.5) {
  stopAll()
  current = kind
  if (kind === 'off') return
  ctx = ctx || new AudioContext()
  ctx.resume()
  const c = ctx
  master = c.createGain()
  master.gain.value = 0
  master.gain.setTargetAtTime(volume, c.currentTime, 0.8)
  master.connect(c.destination)
  nodes.push(master)

  if (kind === 'hujan') {
    const n = loop(c, 'pink')
    const hp = c.createBiquadFilter()
    hp.type = 'highpass'
    hp.frequency.value = 500
    const lp = c.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.value = 7000
    n.connect(hp).connect(lp).connect(master)
    nodes.push(hp, lp)
    // droplets
    const drop = () => {
      if (!ctx || current !== 'hujan') return
      const o = c.createOscillator()
      const g = c.createGain()
      o.frequency.value = 1800 + Math.random() * 2500
      g.gain.setValueAtTime(0.025 * Math.random(), c.currentTime)
      g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + 0.05)
      o.connect(g).connect(master!)
      o.start()
      o.stop(c.currentTime + 0.06)
      timers.push(window.setTimeout(drop, 20 + Math.random() * 120))
    }
    drop()
  }
  if (kind === 'cokelat') {
    const n = loop(c, 'brown')
    const lp = c.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.value = 900
    n.connect(lp).connect(master)
    nodes.push(lp)
  }
  if (kind === 'ombak') {
    const n = loop(c, 'pink')
    const lp = c.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.value = 1200
    const g = c.createGain()
    g.gain.value = 0.4
    const lfo = c.createOscillator()
    lfo.frequency.value = 0.09
    const lg = c.createGain()
    lg.gain.value = 0.38
    lfo.connect(lg).connect(g.gain)
    lfo.start()
    n.connect(lp).connect(g).connect(master)
    nodes.push(lp, g, lfo, lg)
  }
  if (kind === 'perapian') {
    const n = loop(c, 'brown')
    const lp = c.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.value = 500
    const g = c.createGain()
    g.gain.value = 0.7
    n.connect(lp).connect(g).connect(master)
    nodes.push(lp, g)
    const crackle = () => {
      if (!ctx || current !== 'perapian') return
      const src = c.createBufferSource()
      src.buffer = noiseBuffer(c, 'white')
      const bp = c.createBiquadFilter()
      bp.type = 'bandpass'
      bp.frequency.value = 1500 + Math.random() * 3000
      const cg = c.createGain()
      const t = c.currentTime
      cg.gain.setValueAtTime(0.15 + Math.random() * 0.3, t)
      cg.gain.exponentialRampToValueAtTime(0.0001, t + 0.02 + Math.random() * 0.05)
      src.connect(bp).connect(cg).connect(master!)
      src.start(t, Math.random() * 3)
      src.stop(t + 0.1)
      timers.push(window.setTimeout(crackle, 40 + Math.random() * (Math.random() < 0.2 ? 900 : 250)))
    }
    crackle()
  }
  if (kind === 'malam') {
    const n = loop(c, 'brown')
    const lp = c.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.value = 300
    const g = c.createGain()
    g.gain.value = 0.5
    n.connect(lp).connect(g).connect(master)
    nodes.push(lp, g)
    const chirp = () => {
      if (!ctx || current !== 'malam') return
      const t = c.currentTime
      const f = 4200 + Math.random() * 600
      for (let i = 0; i < 3; i++) {
        const o = c.createOscillator()
        const og = c.createGain()
        o.frequency.value = f
        og.gain.setValueAtTime(0, t + i * 0.07)
        og.gain.linearRampToValueAtTime(0.02, t + i * 0.07 + 0.01)
        og.gain.linearRampToValueAtTime(0, t + i * 0.07 + 0.05)
        o.connect(og).connect(master!)
        o.start(t + i * 0.07)
        o.stop(t + i * 0.07 + 0.06)
      }
      timers.push(window.setTimeout(chirp, 600 + Math.random() * 1800))
    }
    chirp()
  }
}

export function stopAll() {
  timers.forEach((t) => clearTimeout(t))
  timers = []
  for (const n of nodes) {
    try {
      if (n instanceof AudioScheduledSourceNode) n.stop()
      n.disconnect()
    } catch {
      /* noop */
    }
  }
  nodes = []
  master = null
  current = 'off'
}
