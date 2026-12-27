import {TestBed} from '@angular/core/testing';
import {beforeEach, describe, expect, it} from 'vitest';
import {Trip} from '../../../../core/models/trip.model';
import {I18nService} from '../../../../core/services/i18n.service';
import {TripPrintSheetComponent} from './trip-print-sheet.component';

const SAMPLE_TRIP: Trip = {
  id: 'trip-print-1',
  name: 'Kyoto Spring',
  description: 'Temples and tea houses',
  status: 'planned',
  startDate: '2027-04-10',
  endDate: '2027-04-14',
  color: '#d95d39',
  stops: [
    {
      id: 's-tokyo',
      name: 'Tokyo, Japan',
      lat: 35.6762,
      lng: 139.6503,
      stay: {name: 'Shinjuku Granbell Hotel', lat: 35.696, lng: 139.705},
      days: [
        {
          id: 'd1',
          title: 'Asakusa & Shibuya',
          activities: [
            {
              id: 'a1',
              time: '09:00',
              title: 'Senso-ji Temple',
              category: 'sight',
              durationMinutes: 90,
              place: {name: 'Senso-ji', lat: 35.7148, lng: 139.7967},
              documentId: 'doc1',
              notes: 'Arrive early for quiet courtyard.',
            },
          ],
        },
        {id: 'd2', activities: []},
      ],
      ideas: [
        {
          id: 'i1',
          title: 'Nezu Museum',
          category: 'sight',
          durationMinutes: 120,
          notes: 'Bamboo garden courtyard',
        },
      ],
    },
    {
      id: 's-kyoto',
      name: 'Kyoto, Japan',
      lat: 35.0116,
      lng: 135.7681,
      days: [{id: 'd3', activities: []}],
      ideas: [],
    },
  ],
  legs: [
    {
      id: 'leg-1',
      fromStopId: 's-tokyo',
      toStopId: 's-kyoto',
      mode: 'train',
      departureTime: '09:30',
      durationMinutes: 140,
      carrier: 'Shinkansen Nozomi 21',
      documentId: 'doc1',
    },
  ],
  budget: {
    total: 3000,
    currency: 'USD',
    travelers: 2,
    expenses: [
      {
        id: 'e1',
        amount: 8500,
        currency: 'JPY',
        exchangeRate: 0.0065,
        category: 'Food',
        description: 'Ramen Dinner',
        date: '2027-04-10',
      },
    ],
  },
  documents: [
    {
      id: 'doc1',
      type: 'Train',
      title: 'Shinkansen Pass',
      referenceNumber: 'JR-9981',
      fileName: 'ticket.pdf',
      mimeType: 'application/pdf',
      sizeBytes: 2048,
    },
  ],
  packingList: [
    {id: 'p1', name: 'Passport', category: 'Essentials', packed: true},
    {id: 'p2', name: 'Walking Shoes', category: 'Clothing', packed: false},
  ],
  notes: 'Remember JR Pass',
  links: [{id: 'k1', title: 'JR Central', url: 'https://global.jr-central.co.jp'}],
  photos: [],
};

