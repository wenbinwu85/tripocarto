import {FormControl, FormGroup} from '@angular/forms';
import {describe, expect, it} from 'vitest';
import {
  createDateRangeValidator,
  nonEmptyTrimmedValidator,
  optionalHttpUrlValidator,
  requiredHttpUrlValidator,
} from './form-validators';

describe('form-validators', () => {
  it('rejects empty and whitespace-only values', () => {
    const ctrl = new FormControl('   ', nonEmptyTrimmedValidator);
    expect(ctrl.hasError('required')).toBe(true);
    ctrl.setValue('Tokyo');
    expect(ctrl.valid).toBe(true);
  });

  it('validates required and optional http/https URLs', () => {
    const req = new FormControl('', requiredHttpUrlValidator);
    expect(req.hasError('required')).toBe(true);
    req.setValue('javascript:alert(1)');
    expect(req.hasError('invalidUrl')).toBe(true);
    req.setValue('https://example.com');
    expect(req.valid).toBe(true);

    const opt = new FormControl('   ', optionalHttpUrlValidator);
    expect(opt.valid).toBe(true);
    opt.setValue('ftp://example.com');
    expect(opt.hasError('invalidUrl')).toBe(true);
    opt.setValue('http://example.com/image.png');
    expect(opt.valid).toBe(true);
  });

  it('validates date ranges with custom error keys', () => {
    const group = new FormGroup(
      {
        start: new FormControl('2027-05-10'),
        end: new FormControl('2027-05-05'),
      },
      {validators: createDateRangeValidator('start', 'end', 'rangeInvalid')},
    );
    expect(group.hasError('rangeInvalid')).toBe(true);

    group.patchValue({end: '2027-05-10'});
    expect(group.valid).toBe(true);

    group.patchValue({end: ''});
    expect(group.valid).toBe(true);
  });
});
