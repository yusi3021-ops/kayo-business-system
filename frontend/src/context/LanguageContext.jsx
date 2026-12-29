import React, { createContext, useContext, useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { formatBusinessDate, formatDateTimeAddis, getEffectiveCalendar } from '../utils/calendar';

const LanguageContext = createContext(null);

export function LanguageProvider({ children }) {
  const { i18n } = useTranslation();
  const [lang, setLangState] = useState(localStorage.getItem('kayo_lang') || 'am');
  const [calendarPref, setCalendarPrefState] = useState(localStorage.getItem('kayo_cal') || 'auto');

  const isRTL = lang === 'ar';

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = isRTL ? 'rtl' : 'ltr';
  }, [lang, isRTL]);

  const setLang = (nextLang) => {
    if (!['am', 'en', 'ar'].includes(nextLang)) return;
    setLangState(nextLang);
    localStorage.setItem('kayo_lang', nextLang);
    i18n.changeLanguage(nextLang);
  };

  const setCalendarPref = (nextCal) => {
    if (!['auto', 'ethiopian', 'gregorian'].includes(nextCal)) return;
    setCalendarPrefState(nextCal);
    localStorage.setItem('kayo_cal', nextCal);
  };

  const formatDate = (ymd) => formatBusinessDate(ymd, lang, calendarPref);
  const formatDateTime = (iso) => formatDateTimeAddis(iso, lang, calendarPref);
  const effectiveCalendar = getEffectiveCalendar(lang, calendarPref);

  return (
    <LanguageContext.Provider
      value={{ lang, setLang, isRTL, calendarPref, setCalendarPref, effectiveCalendar, formatDate, formatDateTime }}
    >
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  return useContext(LanguageContext);
}
