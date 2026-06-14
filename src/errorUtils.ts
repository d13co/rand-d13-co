import algosdk from 'algosdk'

export function toMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

// Pull a human-friendly headline out of common algod / contract errors. Returns
// undefined when we have nothing better to say than the raw message.
export function parseErrorHeadline(message: string): string | undefined {
  // Logic assertion carrying a named opcode label, e.g. ... // "ERR:OVERSELL"
  const labelled = /(?:err opcode executed|assert failed)[^]*?opcodes=[^]*?\/\/ "([^"]+)"/m.exec(message)
  if (labelled?.[1]) return labelled[1]

  if (/txn dead: round/.test(message)) return 'Transaction expired — please try again.'

  const balance = /account ([A-Z2-7]{58}) balance (\d+) below min (\d+)/.exec(message)
  if (balance) {
    const need = (Number(balance[3]) - Number(balance[2])) / 1e6
    return `Insufficient ALGO balance — need ~${need.toFixed(6)} more ALGO.`
  }

  if (/overspend|tried to spend/i.test(message)) return 'Insufficient ALGO balance.'
  if (/Network mismatch|invalid .* genesis/.test(message)) {
    return 'Wrong network — make sure your wallet is set to MainNet.'
  }
  return undefined
}

// The minimal shape we need from an algokit transaction group/composer.
interface BuildableGroup {
  buildTransactions(): Promise<{ transactions: algosdk.Transaction[] }>
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = ''
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i])
  return btoa(binary)
}

// Encode a group's UNSIGNED transactions as base64 for copyable diagnostics.
// Format matches the dualSTAKE diagnostics so the same tooling can decode both:
// a single base64 blob of the msgpack-encoded ARRAY of transactions. It is
// always an array, even for a single-transaction group (array of length 1).
// Decode with: msgpackRawDecode(base64Decode(value)) -> Transaction[] encoding data.
// Returns undefined when there are no transactions or building fails.
export async function encodeUnsignedGroup(group: BuildableGroup): Promise<string | undefined> {
  try {
    const { transactions } = await group.buildTransactions()
    if (!transactions?.length) return undefined
    const encoded = algosdk.msgpackRawEncode(transactions.map((t) => t.toEncodingData()))
    return bytesToBase64(encoded)
  } catch {
    return undefined
  }
}
