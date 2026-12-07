import { BrowserFeature } from '@/features/browser/browser-feature'

// The browser draws its own top inset: its address bar sits right under the status bar.
export default function Browser() {
  return <BrowserFeature />
}
