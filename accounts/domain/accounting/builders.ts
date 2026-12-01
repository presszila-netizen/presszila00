import type { Currency } from './money';
import type { PostingLine, Side } from './posting';

/** Original and carrying amounts, including the historical rate used for that carrying amount. */
export interface ValuedAmount {
  currency: Currency;
  amountMinor: bigint;
  functionalMinor: bigint;
  rate: string;
  rateDate: string;
  rateSource: string;
}
export function entry(account: string, side: Side, amount: ValuedAmount, memo = ''): PostingLine {
  if (amount.amountMinor <= 0n || amount.functionalMinor < 0n) throw new Error('Line amounts must be positive');
  return { account_id: account, side, currency: amount.currency, amount_minor: amount.amountMinor.toString(), functional_minor: amount.functionalMinor.toString(), rate: amount.rate, rate_date: amount.rateDate, rate_source: amount.rateSource, memo };
}
/** Issuance debits receivables; services not yet earned are deferred. */
export function issuedInvoice(accounts: { receivable: string; revenue: string; deferred: string }, amount: ValuedAmount, delivered: boolean): PostingLine[] {
  return [entry(accounts.receivable, 'debit', amount), entry(delivered ? accounts.revenue : accounts.deferred, 'credit', amount)];
}
/** Cash received before an invoice or delivery is a customer advance. */
export function customerDeposit(accounts: { cash: string; advances: string }, amount: ValuedAmount): PostingLine[] {
  return [entry(accounts.cash, 'debit', amount), entry(accounts.advances, 'credit', amount)];
}
export function recognizeRevenue(accounts: { deferred: string; revenue: string }, amount: ValuedAmount): PostingLine[] {
  return [entry(accounts.deferred, 'debit', amount), entry(accounts.revenue, 'credit', amount)];
}
/** Actual net receipt and fee must add to gross in both original and functional units. */
export function sameCurrencyCapture(accounts: { cash: string; fees: string; receivable: string }, gross: ValuedAmount, net: ValuedAmount, fee: ValuedAmount): PostingLine[] {
  if (gross.currency !== net.currency || gross.currency !== fee.currency || gross.amountMinor !== net.amountMinor + fee.amountMinor || gross.functionalMinor !== net.functionalMinor + fee.functionalMinor) throw new Error('Capture gross must equal net plus fee');
  const lines = [entry(accounts.cash, 'debit', net)];
  if (fee.amountMinor !== 0n || fee.functionalMinor !== 0n) lines.push(entry(accounts.fees, 'debit', fee));
  lines.push(entry(accounts.receivable, 'credit', gross));
  return lines;
}
export function supplierBill(accounts: { expense: string; payable: string }, amount: ValuedAmount): PostingLine[] {
  return [entry(accounts.expense, 'debit', amount), entry(accounts.payable, 'credit', amount)];
}
export function settleBill(accounts: { payable: string; cash: string }, amount: ValuedAmount): PostingLine[] {
  return [entry(accounts.payable, 'debit', amount), entry(accounts.cash, 'credit', amount)];
}
export function partnerContribution(accounts: { cash: string; capital: string }, amount: ValuedAmount): PostingLine[] {
  return [entry(accounts.cash, 'debit', amount), entry(accounts.capital, 'credit', amount)];
}
export function partnerPaidExpense(accounts: { expense: string; partnerPayable: string }, amount: ValuedAmount): PostingLine[] {
  return [entry(accounts.expense, 'debit', amount), entry(accounts.partnerPayable, 'credit', amount)];
}
export function partnerReimbursement(accounts: { partnerPayable: string; cash: string }, amount: ValuedAmount): PostingLine[] {
  return [entry(accounts.partnerPayable, 'debit', amount), entry(accounts.cash, 'credit', amount)];
}
export function partnerDraw(accounts: { drawings: string; cash: string }, amount: ValuedAmount): PostingLine[] {
  return [entry(accounts.drawings, 'debit', amount), entry(accounts.cash, 'credit', amount)];
}

/** Settlement uses the historical receivable carrying value, actual receipt, and actual fee.
 * The imbalance becomes a realized FX gain or loss, never revenue from the transfer. */
export function settleForeignReceivable(
  accounts: { cash: string; receivable: string; fees: string; fxGain: string; fxLoss: string },
  amounts: { receivable: ValuedAmount; cash: ValuedAmount; fee?: ValuedAmount },
  functionalCurrency: Currency, date: string,
): PostingLine[] {
  const lines = [entry(accounts.cash, 'debit', amounts.cash)];
  let debits = amounts.cash.functionalMinor;
  if (amounts.fee && (amounts.fee.amountMinor !== 0n || amounts.fee.functionalMinor !== 0n)) {
    lines.push(entry(accounts.fees, 'debit', amounts.fee));
    debits += amounts.fee.functionalMinor;
  }
  lines.push(entry(accounts.receivable, 'credit', amounts.receivable));
  const difference = amounts.receivable.functionalMinor - debits;
  if (difference !== 0n) {
    const magnitude = difference < 0n ? -difference : difference;
    const fx: ValuedAmount = { currency: functionalCurrency, amountMinor: magnitude, functionalMinor: magnitude, rate: '1', rateDate: date, rateSource: 'realized settlement difference' };
    lines.push(entry(difference > 0n ? accounts.fxLoss : accounts.fxGain, difference > 0n ? 'debit' : 'credit', fx));
  }
  return lines;
}

/** Source and destination are actual amounts, including an explicitly provided fee if charged. */
export function transferBetweenAccounts(
  accounts: { source: string; destination: string; fees: string; fxGain: string; fxLoss: string },
  amounts: { source: ValuedAmount; destination: ValuedAmount; fee?: ValuedAmount },
  functionalCurrency: Currency, date: string,
): PostingLine[] {
  const lines = [entry(accounts.destination, 'debit', amounts.destination), entry(accounts.source, 'credit', amounts.source)];
  let debits = amounts.destination.functionalMinor;
  if (amounts.fee && (amounts.fee.amountMinor !== 0n || amounts.fee.functionalMinor !== 0n)) {
    lines.push(entry(accounts.fees, 'debit', amounts.fee));
    debits += amounts.fee.functionalMinor;
  }
  const difference = amounts.source.functionalMinor - debits;
  if (difference !== 0n) {
    const magnitude = difference < 0n ? -difference : difference;
    const fx: ValuedAmount = { currency: functionalCurrency, amountMinor: magnitude, functionalMinor: magnitude, rate: '1', rateDate: date, rateSource: 'realized transfer difference' };
    lines.push(entry(difference > 0n ? accounts.fxLoss : accounts.fxGain, difference > 0n ? 'debit' : 'credit', fx));
  }
  return lines;
}
