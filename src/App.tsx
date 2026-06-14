import { useEffect, useState } from 'react'
import { useWallet } from '@txnlab/use-wallet-react'
import { WalletButton } from '@txnlab/use-wallet-ui-react'
import { AlgorandClient } from '@algorandfoundation/algokit-utils'
import { useRandListings, RandListing } from './useRandListings'
import { useAccountAssets } from './useAccountAssets'
import { useSimulate } from './useSimulate'
import { useWithdrawHistory, WithdrawalRecord } from './useWithdrawHistory'
import { buildOptInGroup, buildWithdrawGroup, findAlgoPayout } from './buildWithdrawTxn'
import { useError } from './ErrorProvider'
import { encodeUnsignedGroup } from './errorUtils'
import { useHashRoute } from './useHashRoute'
import { TestPage } from './TestPage'
import { ALGO_DECIMALS } from './constants'

const algorand = AlgorandClient.mainNet().setDefaultValidityWindow(110)

export default function App() {
  const { activeAccount } = useWallet()
  const address = activeAccount?.address ?? null
  const route = useHashRoute()

  const { listings, loading: listingsLoading, error: listingsError, refetch: refetchListings } = useRandListings(address)
  const { held, error: heldError, refetch: refetchHeld } = useAccountAssets(address)
  const { history, addRecord } = useWithdrawHistory()
  const { showError } = useError()

  // Surface data-loading errors in the dialog, with their context prepended.
  useEffect(() => {
    if (listingsError) showError(listingsError, { context: 'your listings', retry: () => refetchListings() })
  }, [listingsError, showError, refetchListings])

  useEffect(() => {
    if (heldError) showError(heldError, { context: 'your asset holdings', retry: () => refetchHeld() })
  }, [heldError, showError, refetchHeld])

  function onWithdrawn(record: WithdrawalRecord) {
    addRecord(record)
    refetchListings()
    refetchHeld()
  }

  if (route === 'test') return <TestPage />

  return (
    <div className="app">
      <header className="header">
        <h1>Legacy Rand Gallery Withdraw</h1>
        <WalletButton />
      </header>

      <main className="main">
        <div className="card intro">
          <p>
            Reclaim the NFTs locked in your <strong>legacy Rand Gallery</strong> listings. Each listing is its own
            on-chain contract; withdrawing deletes that contract, returning the NFT and refunding its escrow ALGO
            to you.
          </p>
          <p className="card-note">
            <strong>Note: not all legacy Rand listings are supported.</strong> Only some standard per-listing sale contracts that you created
            are detected here - auctions, bundles using other contract versions, and listings made through other
            tooling may not appear.
          </p>
        </div>

        {!activeAccount ? (
          <div className="card empty-state">
            <p>Connect your wallet to find your listings.</p>
          </div>
        ) : (
          <>
            <div className="card">
              <h2>Connected</h2>
              <p className="address-full">{activeAccount.address}</p>
            </div>

            {listingsLoading ? (
              <div className="card empty-state"><p>Scanning your listings…</p></div>
            ) : listingsError ? (
              <div className="card empty-state"><p className="sim-error">{listingsError.message}</p></div>
            ) : listings && listings.length > 0 ? (
              <>
                <h2 className="section-title">Withdrawable Listings</h2>
                {listings.map((listing) => (
                  <ListingCard
                    key={listing.appId.toString()}
                    listing={listing}
                    address={address!}
                    held={held}
                    onWithdrawn={onWithdrawn}
                    refetchHeld={refetchHeld}
                  />
                ))}
              </>
            ) : (
              <div className="card empty-state"><p>No withdrawable Rand listings found for this account.</p></div>
            )}

            {history.length > 0 && (
              <>
                <h2 className="section-title">Withdraw History</h2>
                {history.map((record) => (
                  <div key={record.txId} className="card">
                    <div className="sim-row">
                      <span className="sim-label">Reclaimed</span>
                      <span className="sim-value received">{record.assetNames.join(', ') || 'NFT'}</span>
                    </div>
                    <div className="sim-row" style={{ marginTop: '0.5rem' }}>
                      <span className="sim-label">ALGO refund</span>
                      <span className="sim-value">{record.algoRefund.toLocaleString(undefined, { minimumFractionDigits: 6 })} ALGO</span>
                    </div>
                    <div className="sim-row" style={{ marginTop: '0.5rem' }}>
                      <span className="sim-label">Tx</span>
                      <a
                        className="txid"
                        href={`https://algo.surf/transaction/${record.txId}`}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {record.txId.slice(0, 8)}…{record.txId.slice(-6)}
                      </a>
                    </div>
                    <div className="sim-row" style={{ marginTop: '0.5rem' }}>
                      <span className="sim-label">Time</span>
                      <span className="sim-value timestamp">{new Date(record.timestamp).toLocaleString()}</span>
                    </div>
                  </div>
                ))}
              </>
            )}
          </>
        )}
      </main>

      <footer className="footer">
        <a href="https://github.com/d13co/rand-withdraw" target="_blank" rel="noreferrer">
          GitHub
        </a>
      </footer>
    </div>
  )
}

