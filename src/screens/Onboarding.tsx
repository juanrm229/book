import { useState } from 'react'
import { ArrowRight } from 'lucide-react'
import { Mascot, type MascotMood, type MascotShape } from '../components/Mascot'
import { setSettings, useSettings, type Settings } from '../lib/store'
import { tap } from '../lib/native'

const STEPS: { bg: string; fg: string; shape: MascotShape; color: string; mood: MascotMood }[] = [
  { bg: '#C9B6FF', fg: '#141414', shape: 'cloud', color: '#F05A28', mood: 'happy' },
  { bg: '#FFD93B', fg: '#141414', shape: 'mountain', color: '#22B35E', mood: 'calm' },
  { bg: '#3D7BFF', fg: '#fff', shape: 'bun', color: '#FFD93B', mood: 'focus' },
  { bg: '#FF5DB1', fg: '#141414', shape: 'drop', color: '#FFD93B', mood: 'star' },
]

const GOALS = [10, 20, 30, 60]
const LEVELS: { v: Settings['englishLevel']; label: string; sub: string }[] = [
  { v: 'A2', label: 'Pemula', sub: 'Masih sering buka kamus' },
  { v: 'B1', label: 'Lumayan', sub: 'Paham tapi pelan' },
  { v: 'B2', label: 'Lancar', sub: 'Cuma kata-kata sulit' },
  { v: 'C1', label: 'Jago', sub: 'Mau nuansanya aja' },
]

export default function Onboarding() {
  const s = useSettings()
  const [step, setStep] = useState(0)
  const [name, setName] = useState(s.name)
  const st = STEPS[step]
  const next = () => {
    tap('medium')
    if (step === 1) setSettings({ name: name.trim() })
    if (step < STEPS.length - 1) setStep(step + 1)
    else setSettings({ onboarded: true })
  }

  return (
    <div className="onb" style={{ background: st.bg, color: st.fg }}>
      <div className="story-bars">
        {STEPS.map((_, i) => (
          <i key={i} className={i <= step ? 'on' : ''} />
        ))}
      </div>
      <div className="onb-top">
        <span className="wordmark">Lumi®</span>
        {step > 0 && (
          <button className="link" onClick={() => setStep(step - 1)} style={{ color: st.fg }}>
            Kembali
          </button>
        )}
      </div>

      <div className="onb-body" key={step}>
        {step === 0 && (
          <>
            <h1 className="mega">HALO! AKU LUMI.</h1>
            <p className="onb-sub">Teman bacamu. Aku bantu kalau bahasanya susah, ingat ceritanya, dan nemenin kamu baca tiap hari.</p>
          </>
        )}
        {step === 1 && (
          <>
            <h1 className="mega">KAMU SIAPA?</h1>
            <input className="onb-input" placeholder="Nama panggilanmu" value={name} onChange={(e) => setName(e.target.value)} autoFocus maxLength={24} />
          </>
        )}
        {step === 2 && (
          <>
            <h1 className="mega">INGGRISMU SEBERAPA?</h1>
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
            <h1 className="mega">TARGET BACA HARIAN?</h1>
            <div className="onb-chips">
              {GOALS.map((g) => (
                <button key={g} className={`chip big ${s.dailyGoal === g ? 'active' : ''}`} onClick={() => (tap(), setSettings({ dailyGoal: g }))}>
                  {g} menit
                </button>
              ))}
            </div>
            <p className="onb-sub">Bisa diubah kapan saja. Sedikit tapi rutin itu kuncinya ✨</p>
          </>
        )}
      </div>

      <div className="onb-mascot" key={`m${step}`}>
        <div className="onb-sun" />
        <i className="onb-spark s1">✦</i>
        <i className="onb-spark s2">✦</i>
        <i className="onb-spark s3">✦</i>
        {step === 0 && (
          <>
            <span className="onb-sticker k1">📖 PDF · EPUB · DOCX</span>
            <span className="onb-sticker k2">✦ Radar kalimat sulit</span>
            <span className="onb-sticker k3">🔥 Streak harian</span>
          </>
        )}
        {step === 1 && name.trim() && <span className="onb-sticker k2 tag">Hai, {name.trim()}! 👋</span>}
        {step === 2 && <span className="onb-sticker k1">Level {s.englishLevel}</span>}
        {step === 3 && <span className="onb-sticker k3">🎯 {s.dailyGoal} mnt/hari</span>}
        <div className="onb-actor">
          <Mascot shape={st.shape} color={st.color} mood={step === 1 && name ? 'love' : st.mood} size="min(60vw, 290px, 34dvh)" headband={step === 1} />
        </div>
      </div>

      <button className="onb-next" onClick={next}>
        {step === STEPS.length - 1 ? 'Ayo mulai!' : 'Lanjut'} <ArrowRight size={22} />
      </button>
    </div>
  )
}
