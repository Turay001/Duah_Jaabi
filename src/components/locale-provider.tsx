import { createContext, useContext, useEffect, useSyncExternalStore, type ReactNode } from "react";
import { getLocale, initialLocale, setLocale, subscribeLocale, type Locale } from "@/lib/i18n";

const LocaleContext = createContext<{
  locale: Locale;
  selectLocale: (locale: Locale) => Promise<void>;
}>({ locale: "en", selectLocale: async () => {} });

export function LocaleProvider({ children }: { children: ReactNode }) {
  const locale = useSyncExternalStore<Locale>(subscribeLocale, getLocale, () => "en");

  useEffect(() => {
    const preferred = initialLocale();
    if (preferred !== getLocale()) void setLocale(preferred);
  }, []);

  return (
    <LocaleContext.Provider value={{ locale, selectLocale: setLocale }}>
      {children}
    </LocaleContext.Provider>
  );
}

export function useLocale() {
  return useContext(LocaleContext);
}
