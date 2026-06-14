import { useQuery } from '@tanstack/react-query'
import { ALGOD_BASE, INDEXER_BASE, IPFS_GATEWAY, RAND_MARKETPLACE_APP_ID } from './constants'

export interface RandAsset {
  assetId: bigint
  name?: string
  unitName?: string
  imageUrl?: string
}

export interface RandListing {
  appId: bigint
  seller: string | null
  assets: RandAsset[]
  // ALGO held by the listing escrow — refunded to the seller on withdrawal.
  escrowAlgo: number
  // Whether the NFT was actually deposited. A listing's sale-type (`ST`) is
  // "INIT" at creation and only becomes "FUND" once the asset is seeded into
  // escrow. An unseeded ("INIT") listing holds no NFT — nothing to reclaim.
  seeded: boolean
}

interface TealValue {
  type: number
  bytes: string
  uint: number
}
interface TealKeyValue {
  key: string
  value: TealValue
}

// base64 -> binary (ascii) string, for inspecting the raw key bytes
function b64ToBinary(b64: string): string {
  return atob(b64)
}

function findKey(state: TealKeyValue[], asciiKey: string): TealValue | undefined {
  return state.find((kv) => b64ToBinary(kv.key) === asciiKey)?.value
}

// Asset id entries are stored under keys that start with the ascii prefix "GI"
// followed by an 8-byte index ("GI\0\0\0\0\0\0\0\0", "GI...\1", ...). A listing
// may bundle more than one asset (NOA / "number of assets").
function findAssetIds(state: TealKeyValue[]): bigint[] {
  return state
    .filter((kv) => b64ToBinary(kv.key).startsWith('GI'))
    .map((kv) => BigInt(kv.value.uint))
    .filter((id) => id > 0n)
}

// Decode the 32-byte seller (`SL`) address from its base64 value to an Algorand
// address. Done with algosdk lazily to keep this module light.
async function decodeAddress(b64: string): Promise<string | null> {
  try {
    const { encodeAddress } = await import('algosdk')
    return encodeAddress(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)))
  } catch {
    return null
  }
}

function ipfsToHttp(url: string | undefined): string | undefined {
  if (!url) return undefined
  if (url.startsWith('ipfs://')) {
    // The gateway sniffs content-type, so extension-less CIDs render as-is. The
    // ?optimizer=image path requires domain whitelisting (403 otherwise), so we
    // use the plain gateway URL.
    return IPFS_GATEWAY + url.slice('ipfs://'.length).replace(/#.*$/, '')
  }
  if (url.startsWith('http')) return url
  return undefined
}

async function fetchEscrowAlgo(appId: bigint): Promise<number> {
  try {
    const { getApplicationAddress } = await import('algosdk')
    const addr = getApplicationAddress(appId).toString()
    const res = await fetch(`${ALGOD_BASE}/v2/accounts/${addr}?exclude=all`)
    if (!res.ok) return 0
    const json = await res.json()
    return Number(json.amount ?? 0) / 1e6
  } catch {
    return 0
  }
}

async function fetchAssetMeta(assetId: bigint): Promise<RandAsset> {
  try {
    const res = await fetch(`${INDEXER_BASE}/v2/assets/${assetId}`)
    if (!res.ok) return { assetId }
    const json = await res.json()
    const p = json.asset?.params ?? {}
    return {
      assetId,
      name: p.name,
      unitName: p['unit-name'],
      imageUrl: ipfsToHttp(p.url),
    }
  } catch {
    return { assetId }
  }
}

async function fetchListings(address: string): Promise<RandListing[]> {
  const listings: RandListing[] = []
  let nextToken: string | undefined

  // Page through every app the account has created.
  do {
    const url = new URL(`${INDEXER_BASE}/v2/accounts/${address}/created-applications`)
    url.searchParams.set('limit', '100')
    if (nextToken) url.searchParams.set('next', nextToken)

    const res = await fetch(url.toString())
    if (!res.ok) throw new Error(`Indexer error ${res.status}`)
    const json = await res.json()

    for (const app of json.applications ?? []) {
      if (app.deleted) continue
      const state: TealKeyValue[] = app.params?.['global-state'] ?? []
      if (state.length === 0) continue

      // A standard Rand listing references the marketplace app under `RMAI`.
      const rmai = findKey(state, 'RMAI')
      if (!rmai || BigInt(rmai.uint) !== RAND_MARKETPLACE_APP_ID) continue

      const assetIds = findAssetIds(state)
      if (assetIds.length === 0) continue

      const sl = findKey(state, 'SL')
      const seller = sl?.bytes ? await decodeAddress(sl.bytes) : null

      // Sale-type: "FUND" once the NFT has been deposited, "INIT" if it never was.
      const st = findKey(state, 'ST')
      const seeded = !!st?.bytes && b64ToBinary(st.bytes) === 'FUND'

      listings.push({
        appId: BigInt(app.id),
        seller,
        assets: assetIds.map((assetId) => ({ assetId })),
        escrowAlgo: 0,
        seeded,
      })
    }

    nextToken = json['next-token']
  } while (nextToken)

  // Enrich every referenced asset with its name / unit / image, and fetch each
  // listing's escrow ALGO balance (the refund amount).
  const metaCache = new Map<string, Promise<RandAsset>>()
  await Promise.all([
    ...listings.flatMap((l) =>
      l.assets.map(async (a, i) => {
        const key = a.assetId.toString()
        if (!metaCache.has(key)) metaCache.set(key, fetchAssetMeta(a.assetId))
        l.assets[i] = await metaCache.get(key)!
      }),
    ),
    ...listings.map(async (l) => {
      l.escrowAlgo = await fetchEscrowAlgo(l.appId)
    }),
  ])

  return listings
}

export function useRandListings(address: string | null) {
  const { data, isFetching, error, refetch } = useQuery({
    queryKey: ['rand-listings', address],
    queryFn: () => fetchListings(address!),
    enabled: !!address,
    retry: false,
    staleTime: 30_000,
  })

  return {
    listings: data ?? null,
    loading: isFetching,
    error: error as Error | null,
    refetch,
  }
}
