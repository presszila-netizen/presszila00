export type PasswordRule={enabled:boolean;revision:number};
export const defaultPasswordRule:PasswordRule={enabled:false,revision:0};
export const protectedMinimum=15;
export const minimumLength=(enabled:boolean)=>enabled?protectedMinimum:1;
export const creationHint=(enabled:boolean)=>enabled?'Use at least '+protectedMinimum+' characters.':'Choose any non-empty password.';
