import { useQuery } from '@tanstack/react-query'
import { AlgorandClient } from '@algorandfoundation/algokit-utils'
import { makeEmptyTransactionSigner } from 'algosdk'
import { buildWithdrawGroup, findAlgoPayout } from './buildWithdrawTxn'
import { ALGO_DECIMALS } from './constants'

const algorand = AlgorandClient.mainNet().setDefaultValidityWindow(110)

export interface SimulateResult {
  algoRefund: number
}

async function simulate(
  address: string,
  appId: bigint,
  assetIds: bigint[],
): Promise<SimulateResult> {
  const signer = makeEmptyTransactionSigner()
  const group = buildWithdrawGroup(algorand, address, appId, assetIds, signer)

  const simResult = await group.simulate({
    allowUnnamedResources: true,
    allowEmptySignatures: true,
    fixSigners: true,
  })

  const txnResults = simResult.simulateResponse.txnGroups[0]?.txnResults ?? []
  const appCallResult = txnResults[txnResults.length - 1]?.txnResult
  const microAlgo = findAlgoPayout(appCallResult?.innerTxns, address)

  return { algoRefund: Number(microAlgo) / 10 ** ALGO_DECIMALS }
}

// Pre-flight the SOLO delete. Only meaningful once the seller is opted into the
// asset(s) — the delete handler asserts opt-in, so simulating before opt-in
// would always fail. When `canSimulate` is false we skip it and rely on the
// escrow balance for the refund estimate.
export function useSimulate(
  address: string | null,
  appId: bigint,
  assetIds: bigint[],
  canSimulate: boolean,
) {
  const enabled = !!address && canSimulate
  const { data, isFetching, error } = useQuery({
    queryKey: ['rand-sim', address, appId.toString()],
    queryFn: () => simulate(address!, appId, assetIds),
    enabled,
    retry: false,
    staleTime: 30_000,
  })

  return {
    result: data ?? null,
    loading: enabled && isFetching,
    error: enabled ? (error as Error | null) : null,
  }
}
