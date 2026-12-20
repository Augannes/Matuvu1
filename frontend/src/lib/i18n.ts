import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import fr from "@resources/translations/fr.json";
import en from "@resources/translations/en.json";
import ht from "@resources/translations/ht.json";

export const LANGUAGES = [
  { code: "fr", label: "Français", short: "FR" },
  { code: "ht", label: "Kreyòl ayisyen", short: "KR" },
  { code: "en", label: "English", short: "EN" },
] as const;

const stored = typeof localStorage !== "undefined" ? localStorage.getItem("matuvu.lang") : null;

i18n.use(initReactI18next).init({
  resources: { fr: { translation: fr }, en: { translation: en }, ht: { translation: ht } },
  lng: stored && ["fr", "ht", "en"].includes(stored) ? stored : "fr",
  fallbackLng: "fr",
  interpolation: { escapeValue: false },
  returnNull: false,
});

i18n.on("languageChanged", (lng) => {
  try {
    localStorage.setItem("matuvu.lang", lng);
  } catch {
    /* private mode */
  }
  document.documentElement.lang = lng === "ht" ? "ht" : lng;
});

export default i18n;
