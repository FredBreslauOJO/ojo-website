# OJO Studio · Design System (v02)

Fonte única de verdade para o **App Shell**, **Páginas Institucionais** (`/`, `/about`, `/work`, `/work/[slug]`, `/contact`) e **HYPERBODY** (`/experience`).

## 1. Regras de Implementação
1. **Zero valores duplicados:** Nunca declare códigos hexadecimais, famílias de fonte ou curvas de animação avulsas em páginas novas. Consuma sempre `tokens.css` (CSS) e `tokens.js` (JS/GSAP).
2. **Grid de 80 Unidades (`--u`):** Em Desktop (`> 1080px`), toda largura, margem e alinhamento respeita múltiplos de `--u` (`100vw / 80`), com margem lateral segura `--ds-page-margin-x` (`4u`). Em Tablet reduz para `40` colunas equivalentes e em Mobile para `12` colunas com margem de `20px`.
3. **Componentes únicos:** Botões circulares com seta arpão (`createCircleCTA`), cabeçalho institucional (`createGlobalHeader`), seletor de idioma (`createLanguageSelector`) e telas de carregamento (`createExperienceLoadingScreen`) vêm sempre de `design-system/components.js`.
4. **Internacionalização obrigatória:** Nenhum texto visível ao usuário deve ficar fixo no HTML. Use `data-i18n="chave"` ou `i18n.resolve(campoCMS)` para conteúdos vindos do futuro CMS (`{ "pt-BR": "...", "en": "..." }`).

## 2. Principais Tokens Semânticos
- **Superfícies:** `--ds-bg-page`, `--ds-surface-elevated`, `--ds-surface-card`, `--ds-surface-overlay-video`
- **Texto:** `--ds-text-primary`, `--ds-text-secondary`, `--ds-text-muted`, `--ds-accent-primary`
- **Tipografia:** `--ds-font-display` (*Gloock*), `--ds-font-mono` (*Adobe Azo Mono*), `--ds-font-sans`
- **Movimento:** `--ds-dur-fast` (`180ms`), `--ds-dur-base` (`300ms`), `--ds-dur-slow` (`560ms`), `--ds-ease-out-expo`