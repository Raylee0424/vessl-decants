import { Link } from 'react-router-dom'
import { useStore } from './StoreContext.jsx'
import { LoadError, useTitle } from './ui.jsx'

function socialUrl(value, site) {
  const v = value.trim()
  if (/^@[\w.]+$/.test(v)) return `https://www.${site}.com/${v.slice(1)}`
  try {
    const url = new URL(/^(?:[\w-]+\.)*(?:facebook|fb|instagram)\.com\//i.test(v) ? `https://${v}` : v)
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null
  } catch { return null }
}

const CONTACT = [
  ['facebook', 'Facebook', (v) => socialUrl(v, 'facebook')],
  ['instagram', 'Instagram', (v) => socialUrl(v, 'instagram')],
  ['phone', 'Phone', (v) => `tel:${v.replace(/[^\d+]/g, '')}`],
  ['email', 'Email', (v) => `mailto:${v}`],
]

export default function Help() {
  const { settings, contact, faq, hasHelp } = useStore()
  const contacts = CONTACT.filter(([id]) => contact[id])
  useTitle('Help')
  return (
    <div className="wrap py-12 lg:py-16">
      <h1 className="text-5xl font-semibold tracking-tight">Help</h1>
      {!settings.data && (settings.error
        ? <LoadError message={settings.error} onRetry={settings.reload} />
        : <p role="status" className="mt-6">Loading help</p>)}
      {settings.data && !hasHelp && (
        <>
          <p className="mt-6 text-lg">There is no help information yet.</p>
          <Link to="/#catalog" className="btn mt-6">Browse decants</Link>
        </>
      )}
      {contacts.length > 0 && (
        <section className="mt-10">
          <h2 className="text-2xl font-semibold">Contact</h2>
          <dl className="mt-3 grid gap-1">
            {contacts.map(([id, label, href]) => {
              const url = href(contact[id])
              return (
                <div key={id} className="flex flex-wrap items-center gap-x-4">
                  <dt className="w-24 text-slate">{label}</dt>
                  <dd className="min-w-0 break-words">
                    {url ? <a href={url} rel="noreferrer" className="link inline-flex min-h-11 items-center break-all">{contact[id]}</a> : <span className="inline-flex min-h-11 items-center">{contact[id]}</span>}
                  </dd>
                </div>
              )
            })}
          </dl>
        </section>
      )}
      {faq.length > 0 && (
        <section className="mt-10 max-w-[68ch]">
          <h2 className="text-2xl font-semibold">Questions</h2>
          <dl className="mt-4 grid gap-8">
            {faq.map((x, i) => (
              <div key={i}>
                <dt className="font-display text-lg font-semibold">{x.q}</dt>
                <dd className="mt-1 whitespace-pre-line leading-relaxed">{x.a}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}
    </div>
  )
}
