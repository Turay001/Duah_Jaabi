import type { QueryClient } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  useRouterState,
  HeadContent,
  Scripts,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { Suspense, useEffect, useState, type ReactNode } from "react";
import { detectSignedIn, subscribeAuthPresence } from "@/lib/auth-presence";
import { installAuthFetch } from "@/lib/auth-fetch";
import { ensureActiveQueryClient } from "@/lib/query-client-ref";
import { QUERY_FREE_PATHS } from "@/router";
import { MemberSessionContext } from "@/components/member-session";
import { LocaleProvider, useLocale } from "@/components/locale-provider";
import { ORG_NAME } from "@/lib/config";
import { t } from "@/lib/i18n";

import { LazyQueryProvider, preloadQueryProvider } from "@/components/query-provider-lazy";

import appCss from "../styles.css?url";
import { SiteHeader, SiteFooter } from "@/components/site-shell";
import { reportAppError } from "../lib/error-reporting";

function NotFoundComponent() {
  return (
    <main className="page-main">
      <div className="auth-state">
        <h1>404</h1>
        <p>
          <strong>{t("Page not found")}</strong>
        </p>
        <p>{t("The page you're looking for doesn't exist or has been moved.")}</p>
        <Link className="button" to="/">
          {t("Go home")}
        </Link>
      </div>
    </main>
  );
}

function ErrorComponent({ error, reset }: ErrorComponentProps) {
  console.error(error);
  const router = useRouter();
  useEffect(() => {
    reportAppError(error, { boundary: "tanstack_root_error_component" });
  }, [error]);

  return (
    <main className="page-main">
      <div className="auth-state">
        <h1>{t("This page didn't load")}</h1>
        <p>{t("Something went wrong on our end. You can try refreshing or head back home.")}</p>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className="button"
            onClick={() => {
              void router.invalidate();
              reset();
            }}
          >
            {t("Try again")}
          </button>
          <Link className="button" to="/">
            {t("Go home")}
          </Link>
        </div>
      </div>
    </main>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    // Replace these placeholders with the app's name and description when first building the app.
    // Each content route, / included, must still set its own head(). Never add og:image or
    // twitter:image here: every page without its own would inherit the root's preview image.
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: ORG_NAME },
      {
        name: "description",
        content: `Unity, culture and progress for the Fullah community in Sierra Leone.`,
      },
      { name: "author", content: ORG_NAME },
      { property: "og:title", content: ORG_NAME },
      {
        property: "og:description",
        content: "Unity, culture and progress for the Fullah community in Sierra Leone.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "theme-color", content: "#17583d" },
    ],
    links: [
      {
        rel: "stylesheet",
        href: appCss,
      },
      { rel: "icon", href: "/favicon.png", type: "image/png", sizes: "32x32" },
      { rel: "manifest", href: "/manifest.webmanifest" },
      { rel: "apple-touch-icon", href: "/icon-192.png" },
    ],
  }),
  // Public pages start without react-query. On client navigation into a
  // query-backed route, create its QueryClient before child loaders run.
  // On SSR the router already created a per-request client in context.
  beforeLoad: async ({ location, context }) => {
    if (
      QUERY_FREE_PATHS.has(location.pathname) ||
      typeof window === "undefined" ||
      context.queryClient
    )
      return;
    await preloadQueryProvider();
    context.queryClient = await ensureActiveQueryClient();
  },
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function HomeInlineEnhancements() {
  const code = `(function(){
var d=document,w=window,VALID=['en','kri','ff','fr'],dict={},texts=[],attrs=[];
var has=Object.prototype.hasOwnProperty;
var m=d.querySelector('.menu-toggle'),n=d.querySelector('.main-nav'),loc=d.querySelector('.locale-select');
var signLink=d.querySelector('a.sign-in'),signed=false;
try{for(var i=0;i<localStorage.length;i++){var k=localStorage.key(i);if(!k||!/^(sb-.+-auth-token)$/.test(k))continue;var raw=localStorage.getItem(k);if(!raw)continue;try{var p=JSON.parse(raw);if(p&&typeof p.access_token==='string'&&p.access_token){signed=true;break;}}catch(e){}}}catch(e){}
if(signed&&signLink){signLink.setAttribute('href','/dashboard');signLink.textContent='My membership';}
var skip={SCRIPT:1,STYLE:1,NOSCRIPT:1};
(function walk(el){var kids=el.childNodes;for(var i=0;i<kids.length;i++){var nd=kids[i];if(nd.nodeType===3){if(nd.nodeValue&&nd.nodeValue.trim())texts.push({n:nd,orig:nd.nodeValue});}else if(nd.nodeType===1&&!skip[nd.tagName]){walk(nd);}}})(d.body);
var labelled=d.querySelectorAll('[aria-label],[placeholder],[title],img[alt]');
for(var j=0;j<labelled.length;j++){var el=labelled[j];if(el.classList&&el.classList.contains('menu-toggle'))continue;['aria-label','placeholder','title','alt'].forEach(function(a){if(el.hasAttribute(a))attrs.push({el:el,a:a,orig:el.getAttribute(a)});});}
function menuLabel(o){var k=o?'Close navigation':'Open navigation';return has.call(dict,k)?dict[k]:k;}
function applyDict(next){
dict=next||{};
for(var i=0;i<texts.length;i++){var t0=texts[i];if(signLink&&signLink.contains(t0.n))continue;var mm=/^(\\s*)([\\s\\S]*?)(\\s*)$/.exec(t0.orig);var core=mm[2];t0.n.nodeValue=mm[1]+(has.call(dict,core)?dict[core]:core)+mm[3];}
for(var j=0;j<attrs.length;j++){var a=attrs[j];a.el.setAttribute(a.a,has.call(dict,a.orig)?dict[a.orig]:a.orig);}
if(m)m.setAttribute('aria-label',menuLabel(n&&n.classList.contains('is-open')));
if(signed&&signLink)signLink.textContent=has.call(dict,'My membership')?dict['My membership']:'My membership';
}
var cache={en:{}};
function loadLocale(code){if(cache[code])return Promise.resolve(cache[code]);return fetch('/locales/'+code+'.json',{credentials:'same-origin'}).then(function(r){return r.ok?r.json():{};}).then(function(j){cache[code]=j||{};return cache[code];}).catch(function(){return {};});}
function selectLocale(code,save){if(VALID.indexOf(code)<0)code='en';if(save){try{localStorage.setItem('duah-jaabi:locale',code);}catch(e){}}d.documentElement.lang=code;if(loc)loc.value=code;return loadLocale(code).then(applyDict);}
if(m&&n){m.setAttribute('aria-expanded',String(n.classList.contains('is-open')));m.addEventListener('click',function(){var o=n.classList.toggle('is-open');m.setAttribute('aria-label',menuLabel(o));m.setAttribute('aria-expanded',String(o));});d.addEventListener('keydown',function(e){if(e.key==='Escape'&&n.classList.contains('is-open')){n.classList.remove('is-open');m.setAttribute('aria-label',menuLabel(false));m.setAttribute('aria-expanded','false');}});}
if(loc){loc.addEventListener('change',function(){void selectLocale(loc.value,true);});try{var s=localStorage.getItem('duah-jaabi:locale');if(s&&VALID.indexOf(s)>=0){if(s!=='en')void selectLocale(s,false);else loc.value=s;}}catch(e){}}
if('serviceWorker' in w){w.addEventListener('load',function(){navigator.serviceWorker.register('/sw.js',{scope:'/'}).catch(function(){});});}
})();`;
  return <script dangerouslySetInnerHTML={{ __html: code }} />;
}

