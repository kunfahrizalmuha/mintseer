import Ionicons from '@expo/vector-icons/Ionicons'
import * as Haptics from 'expo-haptics'
import { usePreventScreenCapture } from 'expo-screen-capture'
import { type Href, useRouter } from 'expo-router'
import { Button } from 'heroui-native/button'
import { useState } from 'react'
import { ActivityIndicator, ScrollView, View } from 'react-native'

import { ScanUiAddress } from '@/features/scan/ui/scan-ui-section'
import { MONO, NUMERIC } from '@/features/scan/ui/scan-ui-tokens'
import { logEvent, profilesStore, upsertProfile, useProfiles } from '@/features/settings/data-access/app-store'
import { describeError } from '@/features/shell/data-access/friendly-error'
import { useTheme } from '@/features/shell/data-access/use-theme'
import { Text, TextInput } from '@/features/shell/ui/text'

import { isValidPhrase, newPhrase, normalizePhrase, revealPhrase, saveLocalWallet } from './data-access/local-wallet'

// Create, import and back up wallets whose key lives on this phone. There is no limit on how many.

function Point({ icon, text }: { icon: React.ComponentProps<typeof Ionicons>['name']; text: string }) {
  const { tintColor } = useTheme()
  return (
    <View className="flex-row gap-3">
      <Ionicons color={tintColor} name={icon} size={20} style={{ marginTop: 2 }} />
      <Text className="flex-1 text-base leading-6 text-foreground">{text}</Text>
    </View>
  )
}

function Warning({ text }: { text: string }) {
  const { isLight } = useTheme()
  return (
    <View className="flex-row gap-3 rounded-3xl bg-fail/10 p-4">
      <Ionicons color={isLight ? '#B91C1C' : '#F87171'} name="alert-circle" size={20} style={{ marginTop: 1 }} />
      <Text className="flex-1 text-sm leading-5 text-foreground">{text}</Text>
    </View>
  )
}

function ErrorLine({ text }: { text: string | null }) {
  return text ? (
    <Text accessibilityLiveRegion="polite" className="text-sm leading-5 text-fail">
      {text}
    </Text>
  ) : null
}

// The recovery words, numbered, in two columns.
function WordGrid({ words }: { words: string[] }) {
  const half = Math.ceil(words.length / 2)
  const column = (from: number) => (
    <View className="flex-1 gap-2">
      {words.slice(from, from + half).map((word, i) => (
        <View className="min-h-12 flex-row items-center gap-3 rounded-2xl bg-background px-4" key={from + i}>
          <Text className="w-6 text-sm text-muted" style={NUMERIC}>
            {from + i + 1}
          </Text>
          <Text className="text-base font-semibold text-foreground" style={MONO}>
            {word}
          </Text>
        </View>
      ))}
    </View>
  )
  return (
    <View
      accessibilityLabel={words.map((w, i) => `${i + 1} ${w}`).join(', ')}
      className="flex-row gap-3 rounded-3xl bg-surface p-3"
    >
      {column(0)}
      {column(half)}
    </View>
  )
}

// While recovery words are on screen, Android blocks screenshots, screen recording and the preview in the recent
// apps list. Mounted only for that time.
function NoScreenshots() {
  usePreventScreenCapture('mintseer-recovery-words')
  return null
}

// The next free default name: one past the highest "Mintseer wallet N", so names never repeat after a removal.
function nextLabel(items: { label: string }[]) {
  const numbers = items.map((p) => Number(/^Mintseer wallet (\d+)$/.exec(p.label)?.[1] ?? 0))
  return `Mintseer wallet ${Math.max(0, ...numbers) + 1}`
}

// Saving derives the key from the words (a deliberate, slow step), so it runs after the screen shows its spinner.
// A wallet that is already in the list (imported again) keeps its name unless a new one was typed.
async function saveAndSelect(phrase: string, typed: string, fallback: string, how: 'created' | 'imported') {
  await new Promise((r) => setTimeout(r, 50))
  const address = await saveLocalWallet(phrase)
  const existing = profilesStore.get().items.find((p) => p.address === address)
  upsertProfile({ address, kind: 'local', label: typed.trim() || existing?.label || fallback }, true)
  logEvent(
    'wallet',
    how === 'created' ? 'Wallet created on this phone' : 'Wallet imported on this phone',
    `${address.slice(0, 4)}...${address.slice(-4)}`,
  )
  return address
}

function Ready({ address, title }: { address: string; title: string }) {
  const router = useRouter()
  const { isLight } = useTheme()
  return (
    <ScrollView className="flex-1 bg-background" contentContainerClassName="gap-6 px-5 pt-6 pb-12">
      <View className="items-center gap-3 rounded-3xl bg-pass/10 px-5 py-6">
        <Ionicons color={isLight ? '#047857' : '#34D399'} name="checkmark-circle" size={56} />
        <Text className="text-center text-[23px] font-semibold text-foreground">{title}</Text>
        <Text className="text-center text-sm leading-5 text-muted">
          It is now the wallet on your Wallet tab. Every payment, swap or send asks for your phone&apos;s lock first.
        </Text>
        <ScanUiAddress address={address} align="center" label="Copy wallet address" />
      </View>
      <Button onPress={() => router.replace('/wallet/deposit' as Href)} size="lg">
        Add money
      </Button>
      <Button onPress={() => router.navigate('/wallet' as Href)} size="lg" variant="secondary">
        Go to wallet
      </Button>
    </ScrollView>
  )
}

