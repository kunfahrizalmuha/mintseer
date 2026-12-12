import { friendlyError } from '@/features/shell/data-access/friendly-error'

// Kept for the developer tools screens; the wording comes from the app-wide error translator.
export function formatError(error: unknown) {
  return friendlyError(error)
}
