import { useEffect } from 'react';
import { Platform } from 'react-native';
import { isRunningInExpoGo } from 'expo';
import { useShareIntent } from 'expo-share-intent';

export function useSharedMessage(prefillCheck: (text: string) => void) {
  const { shareIntent, resetShareIntent } = useShareIntent({
    disabled: Platform.OS !== 'android' || isRunningInExpoGo(),
  });
  useEffect(() => {
    const text = shareIntent.text || shareIntent.webUrl;
    if (text) {
      prefillCheck(text);
      resetShareIntent();
    }
  }, [shareIntent, prefillCheck, resetShareIntent]);
}
