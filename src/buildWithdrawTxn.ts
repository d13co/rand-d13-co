import { AlgorandClient } from '@algorandfoundation/algokit-utils'
import algosdk, { TransactionSigner } from 'algosdk'

// Withdrawing a Rand listing = deleting the per-listing sale contract. On delete
// the contract returns the escrowed NFT(s) to the seller and refunds the
// escrow's ALGO (via a close-out).
//
// A standard listing's delete handler enforces TWO things:
//   1. the seller is ALREADY opted into the returned asset(s); and
//   2. `global GroupSize == 1` — the delete must be a SOLO transaction.
//
// These can't be satisfied in one atomic group: a bundled opt-in would make the
// group size 2 and fail (2). So opt-ins must be submitted as a SEPARATE prior
// transaction (see buildOptInGroup), and the delete sent on its own.

// Fee covers the outer app call + the contract's inner transactions (asset
// return + ALGO refund). 4 * minfee is generous headroom; overpayment is offset
// by the refund.
const WITHDRAW_FEE = 4000

// A standalone group that opts the seller into the listing's asset(s). Must be
// submitted and confirmed BEFORE the delete.
export function buildOptInGroup(
  algorand: AlgorandClient,
  sender: string,
  optInAssetIds: bigint[],
  signer: TransactionSigner,
) {
  const group = algorand.newGroup()
  for (const assetId of optInAssetIds) {
    group.addAssetTransfer({
      sender,
      receiver: sender,
      assetId,
      amount: 0n,
      signer,
    })
  }
  return group
}

// The solo delete that reclaims the NFT(s) and refunds the escrow ALGO.
export function buildWithdrawGroup(
  algorand: AlgorandClient,
  sender: string,
  appId: bigint,
  assetIds: bigint[],
  signer: TransactionSigner,
) {
  return algorand.newGroup().addAppCall({
    sender,
    appId,
    onComplete: algosdk.OnApplicationComplete.DeleteApplicationOC,
    assetReferences: assetIds,
    staticFee: (WITHDRAW_FEE).microAlgo(),
    note: 'rand.d13.co',
    signer,
  })
}

// Recursively sum ALGO delivered to `address` across inner txns. The Rand
// delete refunds the escrow via a close-out (amount 0, closeRemainderTo seller),
// so we count both direct payment amounts and close-remainder amounts.
export function findAlgoPayout(
  innerTxns: algosdk.modelsv2.PendingTransactionResponse[] | undefined,
  address: string,
): bigint {
  if (!innerTxns) return 0n
  let total = 0n
  for (const inner of innerTxns) {
    const txn = inner.txn.txn
    if (txn.type === algosdk.TransactionType.pay && txn.payment != null) {
      if (algosdk.encodeAddress(txn.payment.receiver.publicKey) === address) {
        total += txn.payment.amount
      }
      const closeTo = txn.payment.closeRemainderTo
      if (closeTo && algosdk.encodeAddress(closeTo.publicKey) === address) {
        total += inner.closingAmount ?? 0n
      }
    }
    total += findAlgoPayout(inner.innerTxns, address)
  }
  return total
}
