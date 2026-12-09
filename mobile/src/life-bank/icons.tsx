import { SymbolView } from 'expo-symbols';
import type { ComponentProps } from 'react';

import { palette } from './theme';

const icons = {
  bank: { ios: 'building.columns', android: 'account_balance', web: 'account_balance' },
  card: { ios: 'creditcard', android: 'credit_card', web: 'credit_card' },
  book: { ios: 'book.closed', android: 'book_2', web: 'book_2' },
  quests: { ios: 'checklist', android: 'checklist', web: 'checklist' },
  history: { ios: 'list.bullet.rectangle', android: 'receipt_long', web: 'receipt_long' },
  skills: { ios: 'point.3.connected.trianglepath.dotted', android: 'account_tree', web: 'account_tree' },
  store: { ios: 'bag', android: 'shopping_bag', web: 'shopping_bag' },
  stocks: { ios: 'chart.line.uptrend.xyaxis', android: 'show_chart', web: 'show_chart' },
  settings: { ios: 'gearshape', android: 'settings', web: 'settings' },
  account: { ios: 'person.crop.circle', android: 'account_circle', web: 'account_circle' },
  menu: { ios: 'line.3.horizontal', android: 'menu', web: 'menu' },
  eye: { ios: 'eye', android: 'visibility', web: 'visibility' },
  eyeOff: { ios: 'eye.slash', android: 'visibility_off', web: 'visibility_off' },
  arrow: { ios: 'arrow.right', android: 'arrow_forward', web: 'arrow_forward' },
  chevron: { ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' },
  check: { ios: 'checkmark', android: 'check', web: 'check' },
  close: { ios: 'xmark', android: 'close', web: 'close' },
  clock: { ios: 'clock', android: 'schedule', web: 'schedule' },
  refresh: { ios: 'arrow.clockwise', android: 'refresh', web: 'refresh' },
  deposit: { ios: 'plus.circle.fill', android: 'add_circle', web: 'add_circle' },
  withdraw: { ios: 'minus.circle.fill', android: 'remove_circle', web: 'remove_circle' },
  run: { ios: 'figure.run', android: 'directions_run', web: 'directions_run' },
  search: { ios: 'magnifyingglass', android: 'search', web: 'search' },
  leaf: { ios: 'leaf', android: 'eco', web: 'eco' },
  shirt: { ios: 'tshirt', android: 'checkroom', web: 'checkroom' },
  star: { ios: 'sparkles', android: 'auto_awesome', web: 'auto_awesome' },
  desk: { ios: 'desktopcomputer', android: 'desk', web: 'desk' },
  chair: { ios: 'chair.lounge', android: 'chair', web: 'chair' },
  car: { ios: 'car', android: 'directions_car', web: 'directions_car' },
  land: { ios: 'map', android: 'map', web: 'map' },
  home: { ios: 'house', android: 'home', web: 'home' },
} as const satisfies Record<string, ComponentProps<typeof SymbolView>['name']>;

export type IconName = keyof typeof icons;

export function Icon({ name, size = 20, color = palette.ink }: { name: IconName; size?: number; color?: string }) {
  return <SymbolView accessible={false} name={icons[name]} size={size} tintColor={color} />;
}
