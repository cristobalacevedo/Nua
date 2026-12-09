import { describe, it, expect } from 'vitest';
import { validateRUT, formatRUT, cleanRUT, getRUTBody, getRUTDigit } from './RUTValidator';

describe('RF03 RUTValidator', () => {
  describe('validateRUT', () => {
    it('should return true for valid RUTs', () => {
      expect(validateRUT('12.345.678-5')).toBe(true);
      expect(validateRUT('12345678-5')).toBe(true);
    });

    it('should return false for invalid RUTs', () => {
      expect(validateRUT('12.345.678-K')).toBe(false);
      expect(validateRUT('12345678K')).toBe(false);
      expect(validateRUT('12.345.678-9')).toBe(false);
      expect(validateRUT('')).toBe(false);
    });
  });

  describe('formatRUT', () => {
    it('should format correctly', () => {
      expect(formatRUT('123456785')).toBe('12.345.678-5');
      expect(formatRUT('12345678K')).toBe('12.345.678-K');
    });
  });

  describe('cleanRUT', () => {
    it('should remove invalid characters', () => {
      expect(cleanRUT('12.345.678-5')).toBe('123456785');
    });
  });

  describe('getRUTBody and getRUTDigit', () => {
    it('should extract correct parts', () => {
      expect(getRUTBody('12.345.678-5')).toBe('12345678');
      expect(getRUTDigit('12.345.678-5')).toBe('5');
    });
  });
});
