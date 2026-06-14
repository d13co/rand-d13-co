// Rand Gallery's marketplace management app. Every standard per-listing sale
// contract records this in its global state under the `RMAI` key, which is how
// we recognise an app as a Rand listing.
export const RAND_MARKETPLACE_APP_ID = 829144306n

export const ALGO_DECIMALS = 6

// Public AlgoNode endpoints (same network use-wallet talks to).
export const INDEXER_BASE = 'https://mainnet-idx.algonode.cloud'
export const ALGOD_BASE = 'https://mainnet-api.algonode.cloud'
export const IPFS_GATEWAY = 'https://ipfs.algonode.xyz/ipfs/'
