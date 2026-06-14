import { CopyButton } from './CopyButton'
import { parseErrorHeadline } from './errorUtils'

export function ErrorDialog({
  message,
  diagnostics,
  retry,
  onClose,
}: {
  message: string
  diagnostics?: string
  retry?: () => void
  onClose: () => void
}) {
  const headline = parseErrorHeadline(message)
  // Diagnostics bundle the parsed code + full error + unsigned transactions.
  // Shape matches dualSTAKE: `code=… err=… txns=…`.
  const diagnosticsValue = `code=${headline ?? ''} err=${message} txns=${diagnostics ?? ''}`

  return (
    <div className="error-backdrop" onClick={onClose}>
      <div className="error-modal" onClick={(e) => e.stopPropagation()}>
        <div className="error-modal-header">
          <h2>Something went wrong</h2>
          <button className="modal-close" onClick={onClose} aria-label="Close">×</button>
        </div>

        <div className="error-body">
          {headline && <p className="error-headline">{headline}</p>}
          <p className="error-message">{message}</p>
        </div>

        <div className="error-actions">
          {retry && (
            <button
              className="btn btn-outline"
              onClick={() => {
                onClose()
                retry()
              }}
            >
              ↻ Retry
            </button>
          )}
          <CopyButton value={message} label="Copy error" />
          {diagnostics && <CopyButton value={diagnosticsValue} label="Copy diagnostics" />}
        </div>

        {diagnostics && (
          <details className="error-help">
            <summary>What are diagnostics?</summary>
            <p>
              Diagnostics encode your <strong>unsigned</strong> transactions along with the full error, as received
              from the network. They contain information like your account address and transaction arguments.
            </p>
            <p>Sharing them with us helps investigate your issue faster.</p>
          </details>
        )}

        <p className="error-foot">
          If you need assistance, copy the {diagnostics ? 'diagnostics' : 'error'} and share{' '}
          {diagnostics ? 'them' : 'it'} with us.
        </p>
      </div>
    </div>
  )
}
