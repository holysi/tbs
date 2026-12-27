function shiftDecimal(value: number, exponentDelta: number): number {
  if (!Number.isFinite(value) || value === 0) return 0;
  const normalized = Number(value.toPrecision(12));
  const [mantissaText, exponentText] = normalized.toExponential(11).split('e');
  if (mantissaText === undefined || exponentText === undefined) return normalized;
  const trimmedMantissa = mantissaText.replace(/(\.\d*?[1-9])0+$/, '$1').replace(/\.0+$/, '');
  const nextExponent = Number(exponentText) + exponentDelta;
  const result = Number(`${trimmedMantissa}e${nextExponent}`);
  return Object.is(result, -0) ? 0 : result;
}

export function shareToPercent(share: number): number {
  return shiftDecimal(share, 2);
}

export function percentToShare(percent: number): number {
  return shiftDecimal(percent, -2);
}

export function roundDecimal(value: number, maximumDigits = 4): number {
  if (!Number.isFinite(value) || value === 0) return 0;
  const factor = 10 ** maximumDigits;
  const rounded = Math.round(shiftDecimal(value, maximumDigits)) / factor;
  const clean = shiftDecimal(rounded, 0);
  return Object.is(clean, -0) ? 0 : clean;
}

export function formatPercent(share: number, decimalPlaces?: number): string {
  const percent = shareToPercent(share);
  if (decimalPlaces !== undefined) {
    return `${percent.toFixed(decimalPlaces)}%`;
  }
  return `${percent}%`;
}
