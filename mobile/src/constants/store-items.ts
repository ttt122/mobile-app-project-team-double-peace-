const catalog = [
  { itemKey: 'plant-set', name: '観葉植物セット', price: 800 },
  { itemKey: 'business-suit', name: 'アバター：ビジネススーツ', price: 1500 },
  { itemKey: 'gold-theme', name: 'ゴールドテーマ', price: 2000 },
  { itemKey: 'dream-office', name: '理想の仕事部屋', price: 3000 },
  { itemKey: 'ergonomic-chair', name: 'エルゴノミクスチェア', price: 5000 },
  { itemKey: 'compact-car', name: 'コンパクトカー', price: 30000 },
  { itemKey: 'virtual-land', name: '仮想世界の土地', price: 50000 },
  { itemKey: 'luxury-home', name: '高級住宅（仮想）', price: 100000 },
] as const;

export const storeItems = Object.freeze(catalog.map((item) => Object.freeze(item)));
export type StoreItem = (typeof storeItems)[number];
export type StoreItemKey = StoreItem['itemKey'];
