import {BucketList, DEFAULT_CURRENCY, Trip} from '../models/trip.model';
import {AppLocale} from '../i18n/en';

export function createDefaultTrips(locale: AppLocale = 'en'): Trip[] {
  if (locale === 'zh-CN') {
    return [
      {
        id: '1',
        name: '2023 欧洲之行',
        description: '背包穿越西欧经典城市',
        status: 'past',
        startDate: '2023-06-01',
        endDate: '2023-06-30',
        createdAt: '2023-05-01T10:00:00.000Z',
        updatedAt: '2023-07-02T14:30:00.000Z',
        color: '#2563eb',
        locations: [
          {
            id: 'l1',
            name: '伦敦，英国',
            lat: 51.5074,
            lng: -0.1278,
            order: 0,
            countryCode: 'GB',
            countryName: '英国',
          },
          {
            id: 'l2',
            name: '巴黎，法国',
            lat: 48.8566,
            lng: 2.3522,
            order: 1,
            countryCode: 'FR',
            countryName: '法国',
            transportMode: 'train',
          },
          {
            id: 'l3',
            name: '罗马，意大利',
            lat: 41.9028,
            lng: 12.4964,
            order: 2,
            countryCode: 'IT',
            countryName: '意大利',
            transportMode: 'train',
          },
        ],
        notes: '难忘的旅程！罗马的披萨最棒。',
        links: [
          {id: 'link1', title: '欧洲铁路通票', url: 'https://www.eurail.com'},
        ],
        photos: [
          {
            id: 'p1',
            url: 'https://picsum.photos/seed/paris/800/600',
            caption: '埃菲尔铁塔',
          },
        ],
        itinerary: [],
        packingList: [],
        budget: {
          total: 5000,
          expenses: [],
          currency: DEFAULT_CURRENCY,
          travelers: 1,
        },
        documents: [],
      },
      {
        id: '2',
        name: '日本漫游计划',
        description: '探索东京与京都的四季风物',
        status: 'planned',
        startDate: '2027-04-10',
        endDate: '2027-04-24',
        createdAt: '2026-12-01T12:00:00.000Z',
        updatedAt: '2026-12-20T09:15:00.000Z',
        color: '#d95d39',
        locations: [
          {
            id: 'l4',
            name: '东京，日本',
            lat: 35.6762,
            lng: 139.6503,
            order: 0,
            countryCode: 'JP',
            countryName: '日本',
          },
          {
            id: 'l5',
            name: '京都，日本',
            lat: 35.0116,
            lng: 135.7681,
            order: 1,
            countryCode: 'JP',
            countryName: '日本',
            transportMode: 'train',
          },
        ],
        notes: '记得提前预订新干线车票。',
        links: [],
        photos: [],
        itinerary: [],
        packingList: [],
        budget: {
          total: 4000,
          expenses: [],
          currency: DEFAULT_CURRENCY,
          travelers: 1,
        },
        documents: [],
      },
    ];
  }

  return [
    {
      id: '1',
      name: 'Euro Trip 2023',
      description: 'Backpacking across Western Europe',
      status: 'past',
      startDate: '2023-06-01',
      endDate: '2023-06-30',
      createdAt: '2023-05-01T10:00:00.000Z',
      updatedAt: '2023-07-02T14:30:00.000Z',
      color: '#2563eb',
      locations: [
        {
          id: 'l1',
          name: 'London, UK',
          lat: 51.5074,
          lng: -0.1278,
          order: 0,
          countryCode: 'GB',
          countryName: 'United Kingdom',
        },
        {
          id: 'l2',
          name: 'Paris, France',
          lat: 48.8566,
          lng: 2.3522,
          order: 1,
          countryCode: 'FR',
          countryName: 'France',
          transportMode: 'train',
        },
        {
          id: 'l3',
          name: 'Rome, Italy',
          lat: 41.9028,
          lng: 12.4964,
          order: 2,
          countryCode: 'IT',
          countryName: 'Italy',
          transportMode: 'train',
        },
      ],
      notes: 'Amazing trip! Best pizza in Rome.',
      links: [
        {id: 'link1', title: 'Eurail Pass', url: 'https://www.eurail.com'},
      ],
      photos: [
        {
          id: 'p1',
          url: 'https://picsum.photos/seed/paris/800/600',
          caption: 'Eiffel Tower',
        },
      ],
      itinerary: [],
      packingList: [],
      budget: {
        total: 5000,
        expenses: [],
        currency: DEFAULT_CURRENCY,
        travelers: 1,
      },
      documents: [],
    },
    {
      id: '2',
      name: 'Japan Adventure',
      description: 'Exploring Tokyo and Kyoto',
      status: 'planned',
      startDate: '2027-04-10',
      endDate: '2027-04-24',
      createdAt: '2026-12-01T12:00:00.000Z',
      updatedAt: '2026-12-20T09:15:00.000Z',
      color: '#d95d39',
      locations: [
        {
          id: 'l4',
          name: 'Tokyo, Japan',
          lat: 35.6762,
          lng: 139.6503,
          order: 0,
          countryCode: 'JP',
          countryName: 'Japan',
        },
        {
          id: 'l5',
          name: 'Kyoto, Japan',
          lat: 35.0116,
          lng: 135.7681,
          order: 1,
          countryCode: 'JP',
          countryName: 'Japan',
          transportMode: 'train',
        },
      ],
      notes: 'Need to book Shinkansen tickets.',
      links: [],
      photos: [],
      itinerary: [],
      packingList: [],
      budget: {
        total: 4000,
        expenses: [],
        currency: DEFAULT_CURRENCY,
        travelers: 1,
      },
      documents: [],
    },
  ];
}

export function createDefaultBucketLists(
  locale: AppLocale = 'en',
): BucketList[] {
  if (locale === 'zh-CN') {
    return [
      {
        id: 'bl1',
        name: '心愿目的地',
        color: '#d97706',
        items: [
          {
            id: 'b1',
            name: '马丘比丘，秘鲁',
            lat: -13.1631,
            lng: -72.545,
            addedAt: new Date(),
            visited: false,
          },
          {
            id: 'b2',
            name: '圣托里尼，希腊',
            lat: 36.3932,
            lng: 25.4615,
            addedAt: new Date(),
            visited: false,
          },
        ],
      },
      {
        id: 'bl2',
        name: '周末短途游',
        color: '#0d9488',
        items: [
          {
            id: 'b3',
            name: '太浩湖，加州',
            lat: 39.0968,
            lng: -120.0324,
            addedAt: new Date(),
            visited: false,
          },
        ],
      },
    ];
  }

  return [
    {
      id: 'bl1',
      name: 'Dream Destinations',
      color: '#d97706',
      items: [
        {
          id: 'b1',
          name: 'Machu Picchu, Peru',
          lat: -13.1631,
          lng: -72.545,
          addedAt: new Date(),
          visited: false,
        },
        {
          id: 'b2',
          name: 'Santorini, Greece',
          lat: 36.3932,
          lng: 25.4615,
          addedAt: new Date(),
          visited: false,
        },
      ],
    },
    {
      id: 'bl2',
      name: 'Weekend Getaways',
      color: '#0d9488',
      items: [
        {
          id: 'b3',
          name: 'Lake Tahoe, CA',
          lat: 39.0968,
          lng: -120.0324,
          addedAt: new Date(),
          visited: false,
        },
      ],
    },
  ];
}
