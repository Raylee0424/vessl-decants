import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Pause, Play } from 'lucide-react'
import { BOTTLE_COLORS, BOTTLE_COLOR_LABELS } from '../../shared/constants.js'
import { Bottle, ICON } from './ui.jsx'

const TINT = { silver: '#FFFFFF', gold: '#F5DFB4', black: '#AFB7D2', midnight: '#9DB4E3' }
// One spray opening out from the bottles toward the headline.
const STRANDS = [
  ['M640 470 C560 250 470 330 360 250 S170 120 20 190', 2.4],
  ['M640 470 C575 220 460 270 350 180 S150 90 -20 110', 1],
  ['M640 470 C560 310 480 390 360 320 S190 230 40 290', 1.6],
  ['M640 470 C590 190 480 190 370 110 S190 40 60 20', .8],
  ['M640 470 C570 350 480 440 380 390 S230 330 110 370', .9],
]

const DROPS = [[560, 340, 3], [520, 296, 2], [496, 352, 4], [448, 262, 3], [430, 330, 2], [398, 204, 2.5], [372, 290, 4], [330, 338, 2], [306, 170, 3], [282, 258, 2], [246, 310, 3], [206, 132, 2], [184, 232, 2.5], [130, 284, 2], [104, 166, 3]]

function useStillMotion() {
  const [still, setStill] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches)
  useEffect(() => {
    const query = matchMedia('(prefers-reduced-motion: reduce)')
    const sync = () => setStill(query.matches)
    query.addEventListener?.('change', sync)
    return () => query.removeEventListener?.('change', sync)
  }, [])
  return still
}

function Stage() {
  const [on, setOn] = useState(BOTTLE_COLORS.indexOf('midnight'))
  const [paused, setPaused] = useState(false)
  const [visible, setVisible] = useState(true)
  const [hidden, setHidden] = useState(document.hidden)
  const still = useStillMotion()
  const ref = useRef(null)

  useEffect(() => {
    const sync = () => setHidden(document.hidden)
    document.addEventListener('visibilitychange', sync)
    const seen = window.IntersectionObserver && new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting))
    seen?.observe(ref.current)
    return () => { document.removeEventListener('visibilitychange', sync); seen?.disconnect() }
  }, [])

  const running = !still && !paused && visible && !hidden
  useEffect(() => {
    if (!running) return
    const timer = setInterval(() => setOn((n) => (n + 1) % BOTTLE_COLORS.length), 3200)
    return () => clearInterval(timer)
  }, [running])

  return (
    <div ref={ref} className="stage" role="group" aria-label="10 ml bottle colors">
      <svg className="mist" viewBox="0 0 680 500" aria-hidden="true">
        {STRANDS.map(([d, width], i) => <path key={d} d={d} pathLength="1" strokeWidth={width} opacity={i % 2 ? .5 : .9} style={{ '--i': i }} />)}
        {DROPS.map(([x, y, r]) => <circle key={x} cx={x} cy={y} r={r} opacity={.35 + x / 1000} />)}
      </svg>
      <div className="stage-row">
        {BOTTLE_COLORS.map((color, i) => (
          <div key={color} className="stage-item" data-on={i === on} style={{ '--i': i, '--tint': TINT[color] }}>
            <div className="stage-lift">
              <span className="stage-halo" aria-hidden="true" />
              <span className="stage-mirror" aria-hidden="true"><Bottle color={color} /></span>
              <Bottle color={color} />
            </div>
            <button type="button" className="stage-label" aria-pressed={i === on} onClick={() => { setOn(i); setPaused(true) }}>{BOTTLE_COLOR_LABELS[color]}</button>
          </div>
        ))}
      </div>
      {!still && (
        <button type="button" className="icon-btn stage-pause" onClick={() => setPaused(!paused)} aria-label={paused ? 'Play the bottle color sequence' : 'Pause the bottle color sequence'}>
          {paused ? <Play {...ICON} /> : <Pause {...ICON} />}
        </button>
      )}
    </div>
  )
}

export default function Hero({ showBrowse }) {
  return (
    <section className="hero">
      <div className="hero-light" aria-hidden="true" />
      <div className="hero-table" aria-hidden="true" />
      <div className="wrap hero-grid">
        <div className="hero-copy">
          <h1 className="hero-title">Wear it before you buy the bottle.</h1>
          <p className="mt-6 max-w-[36ch] text-lg leading-relaxed">Fragrance decants in 2, 5 and 10 ml. Choose one of four bottle colors at 10 ml.</p>
          <div className="mt-8 flex flex-wrap gap-3">
            {showBrowse && <Link to="/#catalog" className="btn">Browse decants</Link>}
            <Link to="/#ordering" className="btn btn-quiet">How to order</Link>
          </div>
        </div>
        <Stage />
      </div>
    </section>
  )
}
