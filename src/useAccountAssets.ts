import { useCallback, useEffect, useState } from 'react'
import { AlgorandClient } from '@algorandfoundation/algokit-utils'

const algorand = AlgorandClient.mainNet().setDefaultValidityWindow(110)

// Returns the set of asset ids (as strings) the account currently holds an
// opt-in for. Used to decide which assets still need an opt-in before a
// listing's NFT can be returned.
export function useAccountAssets(address: string | null) {
  const [held, setHeld] = useState<Set<string> | null>(null)
  const [error, setError] = useState<Error | null>(null)
  const [tick, setTick] = useState(0)

  const refetch = useCallback(() => setTick((t) => t + 1), [])

  useEffect(() => {
    if (!address) {
      setHeld(null)
      setError(null)
      return
    }
    let cancelled = false
    setError(null)
    algorand.account
      .getInformation(address)
      .then((info) => {
        if (cancelled) return
        setHeld(new Set((info.assets ?? []).map((a) => a.assetId.toString())))
      })
      .catch((e) => {
        if (cancelled) return
        // Fall back to "nothing held" so the UI stays usable, but surface the error.
        setHeld(new Set())
        setError(e instanceof Error ? e : new Error(String(e)))
      })
    return () => {
      cancelled = true
    }
  }, [address, tick])

  return { held, error, refetch }
}
