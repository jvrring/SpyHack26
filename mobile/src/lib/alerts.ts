import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { Linking } from 'react-native';
import { checkMessage } from './tradecraft';
import { listContacts } from './vault';

const channelId = 'identity-alerts';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false,
  }),
});

function ensureChannel() {
  return Notifications.setNotificationChannelAsync(channelId, {
    name: 'Identity alerts', importance: AndroidImportance.HIGH,
  });
}

export async function configureAlerts() {
  await ensureChannel();
  const permission = await Notifications.requestPermissionsAsync();
  if (!permission.granted) throw new Error('Allow alerts in Android settings first.');
  await Linking.sendIntent('android.settings.ACTION_NOTIFICATION_LISTENER_SETTINGS');
}

export async function checkNotification(text: string) {
  const verdict = await checkMessage(text, await listContacts(), null);
  if (verdict.status !== 'IMPOSTOR') return;
  await ensureChannel();
  await Notifications.scheduleNotificationAsync({
    content: { title: 'Possible impersonation', body: 'Check the original message before replying.' },
    trigger: { channelId },
  });
}
