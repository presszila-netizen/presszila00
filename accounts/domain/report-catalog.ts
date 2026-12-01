export const reportGroups=[
  {name:'Financial statements',color:'violet',reports:[
    ['Profit and loss','Income statement','See earned income, expenses and profit side by side.'],
    ['Balance sheet','Balance sheet','See what the agency owns, owes and has built up.'],
    ['Income statement % of sales','Income statement · % of sales','Compare each income and expense line with net sales.'],
    ['Cash flow statement','Cash flow statement','Follow the change from opening cash to closing cash.']]},
  {name:'Accounting & tax',color:'blue',reports:[
    ['Taxes invoiced','Taxes invoiced','Review tax charged on invoices and reversed by credits.'],
    ['General ledger','General ledger','Follow each account’s entries and running balance.'],
    ['General journal','General journal','Read debits and credits together for each transaction.'],
    ['Trial balance','Trial balance','Check ending debit and credit balances.'],
    ['Account balances','Account balances','View each account in its own currency and the main currency.'],
    ['Cash movements','Cash movements','See recorded money in and out of each account.']]},
  {name:'Sales',color:'green',reports:[
    ['Client ledger','Client ledger','Follow one client’s invoices, payments, advances and running balance.'],
    ['Receivables aging','Accounts receivable','Find out which clients owe money and how late it is.'],
    ['Sales register','Sales summary','Review sales, invoices, receipts, credits and advances.'],
    ['Invoice summary','Invoice summary','See each invoice, the amount paid and the balance due.'],
    ['Credit card processing','Credit card processing','Review recorded card payments, processing fees and net amounts.'],
    ['Payment processing','Payment processing','Check recorded gross receipts, fees and net deposits.']]},
  {name:'Expenses',color:'rose',reports:[
    ['Expense summary','Expense summary','Group itemized costs by category, supplier or client.'],
    ['1099 summary','1099 summary','Review payments marked for US contractor tax review.'],
    ['Billable expenses','Billable expenses','Track costs to charge to clients and their linked invoices.'],
    ['Payables aging','Accounts payable','See unpaid supplier bills and when they are due.'],
    ['Expense register','Expense register','Review paid expenses, bills and bill payments.']]},
  {name:'Team & tracking',color:'teal',reports:[
    ['User summary','User summary','See recorded activity and time for this workspace owner.'],
    ['Time tracking','Time tracking','Log work and review time by date, client and campaign.'],
    ['Campaign profitability','Campaign profitability','Compare the income, costs and profit of each campaign.'],
    ['Partner balances','Partner balances','Review contributions, drawings and reimbursements.']]}
] as const;
export const listReports=reportGroups.flatMap(g=>g.reports.map(([key,label,description])=>({key,label,description,group:g.name,color:g.color})));
export type ReportKey=typeof listReports[number]['key'];
export type Columns='Total'|'Monthly'|'Quarterly'|'Yearly';
export type ReportOptions={from:string;to:string;clientId:string;tag:string;type:string;columns:Columns;totals:boolean;basis:'Accrual'|'Cash management';group:'Category'|'Supplier'|'Client';page:number};
export const statementKeys=['Profit and loss','Income statement % of sales','Balance sheet','Cash flow statement'];
export const snapshotKeys=['Balance sheet','Trial balance','Account balances','Receivables aging','Payables aging','Partner balances'];
export const defaultOptions=(from:string,to:string):ReportOptions=>({from,to,clientId:'',tag:'',type:'',columns:'Total',totals:true,basis:'Accrual',group:'Category',page:0});
