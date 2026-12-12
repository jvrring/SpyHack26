import { AppRegistry, Platform } from 'react-native';
import { isRunningInExpoGo } from 'expo';

if (Platform.OS === 'android' && !isRunningInExpoGo()) {
  AppRegistry.registerHeadlessTask('TradecraftCheck', () => async ({ text }: { text: string }) => {
    try {
      const { checkNotification } = await import('./alerts');
      await checkNotification(text);
    } catch {
      console.warn('Tradecraft could not complete a local notification check.');
    }
  });
}