export function CreateWalletFeature() {
  const router = useRouter()
  const { items } = useProfiles()
  const { mutedColor, tintColor } = useTheme()
  const [step, setStep] = useState<'intro' | 'words' | 'check' | 'saving' | 'done'>('intro')
  const [label, setLabel] = useState('')
  const [phrase, setPhrase] = useState('')
  const [ask, setAsk] = useState<[number, number]>([0, 0])
  const [answers, setAnswers] = useState(['', ''])
  const [error, setError] = useState<string | null>(null)
  const [address, setAddress] = useState('')
  const words = phrase ? phrase.split(' ') : []
  const name = label.trim() || nextLabel(items)

  if (step === 'done') return <Ready address={address} title="Your wallet is ready" />

  if (step === 'saving') {
    return (
      <View className="flex-1 items-center justify-center gap-4 bg-background px-6">
        <ActivityIndicator color={tintColor} size="large" />
        <Text className="text-center text-base text-muted">Locking your wallet on this phone...</Text>
      </View>
    )
  }

  if (step === 'intro') {
    return (
      <ScrollView
        className="flex-1 bg-background"
        contentContainerClassName="gap-6 px-5 pt-4 pb-12"
        keyboardShouldPersistTaps="handled"
      >
        <Text className="text-base leading-6 text-muted">
          A new Solana wallet that lives in Mintseer, so you can pay, swap and send without another wallet app.
        </Text>
        <View className="gap-4 rounded-3xl bg-surface p-5">
          <Point
            icon="phone-portrait-outline"
            text="The key is made and kept on this phone, encrypted by Android. Mintseer has no copy and no server ever sees it."
          />
          <Point
            icon="finger-print-outline"
            text="Every payment, swap or send asks for your phone's lock: fingerprint, face or PIN."
          />
          <Point
            icon="document-text-outline"
            text="You get 12 recovery words. Write them on paper. They are the only way back in if you lose this phone."
          />
        </View>
        <View className="gap-2">
          <Text className="text-sm font-medium text-foreground">Name (optional)</Text>
          <TextInput
            accessibilityLabel="Wallet name"
            className="min-h-12 rounded-2xl bg-surface px-4 text-base text-foreground"
            maxLength={32}
            onChangeText={setLabel}
            placeholder={name}
            placeholderTextColor={mutedColor}
            selectionColor={tintColor}
            value={label}
          />
        </View>
        <Button
          onPress={() => {
            setPhrase(newPhrase())
            setStep('words')
          }}
          size="lg"
        >
          Create wallet
        </Button>
        <Text
          className="min-h-12 py-3 text-center text-sm text-brand"
          onPress={() => router.replace('/wallet/import' as Href)}
        >
          I already have recovery words
        </Text>
      </ScrollView>
    )
  }

  if (step === 'words') {
    return (
      <ScrollView className="flex-1 bg-background" contentContainerClassName="gap-5 px-5 pt-4 pb-12">
        <Text className="text-base leading-6 text-muted">
          Write these 12 words on paper, in this order, and keep it somewhere safe.
        </Text>
        <NoScreenshots />
        <WordGrid words={words} />
        <Warning text="Anyone with these words can take everything in this wallet. Never type them into a website, a chat or a form, and never share a photo or screenshot of them. Mintseer will never ask for them." />
        <Button
          onPress={() => {
            const a = Math.floor(Math.random() * 12)
            let b = Math.floor(Math.random() * 11)
            if (b >= a) b += 1
            setAsk(a < b ? [a, b] : [b, a])
            setAnswers(['', ''])
            setError(null)
            setStep('check')
          }}
          size="lg"
        >
          I wrote them down
        </Button>
      </ScrollView>
    )
  }

  // step === 'check': two words, read back from the paper.
  const confirm = async () => {
    const ok = ask.every((pos, i) => answers[i].trim().toLowerCase() === words[pos])
    if (!ok) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => undefined)
      return setError('Those words do not match. Look at your paper again, or go back to the list.')
    }
    setStep('saving')
    try {
      const saved = await saveAndSelect(phrase, label, name, 'created')
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined)
      setAddress(saved)
      setPhrase('')
      setStep('done')
    } catch (e) {
      setError(describeError(e, 'The wallet could not be saved on this phone. Try again.').message)
      setStep('check')
    }
  }
  return (
    <ScrollView
      className="flex-1 bg-background"
      contentContainerClassName="gap-5 px-5 pt-4 pb-12"
      keyboardShouldPersistTaps="handled"
    >
      <Text className="text-base leading-6 text-muted">Check your paper: type these two words.</Text>
      {ask.map((pos, i) => (
        <View className="gap-2" key={pos}>
          <Text className="text-sm font-medium text-foreground">Word {pos + 1}</Text>
          <TextInput
            accessibilityLabel={`Word number ${pos + 1}`}
            autoCapitalize="none"
            autoCorrect={false}
            className="min-h-12 rounded-2xl bg-surface px-4 text-base text-foreground"
            onChangeText={(v) => setAnswers((prev) => prev.map((x, j) => (j === i ? v : x)))}
            selectionColor={tintColor}
            spellCheck={false}
            style={MONO}
            value={answers[i]}
          />
        </View>
      ))}
      <ErrorLine text={error} />
      <Button isDisabled={!answers[0].trim() || !answers[1].trim()} onPress={() => void confirm()} size="lg">
        Confirm and save
      </Button>
      <Button onPress={() => setStep('words')} size="lg" variant="tertiary">
        Show the words again
      </Button>
    </ScrollView>
  )
}

