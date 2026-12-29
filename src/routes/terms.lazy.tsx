import { createLazyFileRoute } from "@tanstack/react-router";
import {pageHead,declaration} from "@/lib/config";
import {t} from "@/lib/i18n";

export const Route = createLazyFileRoute('/terms')({
  component:Terms
});

function Terms(){return <main className="page-main"><span className="eyebrow">{t('OUR SHARED COMMITMENT')}</span><h1>{t('Terms of membership')}</h1><div className="notice">{t('Draft — awaiting the association’s legal review and approval. Version: 2026-12-v1.')}</div><div className="panel"><h2>{t('Membership declaration')}</h2><p>{t(declaration)}</p><h2 style={{marginTop:25}}>{t('Membership review')}</h2><p>{t('Submitting a registration does not guarantee approval. Your district chapter reviews your information before a membership card is issued. Members under 18 require a guardian’s consent. Dues amounts and payment rules will be published after the association confirms them.')}</p></div></main>}
