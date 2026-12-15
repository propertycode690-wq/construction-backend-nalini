/**
 * Decimal-safe cent/penny integer arithmetic helper so financial totals and
 * variance calculations (`finalCost - estimatedCost`) never suffer IEEE-754
 * floating-point drift, and never coerce a `null` finalCost into `0`.
 */

function toCents(amount) {
  if (amount === null || amount === undefined || amount === '') {
    return null;
  }
  const str = String(amount).trim();
  if (!/^-?\d+(\.\d{1,2})?$/.test(str)) {
    const num = Number(str);
    if (!Number.isFinite(num)) {
      throw new Error(`Invalid monetary value: ${amount}`);
    }
    return Math.round(num * 100);
  }
  const negative = str.startsWith('-');
  const clean = negative ? str.slice(1) : str;
  const [whole, frac = ''] = clean.split('.');
  const paddedFrac = (frac + '00').slice(0, 2);
  const cents = Number(whole) * 100 + Number(paddedFrac);
  return negative ? -cents : cents;
}

function centsToDecimalString(cents) {
  if (cents === null || cents === undefined) return null;
  const negative = cents < 0;
  const abs = Math.abs(cents);
  const whole = Math.floor(abs / 100);
  const frac = String(abs % 100).padStart(2, '0');
  return `${negative ? '-' : ''}${whole}.${frac}`;
}

/**
 * Business rule:
 * variance = finalCost - estimatedCost
 * - Positive => OVER_ESTIMATE
 * - Negative => UNDER_ESTIMATE
 * - Zero     => ON_ESTIMATE
 * - Null finalCost => PENDING_FINAL_COST (never treated as zero)
 */
function computeItemVariance(estimatedCost, finalCost) {
  const estCents = toCents(estimatedCost) ?? 0;
  const finCents = toCents(finalCost);

  if (finCents === null) {
    return {
      estimatedCost: centsToDecimalString(estCents),
      finalCost: null,
      variance: null,
      varianceStatus: 'PENDING_FINAL_COST',
    };
  }

  const diffCents = finCents - estCents;
  let varianceStatus = 'ON_ESTIMATE';
  if (diffCents > 0) varianceStatus = 'OVER_ESTIMATE';
  if (diffCents < 0) varianceStatus = 'UNDER_ESTIMATE';

  return {
    estimatedCost: centsToDecimalString(estCents),
    finalCost: centsToDecimalString(finCents),
    variance: centsToDecimalString(diffCents),
    varianceStatus,
  };
}

module.exports = {
  toCents,
  centsToDecimalString,
  computeItemVariance,
};
