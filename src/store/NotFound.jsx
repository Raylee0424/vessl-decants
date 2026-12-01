import { Link } from 'react-router-dom'
import { useTitle } from './ui.jsx'

export default function NotFound({ title = 'Page not found', text = 'The address may be mistyped, or the page was removed.' }) {
  useTitle(title)
  return (
    <div className="wrap py-16">
      <h1 className="text-5xl font-semibold tracking-tight">{title}</h1>
      <p className="mt-4 text-lg">{text}</p>
      <Link to="/#catalog" className="btn mt-8">Browse decants</Link>
    </div>
  )
}
