import {queryOptions} from '@tanstack/react-query';
import {getPublicGrowth} from './membership.functions';
export const growthOptions=queryOptions({queryKey:['public-growth'],queryFn:()=>getPublicGrowth(),staleTime:300000,refetchInterval:300000});
