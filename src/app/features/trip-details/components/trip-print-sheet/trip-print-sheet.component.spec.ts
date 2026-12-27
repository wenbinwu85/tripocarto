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
  locations: [
    {
      id: 'l1',
      name: 'Tokyo, Japan',
      lat: 35.6762,
      lng: 139.6503,
      order: 0,
      arrivalDate: '2027-04-10',
      departureDate: '2027-04-12',
    },
    {
      id: 'l2',
      name: 'Kyoto, Japan',
      lat: 35.0116,
      lng: 135.7681,
      order: 1,
      arrivalDate: '2027-04-12',
      departureDate: '2027-04-14',
      transportMode: 'train',
    },
  ],
  itinerary: [
    {
      id: 'd1',
      date: '2027-04-10',
      activities: [
        {
          id: 'a1',
          time: '09:00',
          title: 'Senso-ji Temple',
          locationId: 'l1',
        },
      ],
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
    expect(el.textContent).toContain('Day-by-Day Itinerary');
    expect(el.textContent).toContain('Senso-ji Temple');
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
    expect(el.textContent).toContain('预算与开销');
    expect(el.textContent).toContain('证件与预订');
    expect(el.textContent).toContain('行李清单');
    expect(el.textContent).toContain('行程笔记');
    expect(el.textContent).toContain('链接与资源');
  });
});
