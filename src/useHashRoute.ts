import { useEffect, useState } from 'react'

// Tiny hash router: returns the current hash without the leading '#' (lower-cased,
// stripped of any leading slash). The app is a single page; this only exists so
// the error-dialog test page can live at #test.
function current(): string {
  return window.location.hash.replace(/^#\/?/, '').toLowerCase()
}

export function useHashRoute(): string {
  const [route, setRoute] = useState(current)
  useEffect(() => {
    const onChange = () => setRoute(current())
    window.addEventListener('hashchange', onChange)
    return () => window.removeEventListener('hashchange', onChange)
  }, [])
  return route
}
