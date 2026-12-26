import {PackingPresetId} from '../models/trip.model';

export const TRIP_COLOR_SWATCHES: {hex: string; label: string}[] = [
  {hex: '#2563eb', label: 'Cobalt'},
  {hex: '#d95d39', label: 'Terracotta'},
  {hex: '#0d9488', label: 'Teal'},
  {hex: '#7c3aed', label: 'Violet'},
  {hex: '#d97706', label: 'Amber'},
  {hex: '#e11d48', label: 'Crimson'},
  {hex: '#334155', label: 'Slate'},
];

export const PACKING_PRESETS: Record<
  Exclude<PackingPresetId, 'none'>,
  {label: string; items: {name: string; category: string}[]}
> = {
  city: {
    label: 'City Break',
    items: [
      {name: 'Comfortable walking shoes', category: 'Clothing'},
      {name: 'Daypack / crossbody bag', category: 'Essentials'},
      {name: 'Phone charger & power bank', category: 'Electronics'},
      {name: 'Weatherproof layer', category: 'Clothing'},
      {name: 'Reusable water bottle', category: 'Essentials'},
      {name: 'Toiletries kit', category: 'Toiletries'},
    ],
  },
  beach: {
    label: 'Beach',
    items: [
      {name: 'Swimwear', category: 'Clothing'},
      {name: 'Reef-safe sunscreen', category: 'Toiletries'},
      {name: 'Sunglasses & sun hat', category: 'Essentials'},
      {name: 'Sandals / flip-flops', category: 'Clothing'},
      {name: 'Quick-dry towel', category: 'Essentials'},
      {name: 'After-sun moisturizer', category: 'Toiletries'},
    ],
  },
  international: {
    label: 'International',
    items: [
      {name: 'Passport & visa copies', category: 'Essentials'},
      {name: 'Universal power adapter', category: 'Electronics'},
      {name: 'Travel insurance details', category: 'Essentials'},
      {name: 'Medications & first-aid pouch', category: 'Toiletries'},
      {name: 'Backup payment card', category: 'Essentials'},
      {name: 'Offline maps & eSIM setup', category: 'Electronics'},
      {name: 'Headphones', category: 'Electronics'},
    ],
  },
};
