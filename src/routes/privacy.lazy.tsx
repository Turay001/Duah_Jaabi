import { createLazyFileRoute } from "@tanstack/react-router";
import {t} from "@/lib/i18n";

export const Route = createLazyFileRoute('/privacy')({
  component:Privacy
});

function Privacy(){return <main className="page-main"><span className="eyebrow">{t('YOUR INFORMATION. YOUR CHOICE.')}</span><h1>{t('Privacy policy')}</h1><div className="notice">{t('Draft — awaiting the association’s legal review and approval. Version: 2026-12-v1.')}</div><div className="panel"><h2>{t('Private by default')}</h2><p>{t('We collect essential membership details to register you, connect you to a chapter and review your membership. Optional details help you complete your profile. Directory and contact visibility are off by default. Sensitive family, marital, tribe/clan and next-of-kin information is never displayed publicly.')}</p><h2 style={{marginTop:28}}>{t('Your membership card')}</h2><p>{t('A person with your verification link can see your name, photograph, chapter, category and card status only. Keep your card and its verification link safe. A downloaded or offline card may not reflect a later revocation; online verification is authoritative.')}</p><h2 style={{marginTop:28}}>{t('Your rights')}</h2><p>{t('You can download your information or request deletion from your member dashboard. The association must confirm its contact details, retention periods, deletion process and complete legal policy before public registration launches.')}</p></div></main>}
