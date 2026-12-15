'use client';
import {useState,type InputHTMLAttributes} from 'react';
import {groupDecimal,ungroupInput} from '../domain/accounting/money';

type Props=Omit<InputHTMLAttributes<HTMLInputElement>,'value'|'onChange'|'type'|'inputMode'>&{value:string;onChange:(value:string)=>void};

// Keep the stored value ungrouped. Show separators on blur without moving the caret while editing.
export function AmountInput({value,onChange,onFocus,onBlur,...props}:Props){
  const [focused,setFocused]=useState(false);
  return <input {...props} type="text" inputMode="decimal" value={focused?value:groupDecimal(value)}
    onChange={event=>onChange(ungroupInput(event.target.value))}
    onFocus={event=>{setFocused(true);onFocus?.(event);}}
    onBlur={event=>{setFocused(false);onBlur?.(event);}}/>;
}