export function ImportWalletFeature() {
  const { items } = useProfiles()
  const { mutedColor, tintColor } = useTheme()
  const [text, setText] = useState('')
  const [label, setLabel] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [address, setAddress] = useState('')
  const count = normalizePhrase(text) ? normalizePhrase(text).split(' ').length : 0

  if (address) return <Ready address={address} title="Your wallet is on this phone" />

  const importNow = async () => {
    if (!isValidPhrase(text)) {
      return setError(
        'These are not valid recovery words. Check the spelling and the order: 12 or 24 words, with spaces between them.',
      )
    }
    setBusy(true)
    setError(null)
    try {
      const saved = await saveAndSelect(text, label, nextLabel(items), 'imported')
      setText('')
      setAddress(saved)
    } catch (e) {
      setError(describeError(e, 'The wallet could not be saved on this phone. Try again.').message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <ScrollView
      className="flex-1 bg-background"
      contentContainerClassName="gap-5 px-5 pt-4 pb-12"
      keyboardShouldPersistTaps="handled"
    >
      <Text className="text-base leading-6 text-muted">
        Type the 12 or 24 recovery words of a Solana wallet, in order. The same words work in Phantom, Solflare and
        Backpack, so you get the same wallet here.
      </Text>
      <NoScreenshots />
      <TextInput
        accessibilityLabel="Recovery words"
        autoCapitalize="none"
        autoCorrect={false}
        className="min-h-32 rounded-2xl bg-surface px-4 py-3 text-base text-foreground"
        multiline
        onChangeText={(v) => {
          setText(v)
          setError(null)
        }}
        placeholder="word word word ..."
        placeholderTextColor={mutedColor}
        selectionColor={tintColor}
        spellCheck={false}
        style={MONO}
        textAlignVertical="top"
        value={text}
      />
      <Text className="text-sm text-muted" style={NUMERIC}>
        {count} {count === 1 ? 'word' : 'words'}
      </Text>
      <View className="gap-2">
        <Text className="text-sm font-medium text-foreground">Name (optional)</Text>
        <TextInput
          accessibilityLabel="Wallet name"
          className="min-h-12 rounded-2xl bg-surface px-4 text-base text-foreground"
          maxLength={32}
          onChangeText={setLabel}
          placeholder={nextLabel(items)}
          placeholderTextColor={mutedColor}
          selectionColor={tintColor}
          value={label}
        />
      </View>
      <Warning text="Only type your recovery words here, in Mintseer, on your own phone. Never into a website, a chat or a form." />
      <ErrorLine text={error} />
      <Button isDisabled={busy || (count !== 12 && count !== 24)} onPress={() => void importNow()} size="lg">
        {busy ? 'Locking your wallet on this phone...' : 'Import wallet'}
      </Button>
    </ScrollView>
  )
}

export function BackupWalletFeature({ address }: { address: string }) {
  const { items } = useProfiles()
  const profile = items.find((p) => p.address === address && p.kind === 'local')
  const [words, setWords] = useState<string[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  if (!profile) {
    return (
      <View className="flex-1 bg-background p-5">
        <Text className="text-base leading-6 text-foreground">
          This wallet was not created in Mintseer, so its recovery words are in your wallet app, not here.
        </Text>
      </View>
    )
  }

  return (
    <ScrollView className="flex-1 bg-background" contentContainerClassName="gap-5 px-5 pt-4 pb-12">
      <Text className="text-base leading-6 text-muted">
        The recovery words of {profile.label}. Your phone&apos;s lock is asked first.
      </Text>
      <ScanUiAddress address={profile.address} label="Copy wallet address" />
      <Warning text="Anyone with these words can take everything in this wallet. Make sure nobody is looking, and never share a photo or screenshot of them." />
      {words ? (
        <>
          <NoScreenshots />
          <WordGrid words={words} />
          <Button onPress={() => setWords(null)} size="lg" variant="secondary">
            Hide the words
          </Button>
        </>
      ) : (
        <Button
          onPress={async () => {
            setError(null)
            try {
              setWords((await revealPhrase(profile.address)).split(' '))
              logEvent('wallet', 'Recovery words shown', profile.label)
            } catch (e) {
              setError(describeError(e, 'The words could not be shown.').message)
            }
          }}
          size="lg"
        >
          Show recovery words
        </Button>
      )}
      <ErrorLine text={error} />
    </ScrollView>
  )
}
