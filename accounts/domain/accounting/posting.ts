import { CURRENCY_SCALE, divideRoundHalfEven, parseRate, type Currency } from './money';

export type Side = 'debit' | 'credit';
/** Amounts are positive integer strings representing minor units; rate is functional per original unit. */
export interface PostingLine {
  account_id: string;
  currency: Currency;
  amount_minor: string;
  functional_minor: string;
  side: Side;
  rate: string;
  rate_date: string;
  rate_source: string;
  memo?: string;
  /** A reporting-currency book adjustment, not money entering or leaving the account. */
  valuation_only?: boolean;
}
export interface JournalRequest {
  companyId: string;
  actorId: string;
  sourceType: string;
  sourceId: string;
  idempotencyKey: string;
  postingDate: string;
  description: string;
  lines: PostingLine[];
  reversalOf?: string;
}

const positiveInteger = /^[1-9]\d*$/;
const nonnegativeInteger = /^(0|[1-9]\d*)$/;
const date = /^\d{4}-\d{2}-\d{2}$/;
const isDate = (value: string): boolean => date.test(value) && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
export function validateJournal(request: JournalRequest): void {
  if (![request.companyId, request.actorId, request.sourceType, request.sourceId, request.idempotencyKey].every(v => v.trim())) throw new Error('Journal metadata is required');
  if (!isDate(request.postingDate)) throw new Error('Invalid posting date');
  if (request.lines.length < 2) throw new Error('At least two lines are required');
  let balance = 0n;
  for (const line of request.lines) {
    if (!line.account_id || !Object.hasOwn(CURRENCY_SCALE, line.currency) || !['debit', 'credit'].includes(line.side)) throw new Error('Invalid account, currency or side');
    if (!positiveInteger.test(line.amount_minor) || !nonnegativeInteger.test(line.functional_minor)) throw new Error('Original amount must be positive and functional amount must be nonnegative integer minor units');
    if (line.amount_minor.length > 38 || line.functional_minor.length > 38) throw new Error('Amount exceeds database precision');
    parseRate(line.rate);
    if (!isDate(line.rate_date) || !line.rate_source.trim()) throw new Error('Rate date and source are required');
    const amount = BigInt(line.functional_minor);
    balance += line.side === 'debit' ? amount : -amount;
  }
  if (!request.lines.some(line => line.side === 'debit') || !request.lines.some(line => line.side === 'credit') || balance !== 0n) throw new Error('Journal must balance in functional currency');
  for (const line of request.lines) {
    const rate = parseRate(line.rate);
    if (divideRoundHalfEven(BigInt(line.amount_minor) * rate.numerator, rate.denominator) !== BigInt(line.functional_minor)) {
      throw new Error('Functional amount does not match recorded rate and rounding policy');
    }
  }
}

/** Small common interface compatible with a node-postgres transaction client. */
export interface PostingClient {
  query<T extends Record<string, unknown>>(sql: string, values: unknown[]): Promise<{ rows: T[] }>;
}
/** Caller must open a database transaction and authorize the actor before calling. */
export async function postJournal(client: PostingClient, request: JournalRequest): Promise<string> {
  validateJournal(request);
  const result = await client.query<{ id: string }>(
    'select accounting.post_journal($1::uuid,$2::uuid,$3,$4,$5,$6::date,$7,$8::jsonb,$9::uuid) as id',
    [request.companyId, request.actorId, request.sourceType, request.sourceId, request.idempotencyKey, request.postingDate, request.description, JSON.stringify(request.lines), request.reversalOf ?? null],
  );
  if (!result.rows[0]?.id) throw new Error('Posting returned no journal ID');
  return result.rows[0].id;
}

/** A reversal retains the original amounts and rates and swaps every debit and credit. */
export function reverseLines(lines: PostingLine[]): PostingLine[] {
  return lines.map(line => ({ ...line, side: line.side === 'debit' ? 'credit' : 'debit' }));
}
