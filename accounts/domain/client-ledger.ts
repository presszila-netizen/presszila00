import {money, workspaceCurrency, type Event} from './books';
import type {Currency} from './accounting/money';
import {decimal, type ClientBalance, type ReportResult, type Style} from './report-data';
import type {Cell} from './files/table';

const labels: Record<string, string> = {
  invoice: 'Invoice', receipt: 'Payment received', advance: 'Advance received',
  'apply-advance': 'Advance used on invoice', credit: 'Credit note', refund: 'Advance refunded', sale: 'Sale paid in full', 'sale-refund':'Sale refunded',
};

type Movement = {id: string; date: string; description: string; receivable: bigint; advance: bigint};

export function clientLedger(events: Event[], clientId: string, from: string, to: string) {
  const client = events.find(e => e.kind === 'client' && e.id === clientId);
  const summaries: ClientBalance[] = [];
  const report: ReportResult = {
    title: client ? 'Client ledger · ' + client.title : 'Client ledger',
    context: from + ' to ' + to, filters: [], styles: [], rows: [], sources: [],
    headings: ['Date', 'Entry / reference', 'Currency', 'Added to balance', 'Taken off balance', 'Balance'],
    clientBalances: summaries,
  };
  if (!client) return report;
  const index = new Map(events.map(e => [e.id, e]));
  const groups = new Map<Currency, Movement[]>();
  for (const e of events) {
    if (!e.journal || e.date > to) continue;
    const reversed = e.kind === 'entry-reversal';
    const original = reversed ? index.get(e.target ?? '') : e;
    if (!original || original.party !== client.id) continue;
    const kind = original.originalKind ?? original.kind;
    const invoice = kind === 'invoice' ? original : index.get(original.target ?? '');
    const label = (reversed ? 'Reversal · ' : '') + (labels[kind] ?? original.title);
    const description = [label, invoice?.number, original.title !== label && ['invoice','sale'].includes(kind) ? original.title : '',
      kind === 'invoice' ? '' : original.reference, ['apply-advance','sale','sale-refund'].includes(kind) && original.amount && original.currency
        ? money(original.amount, original.currency) : ''].filter(Boolean).join(' · ');
    // Both control accounts use the client's document currency, even if cash was received in another currency.
    const byCurrency = new Map<Currency, {receivable: bigint; advance: bigint}>();
    for (const line of e.journal) {
      if (line.account_id !== 'ar' && line.account_id !== 'advances') continue;
      const delta = BigInt(line.amount_minor) * (line.side === 'debit' ? 1n : -1n);
      const parts = byCurrency.get(line.currency) ?? {receivable: 0n, advance: 0n};
      if (line.account_id === 'ar') parts.receivable += delta;
      else parts.advance -= delta;
      byCurrency.set(line.currency, parts);
    }
    // An immediately paid sale is part of the history and has no outstanding balance.
    if (['sale','sale-refund'].includes(kind) && original.currency && !byCurrency.size) byCurrency.set(original.currency, {receivable: 0n, advance: 0n});
    for (const [currency, parts] of byCurrency) {
      const list = groups.get(currency) ?? [];
      list.push({id: e.id, date: e.date, description, ...parts});
      groups.set(currency, list);
    }
  }
  const row = (cells: Cell[], style: Style, sources: string[][]) => {
    report.rows.push(cells); report.styles.push(style); report.sources.push(sources);
  };
  const base = workspaceCurrency(events);
  const currencies = [...groups.keys()].sort((a, b) => a === base ? -1 : b === base ? 1 : a.localeCompare(b));
  for (const currency of currencies) {
    const movements = groups.get(currency)!.sort((a, b) => a.date.localeCompare(b.date));
    const fmt = (n: bigint) => decimal(n, currency);
    let unpaid = 0n, advance = 0n;
    const supporting: string[] = [];
    const apply = (m: Movement) => {
      unpaid += m.receivable; advance += m.advance;
      if (m.receivable || m.advance) supporting.push(m.id);
    };
    for (const m of movements) if (m.date < from) apply(m);
    row([from, 'Opening balance', currency, '', '', fmt(unpaid - advance)], 'subtotal', [[], [], [], [], [], [...supporting]]);
    for (const m of movements) {
      if (m.date < from) continue;
      apply(m);
      const delta = m.receivable - m.advance;
      row([m.date, m.description, currency, delta > 0n ? fmt(delta) : '', delta < 0n ? fmt(-delta) : '', fmt(unpaid - advance)],
        'detail', [[m.id], [], [], delta > 0n ? [m.id] : [], delta < 0n ? [m.id] : [], []]);
    }
    row([to, 'Closing balance', currency, '', '', fmt(unpaid - advance)], 'total', [[], [], [], [], [], [...supporting]]);
    summaries.push({currency, unpaid, advance, net: unpaid - advance});
  }
  report.filters = [client.title, 'Positive balance = client owes you. Negative balance = client has credit.',
    ...summaries.map(s => 'Unpaid invoices ' + money(s.unpaid, s.currency) + ' · Unused advance ' + money(s.advance, s.currency))];
  return report;
}
