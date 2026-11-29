import { useSyncExternalStore } from 'react';
import { Appearance } from 'react-native';

export function useColorScheme() {
  return useSyncExternalStore(
    (onChange) => {
      const subscription = Appearance.addChangeListener(onChange);
      return () => subscription.remove();
    },
    () => Appearance.getColorScheme() ?? 'light',
    () => 'light',
  );
}
