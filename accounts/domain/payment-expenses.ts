import type {Event} from './books';

export const paymentExpenseGroup = 'Payment deductions';

export const paymentExpenseLabel = (events: Event[]) =>
  events.findLast(event => event.kind === 'payment-expense-name')?.title ?? paymentExpenseGroup;

export const paymentExpenseParts = [
  {code: 'fees', label: 'Payment and bank fees'},
  {code: 'payment-tax', label: 'Payment taxes'},
  {code: 'payment-extra-charges', label: 'Additional payment charges'},
] as const;

export const isPaymentExpense = (code: string) =>
  paymentExpenseParts.some(part => part.code === code);

// The slash keeps these internal keys distinct from user-created category names.
export const paymentExpenseCategory = (code: string) => '@payment/'+code;
// New manual expenses use one category. The old keys remain valid for saved records.
export const paymentExpenseCategoryKey = paymentExpenseCategory('fees');
export const paymentExpenseCategoryRecordId = '@payment/category';
export const paymentExpenseCategoryRecord = (events:Event[]):Event => ({
  id:paymentExpenseCategoryRecordId,kind:'expense-category',date:'',
  title:paymentExpenseLabel(events),categoryKey:paymentExpenseCategoryKey,
});
export const paymentExpenseCode = (category: string) => {
  const code=category.startsWith('@payment/')?category.slice('@payment/'.length):'';
  return isPaymentExpense(code)?code:undefined;
};
