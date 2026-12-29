import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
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
import { useEffect, useState, type ReactNode } from "react";
import { detectSignedIn, subscribeAuthPresence } from "@/lib/auth-presence";
import { installAuthFetch } from "@/lib/auth-fetch";
import { MemberSessionContext } from "@/components/member-session";
import { LocaleProvider, useLocale } from "@/components/locale-provider";
import { ORG_NAME } from "@/lib/config";

import appCss from "../styles.css?url";
import { SiteHeader, SiteFooter } from "@/components/site-shell";
import { reportAppError } from "../lib/error-reporting";

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">Page not found</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          The page you're looking for doesn't exist or has been moved.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Go home
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: ErrorComponentProps) {
  console.error(error);
  const router = useRouter();
  useEffect(() => {
    reportAppError(error, { boundary: "tanstack_root_error_component" });
  }, [error]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          This page didn't load
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Something went wrong on our end. You can try refreshing or head back home.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Try again
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            Go home
          </a>
        </div>
      </div>
    </div>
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
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function HomeInlineEnhancements() {
  const code = `(function(){
var d=document;
var m=d.querySelector('.menu-toggle');
var n=d.querySelector('.main-nav');
if(m&&n){m.addEventListener('click',function(){var o=n.classList.toggle('is-open');m.setAttribute('aria-label',o?'Close navigation':'Open navigation');m.setAttribute('aria-expanded',String(o));});}
var loc=d.querySelector('.locale-select');
if(loc){try{var s=localStorage.getItem('duah-jaabi:locale');if(s)loc.value=s;}catch(e){}
loc.addEventListener('change',function(){try{localStorage.setItem('duah-jaabi:locale',loc.value);}catch(e){}d.documentElement.lang=loc.value;});}
try{var signed=false;for(var i=0;i<localStorage.length;i++){var k=localStorage.key(i);if(!k||!/^(sb-.+-auth-token)$/.test(k))continue;var raw=localStorage.getItem(k);if(!raw)continue;try{var p=JSON.parse(raw);if(p&&typeof p.access_token==='string'&&p.access_token){signed=true;break;}}catch(e){}}if(signed){var a=d.querySelector('a.sign-in[href="/login"]');if(a){a.href='/dashboard';a.textContent='My membership';}}}catch(e){}
if('serviceWorker' in navigator){window.addEventListener('load',function(){navigator.serviceWorker.register('/sw.js',{scope:'/'}).catch(function(){});});}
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
  const isHome = pathname === "/";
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
  const { queryClient } = Route.useRouteContext();

  return (
    <QueryClientProvider client={queryClient}>
      <LocaleProvider>
        <LocalizedLayout />
      </LocaleProvider>
    </QueryClientProvider>
  );
}

function LocalizedLayout() {
  // Re-renders the shell and routes when the selected locale dictionary loads.
  useLocale();
  const { queryClient } = Route.useRouteContext();
  const router = useRouter();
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
      void queryClient.invalidateQueries();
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
