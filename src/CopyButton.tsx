import { useState } from 'react'

// Small copy-to-clipboard button matching the app's plain-CSS button styling.
export function CopyButton({ value, label }: { value: string; label: string }) {
  const [state, setState] = useState<'idle' | 'ok' | 'err'>('idle')

  async function doCopy() {
    try {
      await navigator.clipboard.writeText(value)
      setState('ok')
    } catch {
      setState('err')
    }
    setTimeout(() => setState('idle'), 2000)
  }

  return (
    <button className="btn btn-outline" onClick={doCopy}>
      {state === 'ok' ? '✓ Copied' : state === 'err' ? '✗ Failed' : label}
    </button>
  )
}
