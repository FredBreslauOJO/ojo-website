import { LOCALES } from './locales.js';
import { eventBus } from '../core/eventBus.js';

const STORAGE_KEY = 'ojo_studio_lang';
const SUPPORTED = ['pt-BR', 'en'];

const PT_TIMEZONES = [
  'America/Sao_Paulo', 'America/Bahia', 'America/Belem', 'America/Fortaleza',
  'America/Manaus', 'America/Recife', 'America/Cuiaba', 'America/Campo_Grande',
  'America/Porto_Velho', 'America/Boa_Vista', 'America/Maceio', 'America/Araguaina',
  'Europe/Lisbon', 'Atlantic/Azores', 'Atlantic/Madeira',
];

class I18nService {
  constructor() {
    this.listeners = new Set();
    this.lang = this.detectInitialLanguage();
    this.syncDocumentLang();
  }

  detectInitialLanguage() {
    // 1. Preferência previamente salva pelo usuário
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved && SUPPORTED.includes(saved)) return saved;
    } catch {}

    // 2. Idioma preferencial do navegador
    const navLangs = navigator.languages?.length ? navigator.languages : [navigator.language || ''];
    for (const raw of navLangs) {
      const lower = String(raw).toLowerCase();
      if (lower.startsWith('pt')) return 'pt-BR';
      if (lower.startsWith('en')) return 'en';
    }

    // 3. Critério complementar regional (Timezone)
    try {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
      if (PT_TIMEZONES.includes(tz) || tz.startsWith('Brazil/')) {
        return 'pt-BR';
      }
    } catch {}

    // 4. Fallback padrão para idiomas não suportados
    return 'en';
  }

  syncDocumentLang() {
    document.documentElement.lang = this.lang;
  }

  setLanguage(nextLang) {
    const normalized = SUPPORTED.includes(nextLang) ? nextLang : 'en';
    if (normalized === this.lang) return;

    this.lang = normalized;
    try {
      localStorage.setItem(STORAGE_KEY, normalized);
    } catch {}

    this.syncDocumentLang();
    this.translateDOM(document.body);
    this.listeners.forEach((fn) => fn(this.lang));
    eventBus.emit('i18n:change', { lang: this.lang });
  }

  toggleLanguage() {
    this.setLanguage(this.lang === 'pt-BR' ? 'en' : 'pt-BR');
  }

  /**
   * Busca chave pontuada (ex: 'welcome.headline') com interpolação opcional {val}
   */
  t(keyPath, vars = null) {
    const dict = LOCALES[this.lang] || LOCALES.en;
    const fallbackDict = LOCALES.en;

    const lookup = (obj) =>
      String(keyPath)
        .split('.')
        .reduce((acc, part) => (acc && acc[part] !== undefined ? acc[part] : undefined), obj);

    let result = lookup(dict);
    if (result === undefined) result = lookup(fallbackDict);
    if (result === undefined) return keyPath;

    if (typeof result === 'string' && vars) {
      Object.entries(vars).forEach(([k, v]) => {
        result = result.replaceAll(`{${k}}`, String(v));
      });
    }
    return result;
  }

  /**
   * Preparado para Cases e futuro CMS: aceita tanto uma string/chave quanto { 'pt-BR': '...', 'en': '...' }
   */
  resolve(contentOrKey) {
    if (!contentOrKey) return '';
    if (typeof contentOrKey === 'object') {
      return contentOrKey[this.lang] ?? contentOrKey.en ?? contentOrKey['pt-BR'] ?? '';
    }
    if (typeof contentOrKey === 'string' && contentOrKey.includes('.') && !contentOrKey.includes(' ')) {
      const translated = this.t(contentOrKey);
      return translated !== contentOrKey ? translated : contentOrKey;
    }
    return String(contentOrKey);
  }

  /**
   * Atualiza automaticamente qualquer elemento no DOM marcado com [data-i18n]
   */
  translateDOM(root = document) {
    if (!root) return;
    root.querySelectorAll('[data-i18n]').forEach((el) => {
      const key = el.dataset.i18n;
      const val = this.t(key);
      if (typeof val === 'string') el.textContent = val;
    });
    root.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
      const key = el.dataset.i18nPlaceholder;
      const val = this.t(key);
      if (typeof val === 'string') el.setAttribute('placeholder', val);
    });
  }

  onChange(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
}

export const i18n = new I18nService();