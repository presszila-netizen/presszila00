/** Exact currency arithmetic. Amounts are integer minor units, never JS numbers. */
export const CURRENCY_SCALE = { USD: 2, AUD: 2, GBP: 2, EUR: 2, AED: 2, PKR: 2 } as const;
export type Currency = keyof typeof CURRENCY_SCALE;

export function parseMinor(value: string, currency: Currency): bigint {
  const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(value.trim());
  if (!match) throw new Error('Amount must be a decimal string');
  const scale = CURRENCY_SCALE[currency];
  if (scale === undefined) throw new Error('Unsupported currency');
  const fraction = match[3] ?? '';
  if (fraction.length > scale) throw new Error(`Too many fractional digits for ${currency}`);
  const magnitude = BigInt(match[2]) * 10n ** BigInt(scale) + BigInt(fraction.padEnd(scale, '0') || '0');
  return match[1] ? -magnitude : magnitude;
}

export function formatMinor(value: bigint, currency: Currency): string {
  const scale = CURRENCY_SCALE[currency];
  if (scale === undefined) throw new Error('Unsupported currency');
  const negative = value < 0n;
  const digits = (negative ? -value : value).toString().padStart(scale + 1, '0');
  return `${negative ? '-' : ''}${scale ? `${digits.slice(0, -scale)}.${digits.slice(-scale)}` : digits}`;
}

/** Group a decimal string for display without converting it to a floating-point number. */
export function groupDecimal(value: string): string {
  const match=/^(-?)(\d+)(\.\d*)?$/.exec(value);
  return match?match[1]+match[2].replace(/\B(?=(\d{3})+(?!\d))/g,',')+(match[3]??''):value;
}

/** Accept a correctly grouped pasted value without accepting ambiguous comma placement. */
export function ungroupInput(value: string): string {
  return /^-?\d{1,3}(?:,\d{3})+(?:\.\d*)?$/.test(value)?value.replaceAll(',',''):value;
}

/** Decimal rate as an exact fraction, limited to 18 decimal places to match the database. */
export function parseRate(rate: string): { numerator: bigint; denominator: bigint } {
  const match = /^(\d+)(?:\.(\d{1,18}))?$/.exec(rate.trim());
  if (!match || match[1].length > 20) throw new Error('Rate must be a positive decimal with at most 20 integer and 18 fractional digits');
  const decimals = match[2] ?? '';
  const denominator = 10n ** BigInt(decimals.length);
  const numerator = BigInt(match[1]) * denominator + BigInt(decimals || '0');
  if (numerator === 0n) throw new Error('Rate must be positive');
  return { numerator, denominator };
}

/** Round to nearest integer, with exact ties going to the even integer. */
export function divideRoundHalfEven(numerator: bigint, denominator: bigint): bigint {
  if (denominator <= 0n) throw new Error('Denominator must be positive');
  const negative = numerator < 0n;
  const magnitude = negative ? -numerator : numerator;
  let result = magnitude / denominator;
  const remainder = magnitude % denominator;
  if (remainder * 2n > denominator || (remainder * 2n === denominator && result % 2n !== 0n)) result += 1n;
  return negative ? -result : result;
}

/** Rate direction: target major currency units per one source major currency unit. */
export function convertMinor(amount: bigint, source: Currency, target: Currency, rate: string): bigint {
  const { numerator, denominator } = parseRate(rate);
  if (CURRENCY_SCALE[source] === undefined || CURRENCY_SCALE[target] === undefined) throw new Error('Unsupported currency');
  return divideRoundHalfEven(amount * numerator * 10n ** BigInt(CURRENCY_SCALE[target]), denominator * 10n ** BigInt(CURRENCY_SCALE[source]));
}

/** For a rate quoted in original units per one functional unit, avoiding a rounded reciprocal. */
export function convertMinorInverse(amount: bigint, original: Currency, functional: Currency, originalPerFunctional: string): bigint {
  const { numerator, denominator } = parseRate(originalPerFunctional);
  if (CURRENCY_SCALE[original] === undefined || CURRENCY_SCALE[functional] === undefined) throw new Error('Unsupported currency');
  return divideRoundHalfEven(amount * denominator * 10n ** BigInt(CURRENCY_SCALE[functional]), numerator * 10n ** BigInt(CURRENCY_SCALE[original]));
}
