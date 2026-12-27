import {AbstractControl, ValidationErrors, ValidatorFn} from '@angular/forms';
import {parseLocalDate} from './date.utils';
import {sanitizeHttpUrl} from './sanitize.utils';

export const nonEmptyTrimmedValidator: ValidatorFn = (
  control: AbstractControl,
): ValidationErrors | null => {
  const value = typeof control.value === 'string' ? control.value.trim() : '';
  return value.length > 0 ? null : {required: true};
};

export const requiredHttpUrlValidator: ValidatorFn = (
  control: AbstractControl,
): ValidationErrors | null => {
  const value = typeof control.value === 'string' ? control.value.trim() : '';
  if (!value) return {required: true};
  return sanitizeHttpUrl(value) ? null : {invalidUrl: true};
};

export const optionalHttpUrlValidator: ValidatorFn = (
  control: AbstractControl,
): ValidationErrors | null => {
  const value = typeof control.value === 'string' ? control.value.trim() : '';
  if (!value) return null;
  return sanitizeHttpUrl(value) ? null : {invalidUrl: true};
};

export function createDateRangeValidator(
  startControlName: string,
  endControlName: string,
  errorKey: string,
): ValidatorFn {
  return (group: AbstractControl): ValidationErrors | null => {
    const startRaw = group.get(startControlName)?.value as
      | string
      | null
      | undefined;
    const endRaw = group.get(endControlName)?.value as
      | string
      | null
      | undefined;
    if (!startRaw || !endRaw) return null;
    const start = parseLocalDate(startRaw);
    const end = parseLocalDate(endRaw);
    if (!start || !end) return null;
    return end.getTime() < start.getTime() ? {[errorKey]: true} : null;
  };
}
