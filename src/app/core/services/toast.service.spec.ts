import {TestBed} from '@angular/core/testing';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {ToastService} from './toast.service';

describe('ToastService', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    TestBed.configureTestingModule({});
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('shows, auto-dismisses after 6s, and increments IDs', () => {
    const service = TestBed.inject(ToastService);
    service.show('Deleted stop', true);
    expect(service.toast()).toEqual({
      id: 1,
      message: 'Deleted stop',
      canUndo: true,
    });

    vi.advanceTimersByTime(5999);
    expect(service.toast()).not.toBeNull();
    vi.advanceTimersByTime(1);
    expect(service.toast()).toBeNull();

    service.show('Saved');
    expect(service.toast()?.id).toBe(2);
    expect(service.toast()?.canUndo).toBe(false);
    service.dismiss();
    expect(service.toast()).toBeNull();
  });
});
