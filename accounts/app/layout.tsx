import {accountsPath} from '../path.mjs';
import type {Metadata} from 'next';
import './globals.css';
import './light-theme.css';
export const metadata:Metadata={title:'PRESSZILA Accounts · Company accounts',description:'Private invoicing, expenses and agency finances.',robots:{index:false,follow:false},icons:{icon:accountsPath('/api/branding/logo')}};
export default function Layout({children}:{children:React.ReactNode}){return <html lang="en"><body>{children}</body></html>;}
