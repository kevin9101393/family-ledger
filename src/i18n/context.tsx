"use client";

import React, { createContext, useContext, useEffect, useState } from "react";
import zhTW from "@/i18n/zh-TW.json";
import en from "@/i18n/en.json";
import type { Locale } from "@/types/ledger";

type Messages = typeof zhTW;

interface I18nContextValue {
  locale: Locale;
  setLocale: (locale: Locale) => void;
  t: Messages;
}

const DICTIONARIES: Record<Locale, Messages> = {
  "zh-TW": zhTW,
  en,
};

const I18nContext = createContext<I18nContextValue>({
  locale: "zh-TW",
  setLocale: () => {},
  t: zhTW,
});

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>("zh-TW");

  useEffect(() => {
    const saved = window.localStorage.getItem("fl-locale");
    if (saved === "zh-TW" || saved === "en") {
      setLocaleState(saved);
    }
  }, []);

  const setLocale = (next: Locale) => {
    setLocaleState(next);
    window.localStorage.setItem("fl-locale", next);
  };

  return (
    <I18nContext.Provider value={{ locale, setLocale, t: DICTIONARIES[locale] }}>
      {children}
    </I18nContext.Provider>
  );
}

export function useI18n() {
  return useContext(I18nContext);
}