function HomeHead() {
  return (
    <>
      <meta charSet="utf-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1" />
      <link rel="preload" as="image" href="/duah-jaabi-logo.webp" fetchPriority="high" />
      <link rel="stylesheet" href={appCss} />
      <title>One community. A shared future. | Duah Jaabi</title>
      <meta name="author" content="Duah Jaabi" />
      <meta name="theme-color" content="#17583d" />
      <meta
        name="description"
        content="Join Duah Jaabi, a Fullah community association in Sierra Leone. Together for unity, culture and progress."
      />
      <meta property="og:title" content="One community. A shared future. | Duah Jaabi" />
      <meta
        property="og:description"
        content="Join Duah Jaabi, a Fullah community association in Sierra Leone. Together for unity, culture and progress."
      />
      <meta property="og:type" content="website" />
      <meta name="twitter:card" content="summary_large_image" />
      <link rel="icon" href="/favicon.png" type="image/png" sizes="32x32" />
      <link rel="manifest" href="/manifest.webmanifest" />
      <link rel="apple-touch-icon" href="/icon-192.png" />
    </>
  );
}

function RootShell({ children }: { children: ReactNode }) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  // Pin to the initial load so client navigations from an already-hydrated
  // route to/from "/" keep <Scripts /> mounted; only a direct "/" load skips JS.
  const [isHome] = useState(() => pathname === "/");
  return (
    <html lang="en">
      <head>{isHome ? <HomeHead /> : <HeadContent />}</head>
      <body>
        {children}
        {isHome ? <HomeInlineEnhancements /> : <Scripts />}
      </body>
    </html>
  );
}

function RootComponent() {
  // Router context is consistent between SSR and client hydration, including
  // redirects; never branch on a client-only global here.
  const { queryClient } = Route.useRouteContext();
  const content = (
    <LocaleProvider>
      <LocalizedLayout />
    </LocaleProvider>
  );
  if (!queryClient) return content;
  return (
    <Suspense fallback={null}>
      <LazyQueryProvider client={queryClient}>{content}</LazyQueryProvider>
    </Suspense>
  );
}

function LocalizedLayout() {
  // Re-renders the shell and routes when the selected locale dictionary loads.
  useLocale();
  const router = useRouter();
  const { queryClient } = Route.useRouteContext();
  const [signedIn, setSignedIn] = useState(false);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    installAuthFetch();
    const refresh = () => {
      setSignedIn(detectSignedIn());
      setReady(true);
    };
    const unsubscribe = subscribeAuthPresence(() => {
      refresh();
      void router.invalidate();
      void queryClient?.invalidateQueries();
    });
    refresh();
    return unsubscribe;
  }, [router, queryClient]);

  return (
    <MemberSessionContext.Provider value={{ signedIn, ready }}>
      {/* Required: nested routes render here. Removing <Outlet /> breaks all child routes. */}
      <SiteHeader />
      <Outlet />
      <SiteFooter />
    </MemberSessionContext.Provider>
  );
}
