import { useEffect, useRef } from 'react'
import { Leaf, Moon, Snowflake, Sprout, Sun } from 'lucide-react'
import { ICON } from './ui.jsx'

const SEASON_ICON = [['Winter', Snowflake], ['Spring', Sprout], ['Summer', Sun], ['Fall', Leaf]]

// Bars are complete in the markup. Growing is only an extra, played once when a bar is first seen.
export function useGrow() {
  const ref = useRef(null)
  useEffect(() => {
    const el = ref.current
    if (!el.animate || !window.IntersectionObserver || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const seen = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return
      seen.disconnect()
      el.animate([{ transform: 'scaleX(0)' }, { transform: 'none' }], { duration: 800, easing: 'cubic-bezier(.2, .7, .2, 1)' })
    })
    seen.observe(el)
    return () => seen.disconnect()
  }, [])
  return ref
}

function Bar({ value }) {
  const ref = useGrow()
  return (
    <span aria-hidden="true" className="block h-2 bg-stone">
      <span ref={ref} className="block h-full origin-left bg-leaf" style={{ width: `${value}%` }} />
    </span>
  )
}

const hours = (s) => s.replace(/\s*h$/i, s.trim().startsWith('1 ') ? ' hour' : ' hours')

export default function Profile({ profile: p }) {
  const has = p.accords.length > 0 || p.longevity || p.sillage || p.day !== null || p.seasonLevels
  if (!has) return null
  return (
    <>
      {p.accords.length > 0 && (
        <section>
          <h2 className="text-2xl">Main accords</h2>
          <ul className="mt-4 grid gap-3">
            {p.accords.map((a, i) => (
              <li key={i} className="grid grid-cols-[7.5rem_1fr] items-center gap-4">
                <span className="break-words">{a.name}</span>
                <Bar value={a.strength} /><span className="sr-only">strength {a.strength} of 100</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {(p.longevity || p.sillage) && (
        <dl className="grid grid-cols-2 gap-6">
          {p.longevity && <div><dt className="text-slate">Longevity</dt><dd className="mt-1 font-display text-2xl">{hours(p.longevity)}</dd></div>}
          {p.sillage && <div><dt className="text-slate">Sillage</dt><dd className="mt-1 font-display text-2xl">{p.sillage}</dd></div>}
        </dl>
      )}
      {p.day !== null && (
        <section>
          <h2 className="text-2xl">Day and night</h2>
          <div aria-hidden="true" className="mt-4 flex h-3">
            <span className="bg-gold" style={{ width: `${p.day}%` }} /><span className="flex-1 bg-ink" />
          </div>
          <div className="mt-2 flex justify-between">
            <span className="inline-flex items-center gap-2"><Sun {...ICON} />Day {p.day}%</span>
            <span className="inline-flex items-center gap-2"><Moon {...ICON} />Night {100 - p.day}%</span>
          </div>
        </section>
      )}
      {p.seasonLevels && (
        <section>
          <h2 className="text-2xl">Seasons</h2>
          <ul className="mt-4 grid gap-x-8 gap-y-4 sm:grid-cols-2">
            {SEASON_ICON.map(([s, Icon]) => (
              <li key={s}>
                <span className="mb-2 flex items-center gap-2"><Icon {...ICON} />{s}<span className="sr-only">, strength {p.seasonLevels[s]} of 100</span></span>
                <Bar value={p.seasonLevels[s]} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  )
}
