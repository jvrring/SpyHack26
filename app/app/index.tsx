import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View, Platform } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { isRunningInExpoGo } from 'expo';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Clipboard from 'expo-clipboard';
import { useShareIntent } from 'expo-share-intent';
import QRCode from 'react-native-qrcode-svg';
import { bonafides, checkMessage, sign, type Contact } from '../lib/tradecraft';
import { listContacts, createPairingPayload, completePairing } from '../lib/vault';

const nativeAndroid = Platform.OS === 'android' && !isRunningInExpoGo();
const tabs = ['Check', 'Sign', 'Pair', 'Call'] as const;
type Tab = typeof tabs[number];

function Action({ title, onPress, selected = false }: { title: string; onPress: () => void; selected?: boolean }) {
  return <Pressable accessibilityRole="button" accessibilityState={{ selected }} onPress={onPress}
    style={({ pressed }) => [styles.button, selected && styles.active, pressed && { opacity: 0.7 }]}>
    <Text style={styles.label}>{title}</Text>
  </Pressable>;
}

export default function Station() {
  const [tab, setTab] = useState<Tab>('Check');
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [selected, setSelected] = useState<Contact>();
  const [text, setText] = useState('');
  const [name, setName] = useState('');
  const [role, setRole] = useState('');
  const [qr, setQr] = useState('');
  const [scanning, setScanning] = useState(false);
  const [permission, requestPermission] = useCameraPermissions();
  const [feedback, setFeedback] = useState('');
  const [now, setNow] = useState(new Date());
  const revision = useRef(0);
  const scanLock = useRef(false);
  const { shareIntent, resetShareIntent } = useShareIntent({ disabled: !nativeAndroid });

  function change(next: Tab, message = '') {
    revision.current++;
    setTab(next);
    setText(message);
    setFeedback('');
    setScanning(false);
    setNow(new Date());
  }

  async function run(operation: () => Promise<string>) {
    const request = ++revision.current;
    setFeedback('Working…');
    try {
      const result = await operation();
      if (request === revision.current) setFeedback(result);
    } catch (error) {
      if (request === revision.current) setFeedback(error instanceof Error ? error.message : 'Try again.');
    }
  }

  useEffect(() => {
    listContacts().then(setContacts).catch(() => setFeedback('Unable to read contacts.'));
  }, []);
  useEffect(() => {
    const incoming = shareIntent.text || shareIntent.webUrl;
    if (incoming) {
      change('Check', incoming);
      resetShareIntent();
    }
  }, [shareIntent]);
  useEffect(() => {
    if (tab !== 'Call') return;
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, [tab]);

  const phrases = tab === 'Call' && selected && bonafides(selected.secret, now);
  return <SafeAreaView style={styles.page}>
    <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
      <Text style={styles.brand}>TRADECRAFT</Text>
      <View style={styles.row}>{tabs.map(item => <Action key={item} title={item} selected={item === tab} onPress={() => change(item)} />)}</View>
      {(tab === 'Sign' || tab === 'Call') && <>
        <Text style={styles.copy}>{contacts.length ? 'Choose a contact' : 'Pair with a contact first.'}</Text>
        {contacts.map(contact => <Action key={JSON.stringify([contact.name, contact.role])} title={`${contact.name} · ${contact.role}`} selected={selected === contact}
          onPress={() => { setSelected(contact); setFeedback(''); }} />)}
      </>}
      {(tab === 'Check' || tab === 'Sign') && <>
        <Text style={styles.label}>Message</Text>
        <TextInput accessibilityLabel="Message" multiline autoCorrect={false} style={[styles.field, { minHeight: 140 }]} value={text}
          onChangeText={value => change(tab, value)} />
      </>}
      {tab === 'Check' && <>
        <Text style={styles.copy}>Valid signatures stay offline. Otherwise Check sends the message and contact names and roles to the analysis server.</Text>
        <View style={styles.row}>
          <Action title="Paste" onPress={() => run(async () => {
            const request = revision.current;
            const pasted = await Clipboard.getStringAsync();
            if (request === revision.current && pasted.trim()) setText(pasted);
            return pasted.trim() ? '' : 'Nothing pasted.';
          })} />
          <Action title="Check message" selected onPress={() => run(async () => {
            if (!text.trim()) return 'Paste a message first.';
            const verdict = await checkMessage(text, await listContacts());
            if (verdict.status === 'VERIFIED') return `VERIFIED · ${verdict.signer.name} (${verdict.mode})`;
            if (verdict.status === 'UNCHECKED') return 'Not verified.';
            return `${verdict.status} · ${verdict.analysis.explanation}`;
          })} />
        </View>
      </>}
      {tab === 'Sign' && selected && <>
        <Text style={styles.copy}>Use a visible code if the channel removes invisible ink.</Text>
        {(['ink', 'code'] as const).map(mode => <Action key={mode} title={`Sign & copy · ${mode}`} onPress={() => run(async () => {
          await Clipboard.setStringAsync(sign(text, selected.secret, mode));
          return `Copied for ${selected.name}.`;
        })} />)}
      </>}
      {tab === 'Pair' && <>
        <Text style={styles.copy}>Meet in person. Show your QR, then scan theirs. Both phones must scan.</Text>
        <Text style={styles.label}>Your name</Text>
        <TextInput accessibilityLabel="Your name" style={styles.field} value={name} onChangeText={value => { setName(value); setQr(''); }} />
        <Text style={styles.label}>Your role (e.g. sister)</Text>
        <TextInput accessibilityLabel="Your role" style={styles.field} value={role} onChangeText={value => { setRole(value); setQr(''); }} />
        <Action title="Show my QR" onPress={() => run(async () => { setQr(await createPairingPayload(name.trim(), role.trim())); return ''; })} />
        {qr && <View style={styles.qr}><QRCode value={qr} size={200} quietZone={16} /></View>}
        <Action title={scanning ? 'Cancel scan' : 'Scan their QR'} onPress={() => run(async () => {
          if (!scanning && !permission?.granted && !(await requestPermission()).granted) return 'Enable camera access to scan.';
          scanLock.current = false;
          setScanning(!scanning);
          return '';
        })} />
        {scanning && <CameraView style={{ height: 260 }} barcodeScannerSettings={{ barcodeTypes: ['qr'] }} onBarcodeScanned={({ data }) => {
          if (scanLock.current) return;
          scanLock.current = true;
          setScanning(false);
          run(async () => {
            const contact = await completePairing(data);
            setContacts(await listContacts());
            setSelected(undefined);
            return `Paired with ${contact.name}.`;
          });
        }} />}
      </>}
      {phrases && <>
        <Text style={styles.copy}>Ask the caller</Text><Text style={styles.label}>{phrases.challenge}</Text>
        <Text style={styles.copy}>Listen for</Text><Text style={styles.label}>{phrases.countersign}</Text>
        <Text style={styles.copy}>Changes on the hour. Don’t read the answer aloud.</Text>
      </>}
      <Text accessibilityLiveRegion="polite" style={styles.label}>{feedback}</Text>
      {nativeAndroid && tab === 'Check' && <>
        <Text style={styles.copy}>Optional: grant notification access to check WhatsApp and SMS identity claims locally. Revoke access in Android settings to stop.</Text>
        <Action title="Notification settings" onPress={() => run(async () => { await (await import('../lib/alerts')).configureAlerts(); return ''; })} />
      </>}
    </ScrollView>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#131313' },
  body: { padding: 20, gap: 14, maxWidth: 620, width: '100%', alignSelf: 'center' },
  brand: { fontSize: 26, letterSpacing: 3, fontWeight: '800', color: '#ff7669' },
  label: { color: '#fff8ec', fontWeight: '600', fontSize: 16 },
  copy: { color: '#cdc8bf', fontSize: 16, lineHeight: 23 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  button: { minHeight: 48, justifyContent: 'center', alignItems: 'center', padding: 12, backgroundColor: '#353535', borderRadius: 6 },
  active: { backgroundColor: '#ab3029' },
  field: { padding: 12, borderColor: '#89847e', borderWidth: 1, borderRadius: 6, color: '#fff8ec', fontSize: 17, textAlignVertical: 'top' },
  qr: { alignSelf: 'center', backgroundColor: 'white' },
});
