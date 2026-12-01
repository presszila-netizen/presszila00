'use client';
import {createContext} from 'react';

export const RecordNavigation=createContext<((action:string,id:string)=>void)|undefined>(undefined);
