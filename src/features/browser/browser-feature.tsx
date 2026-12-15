import Ionicons from '@expo/vector-icons/Ionicons'
import * as Clipboard from 'expo-clipboard'
import Constants from 'expo-constants'
import { type Href, useFocusEffect, useRouter } from 'expo-router'
import { type ComponentRef, type ComponentType, type Ref, type RefObject, useCallback, useEffect, useRef, useState } from 'react'
import { Alert, BackHandler, Linking, Modal, Pressable, Share, View } from 'react-native'
import Animated, { FadeInDown, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { captureRef } from 'react-native-view-shot'
import { WebView, type WebViewMessageEvent, type WebViewNavigation, type WebViewProps } from 'react-native-webview'

import {
  forgetConnectedApp,
  logEvent,
  useConnectedApps,
} from '@/features/settings/data-access/app-store'
import { normalizeImageUrl } from '@/features/shell/data-access/token-icons'
import { useTheme } from '@/features/shell/data-access/use-theme'
import { PressableScale } from '@/features/shell/ui/motion'

import { BrowserStartPage, BrowserSuggestions } from './browser-start'
import { BrowserTabs } from './browser-tabs'
import {
  clearBrowserData,
  hostOf,
  newTab,
  originOf,
  recordVisit,
  selectTab,
  setSiteIcon,
  takeWalletHint,
  toggleBookmark,
  updateTab,
  useBrowser,
} from './data-access/browser-store'
import { checkSite, type SiteCheck, siteWarning } from './data-access/site-check'
import { newBridgeToken, walletBridgeScript } from './data-access/wallet-bridge-script'
import { classifyNavigation, WALLET_APPS, type WalletApp } from './data-access/wallet-links'
import { useBrowserWallet } from './use-browser-wallet'
import { Text, TextInput } from '@/features/shell/ui/text'

// react-native-webview ships a class component whose props resolve to never under React 19 types.
const Web = WebView as unknown as ComponentType<WebViewProps & { ref?: Ref<WebView> }>

// Reads the page title and its best non-SVG icon, so tabs, recents and bookmarks show the site's own logo.
const META_SCRIPT = `(function(){
function pick(){var links=[].slice.call(document.querySelectorAll('link[rel~="icon"],link[rel="apple-touch-icon"],link[rel="apple-touch-icon-precomposed"]'));
var best=null,score=-1;links.forEach(function(l){var h=l.getAttribute('href')||'';if(/svg/i.test((l.getAttribute('type')||'')+h))return;
var s=parseInt((l.getAttribute('sizes')||'16').split('x')[0],10)||16;if(/apple-touch/.test(l.rel))s+=200;if(s>score){score=s;best=h}});
return best?new URL(best,location.href).href:location.origin+'/favicon.ico'}
function send(){try{window.ReactNativeWebView.postMessage(JSON.stringify({type:'mintseer-meta',title:document.title||'',icon:pick(),url:location.href,ua:navigator.userAgent}))}catch(e){}}
send();setTimeout(send,1500)})();true;`

// Reports the web engine's version as soon as a page starts, so an outdated one can be pointed out.
const UA_SCRIPT = `try{window.ReactNativeWebView.postMessage(JSON.stringify({type:'mintseer-ua',ua:navigator.userAgent}))}catch(e){};true;`

// Sites built with current CSS (Jupiter and others) render wrongly below this WebView version.
const MIN_ENGINE = 120

// Android hands focus straight back to the first text field right after a blur. Focus events inside this
// window are echoes, not the user.
const FOCUS_ECHO_MS = 600
function focusEchoDeadline() {
  return Date.now() + FOCUS_ECHO_MS
}
function isFocusEcho(deadline: number) {
  return Date.now() < deadline
}

function normalize(input: string): string {
  const text = input.trim()
  if (!text) return ''
  if (/^https?:\/\//i.test(text)) return text
  if (/^[\w-]+(\.[\w-]+)+(:\d+)?(\/.*)?$/.test(text)) return `https://${text}`
  return `https://www.google.com/search?q=${encodeURIComponent(text)}`
}

const CHECK_LOOK: Record<SiteCheck['kind'], { icon: string; color: string; label: string }> = {
  insecure: { color: '#D97706', icon: 'lock-open', label: 'Not secure' },
  lookalike: { color: '#DC2626', icon: 'warning', label: 'Fake site warning' },
  none: { color: '#737373', icon: 'search', label: 'Search' },
  unusual: { color: '#DC2626', icon: 'warning', label: 'Unusual address' },
  unknown: { color: '#737373', icon: 'lock-closed', label: 'Not on the verified list' },
  verified: { color: '#10B981', icon: 'shield-checkmark', label: 'Verified site' },
}

function explainCheck(check: SiteCheck, url: string | null) {
  const host = hostOf(url)
  if (check.kind === 'verified')
    Alert.alert('Verified site', `${host} is the official address of ${check.site.name}.`)
  else if (check.kind === 'lookalike')
    Alert.alert(
      'Fake site warning',
      `${host} looks like ${check.site.name}, but the real address is ${check.site.domains[0]}. Do not connect your wallet or type a recovery phrase here.`,
    )
  else if (check.kind === 'unusual')
    Alert.alert(
      'Unusual address',
      `${host} is written with letters from another alphabet. Fake sites use them to look like real ones. Do not connect a wallet unless you are sure.`,
    )
  else if (check.kind === 'insecure')
    Alert.alert('Not secure', `${host} does not use an encrypted connection. Do not connect a wallet here.`)
  else if (check.kind === 'unknown')
    Alert.alert(
      'Not on the verified list',
      `${host} is not one of the official sites Mintseer knows. That does not make it unsafe, but check the address before you connect a wallet.`,
    )
}

function ProgressBar({ loading, progress }: { loading: boolean; progress: number }) {
  const { tintColor } = useTheme()
  const width = useSharedValue(0)
  const opacity = useSharedValue(0)
  useEffect(() => {
    width.set(withTiming(loading ? Math.max(0.08, progress) : 1, { duration: 220 }))
    opacity.set(withTiming(loading ? 1 : 0, { duration: loading ? 120 : 400 }))
  }, [loading, opacity, progress, width])
  const style = useAnimatedStyle(() => ({ opacity: opacity.get(), width: `${width.get() * 100}%` }))
  return (
    <View className="h-0.5 w-full">
      <Animated.View style={[{ backgroundColor: tintColor, height: 2 }, style]} />
    </View>
  )
}

function ToolbarButton({
  badge,
  disabled,
  icon,
  label,
  onPress,
}: {
  icon: string
  label: string
  onPress: () => void
  disabled?: boolean
  badge?: number
}) {
  const { foregroundColor, mutedColor } = useTheme()
  return (
    <PressableScale
      accessibilityLabel={label}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      className="h-12 flex-1 items-center justify-center"
      disabled={disabled}
      onPress={onPress}
    >
      {badge !== undefined ? (
        <View
          className="h-6 min-w-6 items-center justify-center rounded-md border-2 px-1"
          style={{ borderColor: foregroundColor }}
        >
          <Text className="text-xs font-bold text-foreground">{badge > 99 ? ':)' : badge}</Text>
        </View>
      ) : (
        <Ionicons color={disabled ? `${mutedColor}66` : foregroundColor} name={icon as never} size={22} />
      )}
    </PressableScale>
  )
}

type MenuItem = { icon: string; label: string; onPress: () => void; danger?: boolean }

function MenuSheet({ items, onClose, open }: { open: boolean; onClose: () => void; items: MenuItem[] }) {
  const { foregroundColor } = useTheme()
  const insets = useSafeAreaInsets()
  return (
    <Modal animationType="fade" onRequestClose={onClose} statusBarTranslucent transparent visible={open}>
      <Pressable accessibilityLabel="Close menu" className="flex-1 bg-black/50" onPress={onClose} />
      <Animated.View className="rounded-t-2xl bg-surface px-2 pt-2" entering={FadeInDown.duration(220)}>
        <View className="mb-1 h-1 w-10 self-center rounded-full bg-surface-tertiary" />
        {items.map((item) => (
          <Pressable
            accessibilityRole="button"
            android_ripple={{ color: '#80808033' }}
            className="min-h-13 flex-row items-center gap-4 rounded-xl px-4 py-3.5"
            key={item.label}
            onPress={() => {
              onClose()
              item.onPress()
            }}
          >
            <Ionicons color={item.danger ? '#DC2626' : foregroundColor} name={item.icon as never} size={22} />
            <Text
              className={`text-base ${item.danger ? 'text-fail' : 'text-foreground'}`}
            >
              {item.label}
            </Text>
          </Pressable>
        ))}
        <View style={{ height: insets.bottom + 8 }} />
      </Animated.View>
    </Modal>
  )
}

function errorText(description: string): string {
  if (/NAME_NOT_RESOLVED|ADDRESS_UNREACHABLE/.test(description)) return 'This address does not exist, or it is spelled wrong.'
  if (/INTERNET_DISCONNECTED|NETWORK_CHANGED/.test(description)) return 'Your phone is offline. Connect and try again.'
  if (/CONNECTION_REFUSED|CONNECTION_RESET|CONNECTION_CLOSED/.test(description)) return 'The site refused the connection.'
  if (/TIMED_OUT/.test(description)) return 'The site took too long to answer.'
  if (/CERT|SSL/.test(description)) return "The site's security certificate is not valid. Do not continue."
  return 'Check the address and your connection.'
}

function PageError({ description, onHome, onRetry }: { description: string; onRetry: () => void; onHome: () => void }) {
  const { mutedColor } = useTheme()
  return (
    <View className="absolute inset-0 items-center justify-center gap-4 bg-background px-8">
      <Ionicons color={mutedColor} name="cloud-offline-outline" size={44} />
      <Text className="text-center text-[19px] font-semibold text-foreground">
        This site did not load
      </Text>
      <Text className="text-center text-base leading-6 text-muted">
        {errorText(description)}
      </Text>
      <View className="flex-row gap-3">
        <PressableScale
          accessibilityRole="button"
          className="min-h-12 flex-row items-center gap-2 rounded-full bg-accent px-5"
          onPress={onRetry}
        >
          <Ionicons color="#FFFFFF" name="refresh" size={18} />
          <Text className="text-base font-semibold text-accent-foreground">Try again</Text>
        </PressableScale>
        <PressableScale
          accessibilityRole="button"
          className="min-h-12 flex-row items-center gap-2 rounded-full bg-surface-secondary px-5"
          onPress={onHome}
        >
          <Ionicons color={mutedColor} name="home-outline" size={18} />
          <Text className="text-base font-semibold text-foreground">Start page</Text>
        </PressableScale>
      </View>
    </View>
  )
}

type PageEvents = {
  onNavigation: (state: WebViewNavigation) => void
  onProgress: (progress: number) => void
  onLoadEnd: (url: string, title: string) => void
  onMessage: (event: WebViewMessageEvent) => void
  onShouldStart: (request: { url: string }) => boolean
  onHome: () => void
}

// One page per tab. The address the page opened with is kept fixed: later navigation happens inside the
// WebView, so feeding the live address back in would reload the page. Each page also carries the Mintseer
// wallet, so dApps can connect to the user's wallet app without leaving the browser.
function TabPage({
  initialUrl,
  onLoadEnd,
  onMessage,
  onNavigation,
  onProgress,
  onShouldStart,
  onHome,
  webRef,
}: PageEvents & { initialUrl: string; webRef: RefObject<WebView | null> }) {
  const [source] = useState(() => ({ uri: initialUrl }))
  const [bridge] = useState(() => {
    const token = newBridgeToken()
    return { script: walletBridgeScript(token), token }
  })
  const handleWallet = useBrowserWallet(webRef, bridge.token)
  return (
    <Web
      allowsBackForwardNavigationGestures
      // Injected at page start and again after load, in case the early copy ran before the page existed.
      injectedJavaScript={bridge.script + META_SCRIPT}
      injectedJavaScriptBeforeContentLoaded={bridge.script + UA_SCRIPT}
      onLoadEnd={(e) => onLoadEnd(e.nativeEvent.url, e.nativeEvent.title)}
      onLoadProgress={(e) => onProgress(e.nativeEvent.progress)}
      onMessage={(event) => {
        let data: unknown = null
        try {
          data = JSON.parse(event.nativeEvent.data)
        } catch {
          return
        }
        if (!handleWallet(data, event.nativeEvent.url, event.nativeEvent.title)) onMessage(event)
      }}
      onNavigationStateChange={onNavigation}
      onShouldStartLoadWithRequest={onShouldStart}
      originWhitelist={['*']}
      pullToRefreshEnabled
      ref={webRef}
      renderError={(_domain, _code, description) => (
        <PageError description={description} onHome={onHome} onRetry={() => webRef.current?.reload()} />
      )}
      setSupportMultipleWindows={false}
      source={source}
      style={{ flex: 1 }}
    />
  )
}

// An in-app browser for Solana dApps with tabs, recents, bookmarks and a site check on every address. Pages see
// a "Mintseer" wallet; connecting and signing go to the user's wallet app (Seed Vault on Seeker, Phantom,
// Solflare) through Mobile Wallet Adapter. Wallet buttons that would leave for a download page open the wallet
// app instead. Mintseer never holds a key.
export function BrowserFeature() {
  const insets = useSafeAreaInsets()
  const router = useRouter()
  const { mutedColor, tintColor } = useTheme()
  const { activeId, bookmarks, tabs } = useBrowser()
  const connectedApps = useConnectedApps()
  const tab = tabs.find((t) => t.id === activeId) ?? tabs[0]
  const url = tab.url
  const check = checkSite(url)
  const look = CHECK_LOOK[check.kind]
  const bookmarked = Boolean(url && bookmarks.some((b) => b.origin === originOf(url)))
  const siteConnected = Boolean(url && connectedApps.some((a) => a.origin === originOf(url)))

  const web = useRef<WebView>(null)
  const page = useRef<ComponentRef<typeof View>>(null)
  const inputRef = useRef<ComponentRef<typeof TextInput>>(null)
  const ignoreFocusUntil = useRef(0)
  const dismissInput = () => {
    ignoreFocusUntil.current = focusEchoDeadline()
    inputRef.current?.blur()
    setFocused(false)
  }
  const startEditing = () => {
    setInput(url ?? '')
    setFocused(true)
  }
  const [input, setInput] = useState('')
  const [focused, setFocused] = useState(false)
  const [nav, setNav] = useState({ back: false, forward: false, loading: false })
  const [progress, setProgress] = useState(0)
  const [showTabs, setShowTabs] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  // Modern dApps need a recent web engine; an old Android System WebView draws them with broken colors.
  const [oldEngine, setOldEngine] = useState<number | null>(null)
  const [engineHidden, setEngineHidden] = useState(false)
  useEffect(() => {
    void Constants.getWebViewUserAgentAsync()
      .then((agent) => {
        const version = Number(/Chrome\/(\d+)/.exec(agent ?? '')?.[1])
        if (version && version < MIN_ENGINE) setOldEngine(version)
      })
      .catch(() => undefined)
  }, [])
  const [walletHint, setWalletHint] = useState<string | null>(null)

  const open = (target: string) => {
    const next = normalize(target)
    if (!next) return
    dismissInput()
    if (url && web.current) {
      // Navigating inside the live page keeps the tab's back history.
      web.current.injectJavaScript(`window.location.assign(${JSON.stringify(next)});true;`)
    } else {
      setNav({ back: false, forward: false, loading: true })
      setProgress(0)
    }
    updateTab(tab.id, { icon: url && hostOf(url) === hostOf(next) ? tab.icon : null, title: '', url: next })
    logEvent('browser', 'Opened site', hostOf(next))
  }

  const goHome = () => {
    updateTab(tab.id, { thumb: null, title: '', url: null })
    setNav({ back: false, forward: false, loading: false })
  }

  const captureThumb = async () => {
    if (!url || !page.current) return
    try {
      const thumb = await captureRef(page, { format: 'jpg', quality: 0.5, result: 'tmpfile', width: 360 })
      updateTab(tab.id, { thumb })
    } catch {
      // The card falls back to the site's logo.
    }
  }

  const openTabs = () => {
    dismissInput()
    setShowTabs(true)
    void captureThumb()
  }

  const switchTo = (id: string) => {
    setShowTabs(false)
    if (id === tab.id) return
    selectTab(id)
    setNav({ back: false, forward: false, loading: false })
  }

  const addTab = () => {
    setShowTabs(false)
    newTab()
    setNav({ back: false, forward: false, loading: false })
  }

  const events: PageEvents = {
    onLoadEnd: (pageUrl, title) => {
      setNav((n) => ({ ...n, loading: false }))
      recordVisit(pageUrl, title, tab.icon)
    },
    onMessage: (event) => {
      try {
        const data = JSON.parse(event.nativeEvent.data) as {
          type?: string
          title?: string
          icon?: string
          url?: string
          ua?: string
        }
        const engine = Number(/Chrome\/(\d+)/.exec(data.ua ?? '')?.[1])
        if (engine && engine < MIN_ENGINE && oldEngine !== engine) setOldEngine(engine)
        if (data.type === 'mintseer-wallet-ready') {
          const origin = originOf(event.nativeEvent.url)
          const known = connectedApps.some((a) => a.origin === origin)
          if (!known && /^https:/i.test(origin) && takeWalletHint(origin)) setWalletHint(origin)
          return
        }
        if (data.type !== 'mintseer-meta' || !data.url) return
        const icon = normalizeImageUrl(data.icon)
        updateTab(tab.id, { icon: icon ?? tab.icon, title: data.title || tab.title })
        if (icon) setSiteIcon(data.url, icon, data.title)
      } catch {
        // Pages may post their own messages; only ours are read.
      }
    },
    onNavigation: (s) => {
      setNav({ back: s.canGoBack, forward: s.canGoForward, loading: s.loading })
      if (/^https?:/i.test(s.url)) {
        updateTab(tab.id, { title: s.title && !/^https?:/i.test(s.title) ? s.title : tab.title, url: s.url })
      }
    },
    onHome: () => goHome(),
    onProgress: setProgress,
    onShouldStart: (request) => {
      const action = classifyNavigation(request.url, url)
      if (action.kind === 'load') return true
      if (action.kind === 'block') return false
      if (action.kind === 'wallet-page') {
        if ((request as { isTopFrame?: boolean }).isTopFrame === false) return true
        offerWallet(action.app)
        return false
      }
      if (!/^solana-wallet(-adapter)?:/i.test(action.url)) {
        // Wallet apps and other apps: a page may not open another app without the user saying yes.
        const target = appLabel(action.url)
        Alert.alert(`Open ${target}?`, `${hostOf(url) || 'This page'} wants to open ${target}.`, [
          { style: 'cancel', text: 'Cancel' },
          {
            onPress: () => {
              logEvent('browser', 'Opened a link in another app', action.url.split(/[?#]/)[0].slice(0, 80))
              void Linking.openURL(action.url).catch(() => {
                if (action.fallback)
                  web.current?.injectJavaScript(`window.location.assign(${JSON.stringify(action.fallback)});true;`)
              })
            },
            text: 'Open',
          },
        ])
        return false
      }
      {
        // The web version of Mobile Wallet Adapter. The wallet app shows its own approval; the site is not
        // recorded as connected here, because nothing says the user approved it.
        const origin = url ? new URL(url).origin : 'unknown site'
        const connect = () => {
          logEvent('browser', 'Site asked to connect a wallet', origin)
          void Linking.openURL(action.url).catch(() => undefined)
        }
        const warning = siteWarning(check, hostOf(url))
        if (warning) {
          logEvent('browser', 'Warned before connecting a wallet', origin)
          Alert.alert(
            warning.title,
            warning.body,
            [
              { style: 'cancel', text: 'Do not connect' },
              { onPress: connect, style: 'destructive', text: 'Connect anyway' },
            ],
          )
        } else {
          connect()
        }
        return false
      }
    },
  }

  // A readable name for the app a link opens.
  const appLabel = (target: string) => {
    const wallet = WALLET_APPS.find((w) => w.hosts.some((h) => target.includes(h)) || target.toLowerCase().startsWith(`${w.name.toLowerCase()}:`))
    if (wallet) return wallet.name
    if (/^market:|play.google.com/i.test(target)) return 'Google Play'
    if (/^(tel|sms|mailto):/i.test(target)) return target.split(':')[0].toLowerCase() === 'mailto' ? 'your email app' : 'your phone app'
    const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(target)?.[1]
    return scheme && !/^https?$/i.test(scheme) ? `the ${scheme} app` : 'another app'
  }

  // A dApp sent the user to a wallet's download page because that wallet cannot live inside this browser.
  const offerWallet = (app: WalletApp) => {
    if (!url) return
    logEvent('browser', `Site asked for ${app.name}`, hostOf(url))
    Alert.alert(
      `Use ${app.name} from here`,
      `${app.name} cannot run inside a browser, so ${hostOf(url)} opened its download page. In the site's wallet list, pick Mintseer instead: it opens your wallet app (${app.name}, or Seed Vault on a Seeker) to approve, and you stay on this page.`,
      [
        { style: 'cancel', text: 'Stay here' },
        { onPress: () => void Linking.openURL(`https://${app.hosts[0]}/download`).catch(() => undefined), text: `Get ${app.name}` },
        { onPress: () => void Linking.openURL(app.browse(url)).catch(() => undefined), text: `Open in ${app.name}` },
      ],
    )
  }

  // Android back: close overlays first, then go back in the page, then return to the start page.
  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        if (showTabs) {
          setShowTabs(false)
          return true
        }
        if (nav.back) {
          web.current?.goBack()
          return true
        }
        if (url) {
          updateTab(tab.id, { thumb: null, title: '', url: null })
          setNav({ back: false, forward: false, loading: false })
          return true
        }
        return false
      })
      return () => sub.remove()
    }, [nav.back, showTabs, tab.id, url]),
  )

  const menu: MenuItem[] = [
    { icon: 'add-circle-outline', label: 'New tab', onPress: addTab },
    ...(url
      ? [
          {
            icon: bookmarked ? 'bookmark' : 'bookmark-outline',
            label: bookmarked ? 'Remove bookmark' : 'Add bookmark',
            onPress: () => {
              const added = toggleBookmark(url, tab.title, tab.icon)
              logEvent('browser', added ? 'Bookmarked site' : 'Removed bookmark', hostOf(url))
            },
          },
          { icon: 'share-outline', label: 'Share link', onPress: () => void Share.share({ message: url }) },
          { icon: 'copy-outline', label: 'Copy link', onPress: () => void Clipboard.setStringAsync(url) },
          { icon: look.icon, label: 'Site check', onPress: () => explainCheck(check, url) },
          ...(siteConnected
            ? [
                {
                  icon: 'unlink-outline',
                  label: 'Disconnect wallet from this site',
                  onPress: () => {
                    forgetConnectedApp(originOf(url))
                    logEvent('browser', 'Disconnected wallet from site', hostOf(url))
                    web.current?.reload()
                  },
                },
              ]
            : []),
          {
            icon: 'open-outline',
            label: 'Open in phone browser',
            onPress: () => void Linking.openURL(url).catch(() => undefined),
          },
        ]
      : []),
    { icon: 'link-outline', label: 'Connected apps', onPress: () => router.push('/browser/connected-apps' as Href) },
    {
      danger: true,
      icon: 'trash-outline',
      label: 'Clear tabs and history',
      onPress: () =>
        Alert.alert('Clear browser data?', 'Closes every tab and removes recents and bookmarks from this phone.', [
          { style: 'cancel', text: 'Cancel' },
          {
            onPress: () => {
              clearBrowserData()
              setNav({ back: false, forward: false, loading: false })
              logEvent('browser', 'Cleared browser data')
            },
            style: 'destructive',
            text: 'Clear',
          },
        ]),
    },
  ]

  return (
    <View className="flex-1 bg-background" style={{ paddingTop: insets.top }}>
      <View className="flex-row items-center gap-2 px-3 pb-2 pt-2">
        <View
          className={`min-h-11 flex-1 flex-row items-center rounded-full pl-1 pr-1 ${check.kind === 'lookalike' || check.kind === 'unusual' ? 'border border-red-600 bg-red-500/10' : 'bg-surface'}`}
        >
          <Pressable
            accessibilityLabel={look.label}
            accessibilityRole="button"
            className="h-11 w-10 items-center justify-center"
            disabled={!url}
            onPress={() => explainCheck(check, url)}
          >
            <Ionicons color={focused ? mutedColor : look.color} name={(focused ? 'search' : look.icon) as never} size={18} />
          </Pressable>
          <TextInput
            accessibilityLabel="Address or search"
            autoCapitalize="none"
            autoCorrect={false}
            className="min-h-11 flex-1 text-base text-foreground"
            keyboardType="url"
            onBlur={() => setFocused(false)}
            onChangeText={setInput}
            onFocus={() => {
              if (!isFocusEcho(ignoreFocusUntil.current)) startEditing()
            }}
            onPressIn={() => {
              if (!focused) startEditing()
            }}
            onSubmitEditing={() => open(input)}
            placeholder="Search or type a site address"
            placeholderTextColor={mutedColor}
            ref={inputRef}
            returnKeyType="go"
            selectTextOnFocus
            selectionColor={tintColor}
            value={focused ? input : hostOf(url)}
          />
          {focused && input ? (
            <Pressable
              accessibilityLabel="Clear address"
              accessibilityRole="button"
              className="h-11 w-10 items-center justify-center"
              onPress={() => setInput('')}
            >
              <Ionicons color={mutedColor} name="close-circle" size={20} />
            </Pressable>
          ) : url ? (
            <Pressable
              accessibilityLabel={nav.loading ? 'Stop loading' : 'Reload'}
              accessibilityRole="button"
              className="h-11 w-10 items-center justify-center"
              onPress={() => (nav.loading ? web.current?.stopLoading() : web.current?.reload())}
            >
              <Ionicons color={mutedColor} name={nav.loading ? 'close' : 'refresh'} size={20} />
            </Pressable>
          ) : null}
        </View>
        {focused ? (
          <Pressable
            accessibilityRole="button"
            className="min-h-11 justify-center px-1"
            onPress={dismissInput}
          >
            <Text className="text-base font-medium text-brand">Cancel</Text>
          </Pressable>
        ) : null}
      </View>
      <ProgressBar loading={Boolean(url) && nav.loading} progress={progress} />

      {check.kind === 'lookalike' && !focused ? (
        <Animated.View
          className="mx-3 mb-2 flex-row items-center gap-3 rounded-xl bg-red-700 px-3 py-2.5"
          entering={FadeInDown.duration(220)}
        >
          <Ionicons color="#FFFFFF" name="warning" size={22} />
          <Text className="flex-1 text-sm leading-5 text-white">
            Fake site warning. This is not {check.site.name}. The real address is {check.site.domains[0]}.
          </Text>
          <Pressable
            accessibilityRole="button"
            className="min-h-11 justify-center rounded-xl bg-white px-3"
            onPress={() => open(check.site.url)}
          >
            <Text className="text-sm font-semibold text-red-700">Go there</Text>
          </Pressable>
        </Animated.View>
      ) : null}

      {oldEngine && !engineHidden && !focused ? (
        <Animated.View
          className="mx-3 mb-2 gap-2 rounded-2xl bg-caution/15 px-3 py-2.5"
          entering={FadeInDown.duration(220)}
        >
          <View className="flex-row items-start gap-3">
            <Ionicons color="#FBBF24" name="construct-outline" size={20} />
            <Text className="flex-1 text-sm leading-5 text-foreground">
              Some sites may look wrong. This phone&apos;s web engine (Android System WebView {oldEngine}) is out of date.
            </Text>
          </View>
          <View className="flex-row justify-end gap-2">
            <Pressable accessibilityRole="button" className="min-h-11 justify-center px-3" onPress={() => setEngineHidden(true)}>
              <Text className="text-sm font-medium text-muted">Not now</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              className="min-h-11 justify-center rounded-full bg-accent px-4"
              onPress={() =>
                void Linking.openURL('market://details?id=com.google.android.webview').catch(() =>
                  Linking.openURL('https://play.google.com/store/apps/details?id=com.google.android.webview').catch(() => undefined),
                )
              }
            >
              <Text className="text-sm font-semibold text-accent-foreground">Update it</Text>
            </Pressable>
          </View>
        </Animated.View>
      ) : null}

      <View className="flex-1" collapsable={false} ref={page}>
        {url ? (
          <TabPage {...events} initialUrl={url} key={tab.id} webRef={web} />
        ) : (
          <BrowserStartPage onOpen={open} />
        )}
        {focused ? <BrowserSuggestions onOpen={open} query={input === url ? '' : input} /> : null}
        {walletHint && url && originOf(url) === walletHint && !focused && !siteConnected ? (
          <Animated.View
            className="absolute bottom-3 left-3 right-3 flex-row items-center gap-3 rounded-2xl border border-border bg-surface py-2 pl-3.5 pr-1"
            entering={FadeInDown.duration(240)}
          >
            <Ionicons color={tintColor} name="wallet-outline" size={22} />
            <Text className="flex-1 text-sm leading-5 text-foreground">
              To connect, pick <Text className="text-sm font-semibold text-foreground">Mintseer</Text> in this site&apos;s
              wallet list. You approve every request in your wallet app, or with your phone&apos;s lock for a wallet made in Mintseer.
            </Text>
            <Pressable
              accessibilityRole="button"
              className="min-h-11 justify-center px-3"
              onPress={() => setWalletHint(null)}
            >
              <Text className="text-sm font-semibold text-brand">Got it</Text>
            </Pressable>
          </Animated.View>
        ) : null}
      </View>

      {focused || showTabs ? null : (
        <View className="flex-row items-center border-t border-border px-2">
          <ToolbarButton
            disabled={!nav.back && !url}
            icon="chevron-back"
            label="Back"
            onPress={() => (nav.back ? web.current?.goBack() : goHome())}
          />
          <ToolbarButton
            disabled={!nav.forward}
            icon="chevron-forward"
            label="Forward"
            onPress={() => web.current?.goForward()}
          />
          <ToolbarButton disabled={!url} icon="home-outline" label="Start page" onPress={goHome} />
          <ToolbarButton badge={tabs.length} icon="copy-outline" label={`${tabs.length} tabs`} onPress={openTabs} />
          <ToolbarButton icon="ellipsis-horizontal" label="More" onPress={() => setMenuOpen(true)} />
        </View>
      )}

      {showTabs ? (
        <BrowserTabs onDone={() => setShowTabs(false)} onNewTab={addTab} onSelect={switchTo} topInset={insets.top} />
      ) : null}
      <MenuSheet items={menu} onClose={() => setMenuOpen(false)} open={menuOpen} />
    </View>
  )
}
