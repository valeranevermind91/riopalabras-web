import { useEffect, useState } from 'react'

/** Something offered for a while (an Undo): set it, and after `ms` it is gone unless it was replaced or cleared first. */
export function useExpiringOffer<T>(ms: number) {
  const [offer, setOffer] = useState<T | null>(null)
  useEffect(() => {
    if (offer === null) return
    const timer = setTimeout(() => setOffer(null), ms)
    return () => clearTimeout(timer)
  }, [offer, ms])
  return [offer, setOffer] as const
}
