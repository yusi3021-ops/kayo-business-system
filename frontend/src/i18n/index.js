import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import am from './am.json';
import en from './en.json';
import ar from './ar.json';

const savedLang = localStorage.getItem('kayo_lang') || 'am';

i18n.use(initReactI18next).init({
  resources: {
    am: { translation: am },
    en: { translation: en },
    ar: { translation: ar },
  },
  lng: savedLang, // Amharic DEFAULT
  fallbackLng: 'en',
  interpolation: { escapeValue: false },
});

export default i18n;
