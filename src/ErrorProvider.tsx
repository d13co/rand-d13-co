import { createContext, useCallback, useContext, useState, ReactNode } from 'react'
import { ErrorDialog } from './ErrorDialog'
import { toMessage } from './errorUtils'

export interface ShowErrorOptions {
  // Data-loading context. When set, the message is prepended as
  // "Error while loading {context}: {message}".
  context?: string
  // Encoded unsigned transactions, when the error came from a transaction.
  diagnostics?: string
  retry?: () => void
}

interface ActiveError {
  message: string
  diagnostics?: string
  retry?: () => void
}

interface ErrorContextValue {
  showError: (error: unknown, opts?: ShowErrorOptions) => void
  clearError: () => void
}

const ErrorContext = createContext<ErrorContextValue | null>(null)

export function useError(): ErrorContextValue {
  const ctx = useContext(ErrorContext)
  if (!ctx) throw new Error('useError must be used within <ErrorProvider>')
  return ctx
}

export function ErrorProvider({ children }: { children: ReactNode }) {
  const [active, setActive] = useState<ActiveError | null>(null)

  const showError = useCallback((error: unknown, opts?: ShowErrorOptions) => {
    const base = toMessage(error)
    const message = opts?.context ? `Error while loading ${opts.context}: ${base}` : base
    setActive({ message, diagnostics: opts?.diagnostics, retry: opts?.retry })
  }, [])

  const clearError = useCallback(() => setActive(null), [])

  return (
    <ErrorContext.Provider value={{ showError, clearError }}>
      {children}
      {active && (
        <ErrorDialog
          message={active.message}
          diagnostics={active.diagnostics}
          retry={active.retry}
          onClose={clearError}
        />
      )}
    </ErrorContext.Provider>
  )
}