function ListingCard({
  listing,
  address,
  held,
  onWithdrawn,
  refetchHeld,
}: {
  listing: RandListing
  address: string
  held: Set<string> | null
  onWithdrawn: (record: WithdrawalRecord) => void
  refetchHeld: () => void
}) {
  const { transactionSigner } = useWallet()
  const { showError } = useError()
  const [status, setStatus] = useState<'idle' | 'optin' | 'withdraw'>('idle')

  // An unseeded ("INIT") listing never received its NFT: there's nothing to
  // reclaim and its delete path requires no opt-in — it just closes the empty
  // listing.
  const seeded = listing.seeded

  const assetIds = listing.assets.map((a) => a.assetId)
  const optInAssetIds =
    held === null ? null : assetIds.filter((id) => !held.has(id.toString()))
  const needsOptIn = seeded && optInAssetIds !== null && optInAssetIds.length > 0
  const optedIn = optInAssetIds !== null && optInAssetIds.length === 0

  // For a seeded listing the delete asserts the seller is opted in, so we can
  // only pre-flight once opt-in is in place. An unseeded listing's delete works
  // immediately, so we can simulate it right away.
  const canSimulate = seeded ? optedIn : true
  const { result: sim, loading: simLoading, error: simError } = useSimulate(
    address,
    listing.appId,
    assetIds,
    canSimulate,
  )

  // Step 1 (only when not opted in): opt into the asset(s) as a standalone txn.
  // A normal listing's delete requires GroupSize == 1 AND the seller already
  // opted in, so the opt-in cannot be bundled with the withdrawal.
  async function handleOptIn() {
    if (!optInAssetIds || optInAssetIds.length === 0) return
    setStatus('optin')
    try {
      await buildOptInGroup(algorand, address, optInAssetIds, transactionSigner).execute()
      refetchHeld()
    } catch (e) {
      // Rebuild a fresh group to encode the unsigned txns for diagnostics.
      const diagnostics = await encodeUnsignedGroup(
        buildOptInGroup(algorand, address, optInAssetIds, transactionSigner),
      )
      showError(e, { diagnostics, retry: handleOptIn })
    } finally {
      setStatus('idle')
    }
  }

  // Step 2: the solo delete that reclaims the NFT(s) and refunds escrow ALGO.
  async function handleWithdraw() {
    setStatus('withdraw')
    try {
      const result = await buildWithdrawGroup(
        algorand,
        address,
        listing.appId,
        assetIds,
        transactionSigner,
      ).execute()

      const txId = result.txIds[result.txIds.length - 1]
      const { groupId } = result
      const confirmedRound = Number(result.confirmations[result.confirmations.length - 1]?.confirmedRound ?? 0)
      const microAlgo = findAlgoPayout(result.confirmations[result.confirmations.length - 1]?.innerTxns, address)

      onWithdrawn({
        txId,
        groupId,
        confirmedRound,
        appId: listing.appId.toString(),
        assetNames: seeded
          ? listing.assets.map((a) => a.name ?? a.unitName ?? `Asset ${a.assetId}`)
          : ['(unfunded listing — nothing reclaimed)'],
        algoRefund: seeded ? Number(microAlgo) / 10 ** ALGO_DECIMALS || listing.escrowAlgo : 0,
        timestamp: Date.now(),
      })
    } catch (e) {
      const diagnostics = await encodeUnsignedGroup(
        buildWithdrawGroup(algorand, address, listing.appId, assetIds, transactionSigner),
      )
      showError(e, { diagnostics, retry: handleWithdraw })
    } finally {
      setStatus('idle')
    }
  }

  const submitting = status !== 'idle'

  return (
    <div className="card">
      {listing.assets.map((a) => (
        <div className="asset-row" key={a.assetId.toString()}>
          {a.imageUrl ? (
            <img
              className="asset-thumb"
              src={a.imageUrl}
              alt={a.name ?? ''}
              onError={(e) => { (e.target as HTMLImageElement).style.display = 'none' }}
            />
          ) : (
            <div className="asset-thumb asset-thumb-empty" />
          )}
          <div className="asset-meta">
            <span className="asset-name">{a.name ?? a.unitName ?? 'Unknown asset'}</span>
            <a
              className="txid"
              href={`https://explorer.perawallet.app/asset/${a.assetId}/`}
              target="_blank"
              rel="noreferrer"
            >
              #{a.assetId.toString()}
            </a>
          </div>
        </div>
      ))}

      <hr className="divider" />

      <div className="sim-row">
        <span className="sim-label">Listing app</span>
        <a
          className="txid"
          href={`https://algo.surf/application/${listing.appId}`}
          target="_blank"
          rel="noreferrer"
        >
          #{listing.appId.toString()}
        </a>
      </div>
      {seeded && optedIn && (
        <div className="sim-row" style={{ marginTop: '0.5rem' }}>
          <span className="sim-label">ALGO refund</span>
          <span className="sim-value">
            {simLoading
              ? '…'
              : `≈ ${(sim?.algoRefund ?? listing.escrowAlgo).toLocaleString(undefined, { minimumFractionDigits: 6 })} ALGO`}
          </span>
        </div>
      )}

      {!seeded ? (
        <p className="card-note" style={{ marginTop: '0.5rem' }}>
          This listing was never funded — its NFT was never deposited into escrow, so there is nothing to reclaim.
          You can delete the empty listing to close it out.
        </p>
      ) : needsOptIn ? (
        <p className="card-note" style={{ marginTop: '0.5rem' }}>
          You're not opted into {optInAssetIds!.length === 1 ? 'this asset' : 'these assets'}. Opt in first, then
          withdraw — these are two separate transactions.
        </p>
      ) : null}

      {simError && (
        <p className="sim-error" style={{ marginTop: '0.75rem' }}>
          This listing can't be {seeded ? 'withdrawn' : 'deleted'} here: {simError.message}
        </p>
      )}

      {!seeded ? (
        <button
          className="btn btn-primary btn-block"
          style={{ marginTop: '1rem' }}
          disabled={submitting || !!simError}
          onClick={handleWithdraw}
        >
          {status === 'withdraw' ? 'Deleting…' : 'Delete empty listing'}
        </button>
      ) : needsOptIn ? (
        <button
          className="btn btn-primary btn-block"
          style={{ marginTop: '1rem' }}
          disabled={submitting}
          onClick={handleOptIn}
        >
          {status === 'optin' ? 'Opting in…' : 'Opt in'}
        </button>
      ) : (
        <button
          className="btn btn-primary btn-block"
          style={{ marginTop: '1rem' }}
          disabled={submitting || !optedIn || !!simError}
          onClick={handleWithdraw}
        >
          {status === 'withdraw' ? 'Withdrawing…' : 'Withdraw'}
        </button>
      )}
    </div>
  )
}
