'use client';

import {useId, useLayoutEffect, useRef, useState} from 'react';
import {money} from '../domain/books';
import type {Currency} from '../domain/accounting/money';
import {dashboardText} from './dashboard-language';

const series = [
  {key: 'income', label: 'Revenue'},
  {key: 'expenses', label: 'Expenses'},
  {key: 'profit', label: 'Net profit'},
] as const;

type Month = {
  start: string;
  end: string;
  label: string;
  values: Record<(typeof series)[number]['key'], bigint>;
};

const monthYear = new Intl.DateTimeFormat('en', {month: 'long', year: 'numeric', timeZone: 'UTC'});
const fullMonth = (month: Month) => monthYear.format(new Date(month.start + 'T00:00:00Z'));

export function MonthlyPerformance({months, currency, urdu}: {months: Month[]; currency: Currency; urdu: boolean}) {
  const say = (label: string) => dashboardText(urdu, label);
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const dialogId = useId();
  const [selectedStart, setSelectedStart] = useState('');
  const selected = months.find(month => month.start === selectedStart);
  const values = months.flatMap(month => series.map(item => month.values[item.key]));
  const high = values.reduce((top, n) => n > top ? n : top, 0n);
  const low = values.reduce((bottom, n) => n < bottom ? n : bottom, 0n);
  const span = high - low || 1n;
  const percent = (n: bigint) => Number(n * 10000n / span) / 100 + '%';

  // Open after the selected month's heading and amounts are in the dialog.
  useLayoutEffect(() => {
    if (selectedStart && dialog.current && !dialog.current.open) dialog.current.showModal();
  }, [selectedStart]);

  function openMonth(month: Month, button: HTMLButtonElement) {
    trigger.current = button;
    setSelectedStart(month.start);
  }

  return <>
    <ul className="performance-key" aria-label={say('Chart legend')}>
      {series.map(item => <li key={item.key}><i className={'performance-color ' + item.key}/>{say(item.label)}</li>)}
    </ul>
    <p className="performance-hint">{say('Tap a month to see all three amounts.')}</p>
    <div className="performance-scroll">
      <div className="performance-months" style={{gridTemplateColumns: `repeat(${months.length}, minmax(44px, 1fr))`}}>
        {months.map(month => <button type="button" key={month.start} aria-haspopup="dialog" aria-controls={dialogId}
          aria-label={fullMonth(month)} onClick={event => openMonth(month, event.currentTarget)}>
          <span className="performance-plot" aria-hidden="true">
            <span className="performance-zero" style={{bottom: percent(-low)}}/>
            {series.map(item => {
              const n = month.values[item.key];
              return <span className={'performance-track ' + item.key} key={item.key}>
                <i className={'performance-color ' + item.key} style={{
                  bottom: percent((n < 0n ? n : 0n) - low),
                  height: percent(n < 0n ? -n : n),
                }}/>
              </span>;
            })}
          </span>
          <small>{month.label}</small>
        </button>)}
      </div>
    </div>
    <details className="numbers"><summary>{say('See the amounts for each month')}</summary>
      <div className="scroll"><table><thead><tr><th>{say('Month')}</th>
        {series.map(item => <th key={item.key}>{say(item.label)}</th>)}
      </tr></thead><tbody>{months.map(month => <tr key={month.start}><th scope="row">{fullMonth(month)}</th>
        {series.map(item => <td key={item.key}>{money(month.values[item.key], currency)}</td>)}
      </tr>)}</tbody></table></div>
    </details>
    <dialog ref={dialog} id={dialogId} aria-labelledby={dialogId + '-title'} className="performance-dialog"
      onClose={() => {setSelectedStart(''); trigger.current?.focus({preventScroll: true});}}
      onClick={event => {if (event.target === event.currentTarget) dialog.current?.close();}}>
      <div className="performance-sheet">
        <h2 id={dialogId + '-title'}>{selected && fullMonth(selected)}</h2>
        {selected && <><p>{say('Through')} <time dateTime={selected.end}>{selected.end}</time></p>
          <dl>{series.map(item => <div key={item.key}>
            <dt><i className={'performance-color ' + item.key}/>{say(item.label)}</dt>
            <dd>{money(selected.values[item.key], currency)}</dd>
          </div>)}</dl></>}
        <button type="button" className="secondary" onClick={() => dialog.current?.close()}>{say('Close')}</button>
      </div>
    </dialog>
  </>;
}
