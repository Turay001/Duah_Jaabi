import {createContext,useContext} from 'react';import type {User} from '@supabase/supabase-js';
export const MemberSessionContext=createContext<{user:User|null;ready:boolean}>({user:null,ready:false});
export function useMemberSession(){return useContext(MemberSessionContext);}
