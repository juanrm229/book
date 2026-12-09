import { useEffect, useRef, useState } from 'react'
import { ArrowRight } from 'lucide-react'
import { Mascot, type MascotMood } from '../components/Mascot'
import { Aura, breathAt } from '../components/Aura'
import { setSettings, useSettings, type Settings } from '../lib/store'
import { PHASE, usePhase } from '../lib/phase'
import { tap } from '../lib/native'

const GOALS = [5, 10, 20, 30]
const LEVELS: { v: Settings['englishLevel']; label: string; sub: string }[] = [
  { v: 'A2', label: 'Pemula', sub: 'Masih sering buka kamus' },
  { v: 'B1', label: 'Lumayan', sub: 'Paham, tapi pelan' },
  { v: 'B2', label: 'Lancar', sub: 'Hanya kata-kata sulit' },
  { v: 'C1', label: 'Mahir', sub: 'Ingin menangkap nuansanya' },
]
const FACES: MascotMood[] = ['calm', 'love', 'think', 'star']
const STEPS = 4

/** "Tarik napas… tahan… hembuskan" in step with the orb */
function useBreathWord(on: boolean) {
  const [w, setW] = useState('Tarik napas')
  const t0 = useRef(performance.now())
  useEffect(() => {
    if (!on) return
    t0.current = performance.now()
    const id = window.setInterval(() => {
      const p = breathAt(performance.now() - t0.current).phase
      setW(p === 'in' ? 'Tarik napas…' : p === 'hold' ? 'Tahan…' : 'Hembuskan perlahan…')
    }, 200)
    return () => clearInterval(id)
  }, [on])
  return w
}

export default function Onboarding() {
  const s = useSettings()
  const phase = usePhase()
  const P = PHASE[phase]
  const [step, setStep] = useState(0)
  const [name, setName] = useState(s.name)
  const breath = useBreathWord(step === 0)

  const next = () => {
    tap('medium')
    if (step === 1) setSettings({ name: name.trim() })
    if (step < STEPS - 1) setStep(step + 1)
    else setSettings({ onboarded: true })
  }

  return (
    <div className="onb">
      <div className="onb-bars">
        {Array.from({ length: STEPS }, (_, i) => (
          <i key={i} className={i <= step ? 'on' : ''} />
        ))}
      </div>
      <div className="onb-top">
        <span className="wordmark">Lumi</span>
        {step > 0 && (
          <button className="link" onClick={() => setStep(step - 1)}>
            Kembali
          </button>
        )}
      </div>

      <div className={`onb-orb ${step === 0 ? 'big' : ''}`}>
        <Aura colors={P.aura} size={step === 0 ? 'min(80vw, 360px, 46dvh)' : 'min(46vw, 210px, 28dvh)'} breathe={step === 0} energy={0.3} line={P.dark ? 'rgba(255,255,255,.42)' : 'rgba(255,255,255,.75)'}>
          <Mascot flat shape="blob" color="#FFF4E8" mood={step === 1 && name ? 'love' : FACES[step]} size={step === 0 ? 'min(30vw, 130px)' : 'min(18vw, 84px)'} shadow={false} />
        </Aura>
        {step === 0 && (
          <p className="onb-breath" aria-live="polite">
            {breath}
          </p>
        )}
      </div>

      <div className="onb-body" key={step}>
        {step === 0 && (
          <>
            <h1 className="onb-h">Halo, aku Lumi.</h1>
            <p className="onb-sub">Teman bacamu yang tenang. Aku bantu saat bahasanya sulit, mengingat ceritanya, dan menemanimu membaca setiap hari.</p>
          </>
        )}
        {step === 1 && (
          <>
            <h1 className="onb-h">Siapa namamu?</h1>
            <input className="onb-input" placeholder="Nama panggilan" value={name} onChange={(e) => setName(e.target.value)} autoFocus maxLength={24} />
          </>
        )}
        {step === 2 && (
          <>
            <h1 className="onb-h">Seberapa nyaman kamu dengan bahasa Inggris?</h1>
            <div className="onb-grid">
              {LEVELS.map((l) => (
                <button key={l.v} className={`onb-opt ${s.englishLevel === l.v ? 'on' : ''}`} onClick={() => (tap(), setSettings({ englishLevel: l.v }))}>
                  <b>{l.label}</b>
                  <span>{l.sub}</span>
                </button>
              ))}
            </div>
          </>
        )}
        {step === 3 && (
          <>
            <h1 className="onb-h">Berapa lama ingin membaca setiap hari?</h1>
            <div className="onb-goals">
              {GOALS.map((g) => (
                <button key={g} className={`onb-goal ${s.dailyGoal === g ? 'on' : ''}`} onClick={() => (tap(), setSettings({ dailyGoal: g }))}>
                  <b>{g}</b>
                  <small>menit</small>
                </button>
              ))}
            </div>
            <p className="onb-sub">Sedikit tapi rutin lebih berarti daripada banyak tapi jarang.</p>
          </>
        )}
      </div>

      <button className="onb-next btn primary big" onClick={next}>
        {step === STEPS - 1 ? 'Mulai membaca' : 'Lanjut'} <ArrowRight size={20} />
      </button>
    </div>
  )
}
