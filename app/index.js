import { AppRegistry, Platform } from 'react-native';
import { isRunningInExpoGo } from 'expo';
import 'expo-router/entry';

if (Platform.OS === 'android' && !isRunningInExpoGo()) {
  AppRegistry.registerHeadlessTask('TradecraftCheck', () => async ({ text }) => {
    try {
      const { checkNotification } = await import('./lib/alerts');
      await checkNotification(text);
    } catch {
      console.warn('Tradecraft could not complete a local notification check.');
    }
  });
}
