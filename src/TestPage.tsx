import { useWallet } from '@txnlab/use-wallet-react'
import { WalletButton } from '@txnlab/use-wallet-ui-react'
import { AlgorandClient } from '@algorandfoundation/algokit-utils'
import { makeEmptyTransactionSigner } from 'algosdk'
import { useError } from './ErrorProvider'
import { buildWithdrawGroup } from './buildWithdrawTxn'
import { encodeUnsignedGroup } from './errorUtils'
import { INDEXER_BASE } from './constants'

const algorand = AlgorandClient.mainNet().setDefaultValidityWindow(110)

// A real on-chain listing used only to build sample unsigned transactions for
// the diagnostics demo. Nothing is ever submitted from this page.
const SAMPLE_ADDR = 'Z6GPXM362Y4VHVH4ZM5ZXPBHTWBTIKIZCQCOUSXJOO7HU3ILPR7THG7MDI'
const SAMPLE_APP = 2612076281n
const SAMPLE_ASSET = 464777460n

export function TestPage() {
  const { activeAccount } = useWallet()
  const { showError } = useError()
  const sender = activeAccount?.address ?? SAMPLE_ADDR

  // --- Data-loading errors (context is prepended to the message) ---

  function triggerSimulatedDataError() {
    showError(new Error('Indexer request failed (503 Service Unavailable)'), {
      context: 'your listings',
      retry: triggerSimulatedDataError,
    })
  }

  async function triggerRealDataError() {
    // A genuinely failing fetch, surfaced exactly like the real data hooks do.
    try {
      const res = await fetch(`${INDEXER_BASE}/v2/accounts/not-a-real-address/created-applications`)
      if (!res.ok) throw new Error(`Indexer error ${res.status}`)
      await res.json()
    } catch (e) {
      showError(e, { context: 'your asset holdings', retry: triggerRealDataError })
    }
  }

  // --- Transaction errors ---

  async function triggerTxnErrorWithDiagnostics() {
    // Build a real (unsigned) withdrawal group so diagnostics carry actual txns.
    const diagnostics = await encodeUnsignedGroup(
      buildWithdrawGroup(algorand, sender, SAMPLE_APP, [SAMPLE_ASSET], makeEmptyTransactionSigner()),
    )
    showError(
      new Error(
        'logic eval error: assert failed pc=453. Details: app=2612076281, opcodes=global ZeroAddress; assert // "ERR:TEST"',
      ),
      { diagnostics, retry: triggerTxnErrorWithDiagnostics },
    )
  }

  function triggerTxnErrorNoDiagnostics() {
    showError(new Error('Wallet rejected the transaction signing request.'), {
      retry: triggerTxnErrorNoDiagnostics,
    })
  }

  return (
    <div className="app">
      <header className="header">
        <h1>Error Dialog Test</h1>
        <WalletButton />
      </header>

      <main className="main">
        <div className="card intro">
          <p>Trigger the global error dialog from data-loading and transaction failures.</p>
          <p className="card-note">
            Simulation errors are intentionally <strong>not</strong> routed here — those render inline on the
            listing card instead.
          </p>
        </div>

        <div className="card">
          <h2>Data-loading errors</h2>
          <p className="card-note">The context is prepended, e.g. “Error while loading your listings: …”.</p>
          <div className="test-buttons">
            <button className="btn btn-outline" onClick={triggerSimulatedDataError}>Simulated data error</button>
            <button className="btn btn-outline" onClick={triggerRealDataError}>Real fetch failure</button>
          </div>
        </div>

        <div className="card">
          <h2>Transaction errors</h2>
          <p className="card-note">The first builds real unsigned transactions, so it includes copyable diagnostics.</p>
          <div className="test-buttons">
            <button className="btn btn-primary" onClick={triggerTxnErrorWithDiagnostics}>Txn error + diagnostics</button>
            <button className="btn btn-outline" onClick={triggerTxnErrorNoDiagnostics}>Txn error, no diagnostics</button>
          </div>
        </div>

        <a className="txid" href="#">← Back to the app</a>
      </main>
    </div>
  )
}