describe('TripPrintSheetComponent', () => {
  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [TripPrintSheetComponent],
    }).compileComponents();
  });

  it('renders all printable dossier sections in English and zh-CN', async () => {
    const i18n = TestBed.inject(I18nService);
    await i18n.setLocale('en');

    const fixture = TestBed.createComponent(TripPrintSheetComponent);
    fixture.componentRef.setInput('trip', SAMPLE_TRIP);
    fixture.componentRef.setInput('parsedNotesHtml', '<p>Remember JR Pass</p>');
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Kyoto Spring');
    expect(el.textContent).toContain('Route & Stops');
    expect(el.textContent).toContain('Shinjuku Granbell Hotel');
    expect(el.textContent).toContain('Shinkansen Nozomi 21');
    expect(el.textContent).toContain('Day-by-Day Itinerary');
    expect(el.textContent).toContain('Day 1');
    expect(el.textContent).toContain('Asakusa & Shibuya');
    expect(el.textContent).toContain('Senso-ji Temple');
    expect(el.textContent).toContain('1h 30m');
    expect(el.textContent).toContain('Sight');
    expect(el.textContent).toContain('Arrive early for quiet courtyard.');
    expect(el.textContent).toContain('Saved Ideas · Tokyo, Japan');
    expect(el.textContent).toContain('Nezu Museum');
    expect(el.textContent).toContain('Budget & Expenses');
    expect(el.textContent).toContain('Ramen Dinner');
    expect(el.textContent).toContain('JR-9981');
    expect(el.textContent).toContain('ticket.pdf');
    expect(el.textContent).toContain('Packing Checklist');
    expect(el.textContent).toContain('Remember JR Pass');
    expect(el.textContent).toContain('JR Central');

    await i18n.setLocale('zh-CN');
    fixture.detectChanges();
    expect(el.textContent).toContain('路线与站点');
    expect(el.textContent).toContain('每日日程');
    expect(el.textContent).toContain('待安排灵感 · Tokyo, Japan');
    expect(el.textContent).toContain('预算与开销');
    expect(el.textContent).toContain('证件与预订');
    expect(el.textContent).toContain('行李清单');
    expect(el.textContent).toContain('行程笔记');
    expect(el.textContent).toContain('链接与资源');
  });

  it('renders 0-day pass-through legs in both stops table and rolled-up transfer cards', async () => {
    const i18n = TestBed.inject(I18nService);
    await i18n.setLocale('en');

    const passThroughTrip: Trip = {
      ...SAMPLE_TRIP,
      id: 'trip-passthrough',
      startDate: '2027-04-10',
      stops: [
        {
          id: 's-tokyo',
          name: 'Tokyo',
          lat: 35.6762,
          lng: 139.6503,
          days: [
            {id: 't1', activities: []},
            {id: 't2', activities: []},
            {id: 't3', activities: []},
            {id: 't4', activities: []},
          ],
          ideas: [],
        },
        {
          id: 's-hakone',
          name: 'Hakone',
          lat: 35.2324,
          lng: 139.1069,
          days: [],
          ideas: [],
        },
        {
          id: 's-kyoto',
          name: 'Kyoto',
          lat: 35.0116,
          lng: 135.7681,
          days: [
            {id: 'k1', activities: []},
            {id: 'k2', activities: []},
            {id: 'k3', activities: []},
            {id: 'k4', activities: []},
          ],
          ideas: [],
        },
        {
          id: 's-nikko',
          name: 'Nikko',
          lat: 36.7198,
          lng: 139.6982,
          days: [],
          ideas: [],
        },
      ],
      legs: [
        {
          id: 'l-tokyo-hakone',
          fromStopId: 's-tokyo',
          toStopId: 's-hakone',
          mode: 'train',
          carrier: 'Odakyu Romancecar',
          durationMinutes: 85,
        },
        {
          id: 'l-hakone-kyoto',
          fromStopId: 's-hakone',
          toStopId: 's-kyoto',
          mode: 'train',
          carrier: 'Shinkansen Hikari',
          durationMinutes: 140,
        },
        {
          id: 'l-kyoto-nikko',
          fromStopId: 's-kyoto',
          toStopId: 's-nikko',
          mode: 'train',
          carrier: 'Tobu Spacia X',
          durationMinutes: 115,
        },
      ],
    };

    const fixture = TestBed.createComponent(TripPrintSheetComponent);
    fixture.componentRef.setInput('trip', passThroughTrip);
    fixture.detectChanges();

    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('Pass-through');
    // All 3 legs (including Hakone 0d and trailing Nikko 0d) appear in print output
    expect(text).toContain('Odakyu Romancecar');
    expect(text).toContain('Shinkansen Hikari');
    expect(text).toContain('Tobu Spacia X');
    // Rolled-up transfer chain on Kyoto Day 5 shows both Tokyo → Hakone and Hakone → Kyoto
    expect(text).toContain('Transfer: Tokyo → Hakone');
    expect(text).toContain('Transfer: Hakone → Kyoto');
  });
});
