import {PackingPresetId} from '../models/trip.model';
import {TranslationKey} from '../i18n/en';

export const TRIP_COLOR_SWATCHES: {hex: string; label: string}[] = [
  {hex: '#2563eb', label: 'Cobalt'},
  {hex: '#d95d39', label: 'Terracotta'},
  {hex: '#0d9488', label: 'Teal'},
  {hex: '#7c3aed', label: 'Violet'},
  {hex: '#d97706', label: 'Amber'},
  {hex: '#e11d48', label: 'Crimson'},
  {hex: '#334155', label: 'Slate'},
];

export const PACKING_PRESET_SPECS: Record<
  Exclude<PackingPresetId, 'none'>,
  {key: TranslationKey; category: string}[]
> = {
  city: [
    {key: 'preset.city.item1', category: 'Clothing'},
    {key: 'preset.city.item2', category: 'Essentials'},
    {key: 'preset.city.item3', category: 'Electronics'},
    {key: 'preset.city.item4', category: 'Clothing'},
    {key: 'preset.city.item5', category: 'Essentials'},
    {key: 'preset.city.item6', category: 'Toiletries'},
  ],
  beach: [
    {key: 'preset.beach.item1', category: 'Clothing'},
    {key: 'preset.beach.item2', category: 'Toiletries'},
    {key: 'preset.beach.item3', category: 'Essentials'},
    {key: 'preset.beach.item4', category: 'Clothing'},
    {key: 'preset.beach.item5', category: 'Essentials'},
    {key: 'preset.beach.item6', category: 'Toiletries'},
  ],
  international: [
    {key: 'preset.international.item1', category: 'Essentials'},
    {key: 'preset.international.item2', category: 'Electronics'},
    {key: 'preset.international.item3', category: 'Essentials'},
    {key: 'preset.international.item4', category: 'Toiletries'},
    {key: 'preset.international.item5', category: 'Essentials'},
    {key: 'preset.international.item6', category: 'Electronics'},
    {key: 'preset.international.item7', category: 'Electronics'},
  ],
};
