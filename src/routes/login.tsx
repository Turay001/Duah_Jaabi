import {createFileRoute} from '@tanstack/react-router';import {pageHead} from '@/lib/config';import {PhoneLogin} from '@/components/phone-login';
export const Route=createFileRoute('/login')({head:()=>pageHead('Member sign in','Sign in to Duah Jaabi securely with your phone number.'),component:()=> <PhoneLogin/>});
