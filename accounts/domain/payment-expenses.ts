export const paymentExpenseGroup = 'Payment deductions';

export const paymentExpenseParts = [
  {code: 'fees', label: 'Payment and bank fees'},
  {code: 'payment-tax', label: 'Payment taxes'},
  {code: 'payment-extra-charges', label: 'Additional payment charges'},
] as const;

export const isPaymentExpense = (code: string) =>
  paymentExpenseParts.some(part => part.code === code);
