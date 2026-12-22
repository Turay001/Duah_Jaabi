import {queryOptions} from '@tanstack/react-query';
import {getChapters,getDashboard,getAdminData,getDraft,verifyCard} from './member-api.functions';
export const chapterOptions=queryOptions({queryKey:['chapters'],queryFn:()=>getChapters(),staleTime:300000});
export const dashboardOptions=queryOptions({queryKey:['my-membership'],queryFn:()=>getDashboard(),staleTime:60000});
export const draftOptions=queryOptions({queryKey:['my-draft'],queryFn:()=>getDraft(),staleTime:30000});
export const adminOptions=(page:number)=>queryOptions({queryKey:['admin-members',page],queryFn:()=>getAdminData({data:{page}}),staleTime:0});
export const verificationOptions=(token:string)=>queryOptions({queryKey:['verify',token],queryFn:()=>verifyCard({data:{token}}),staleTime:0});
