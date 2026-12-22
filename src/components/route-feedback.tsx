import {Link,useRouter,type ErrorComponentProps} from '@tanstack/react-router';
import {t} from '@/lib/i18n';
export function PageError({reset}:ErrorComponentProps){const router=useRouter();return <main className="auth-state"><h1>{t('This page could not be loaded')}</h1><p>{t('Please check your connection and try again.')}</p><button className="button" onClick={()=>{void router.invalidate();reset();}}>{t('Try again')}</button></main>}
export function PageNotFound(){return <main className="auth-state"><h1>{t('We could not find that page')}</h1><Link className="button" to="/">{t('Go home')}</Link></main>}
export function PageLoading(){return <main className="page-main" aria-label="Loading"><div className="skeleton"/></main>}
