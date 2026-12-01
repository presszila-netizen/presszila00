'use client';
import {createContext, useContext} from 'react';
export const CompanyBooks = createContext(false);
export const useCompanyBooks = () => useContext(CompanyBooks);
