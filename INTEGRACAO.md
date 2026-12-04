# Integração: site do Fred + admin, portfólio e apresentações

Esta branch junta o app do Fred (repo `OJOwebsite-HOME`) com a nossa parte
(admin, portfólio em roleta com Supabase, apresentações em `/intro`).
O repo do Fred continua independente. Quando ele atualizar, trazemos o zip
dele e aplicamos as diferenças aqui.

## Como rodar localmente

```
cd ~/ojo-website
python3 -m http.server 8080
```

Abra `http://localhost:8080`. Em `localhost` o roteador do Fred usa rotas com `#`
(`localhost:8080/#/work`). Na Vercel as rotas ficam limpas (`/work`), pelas regras
do `vercel.json`. Para parar o servidor: `Ctrl + C`.

Páginas:

| Rota | Origem |
|---|---|
| `/`, `/experience`, `/about`, `/contact` | Fred, sem alteração |
| `/work` | Nosso: roleta com projetos do Supabase (`pages/workRoulette.js`) |
| `/work/[slug]` | Nosso: case com dados do Supabase (`pages/caseDetailSupabase.js`) |
| `intro.ojo-studio.com/admin` | Nosso: painel de projetos e apresentações (`intro/admin.html`). O `/admin.html` da raiz só redireciona para lá |
| `/intro/` | Nosso: apresentações comerciais (também publicado em intro.ojo-studio.com) |

## O que foi alterado nos arquivos do Fred

Só quatro arquivos, todos marcados com o comentário `[integração]`.
Ao trazer uma versão nova do Fred, reaplique estes pontos:

1. **`app.js`**
   - Imports: `renderWorkPage` e `renderCaseDetailPage` vêm de
     `./pages/workRoulette.js` e `./pages/caseDetailSupabase.js`
     (e não mais de `./pages/institutionalPages.js`).
   - `getInstitutionalZTargets()`: seletor ganhou `.pf-reel__col, .pf-case__gallery`,
     para a roleta e a galeria entrarem na transição óptica.
2. **`index.html`**: linha `<link rel="stylesheet" href="./assets/css/work.css" />`
   depois de `css/ui.css`.
3. **`vercel.json`**: `intro/` incluído na lista de pastas que não são
   redirecionadas para o app.
4. **`core/router.js`**: em `isLocalStaticServer()`, `host.endsWith('github.io')`
   faz o GitHub Pages usar rotas com `#` (`.../ojo-website/#/work`), como no `localhost`.
   Na Vercel nada muda: as rotas continuam `/work`.

Os arquivos `design-system/`, `i18n/`, `core/`, `css/`, `pages/institutionalPages.js`
e `pages/casesData.js` estão idênticos aos do Fred. `casesData.js` não é mais usado
pelas rotas, mas foi mantido para não divergir do repo dele.

## Arquivos nossos

- `pages/workRoulette.js` e `pages/caseDetailSupabase.js`: rotas `/work` e `/work/[slug]`.
- `assets/css/work.css`: estilos dessas duas rotas, só com tokens `--ds-*`.
- `assets/js/config/supabase.js` e `assets/js/modules/portfolio.js`: acesso ao Supabase
  (somente a chave pública `anon`).
- `intro/admin.html` (painel), `admin.html` (redirecionamento), `intro/`, `schema.sql`, `seed_projects.sql`.

## Removido nesta integração

Home, sobre e contato antigos (`index.html`, `sobre.html`, `contato.html`, `404.html`),
a página avulsa `portfolio.html` e o CSS/JS que só eles usavam
(`assets/css/base|components|layout|tokens|admin.css`, `assets/js/modules/auth.js` e `ui.js`,
`assets/mannequin-loop.*`). Tudo continua no histórico do git.

## Publicar no GitHub Pages (validação)

Funciona sem configuração extra: as rotas usam `#`. O Pages publica uma branch só;
para ver esta, em Settings → Pages troque a branch para `integracao` (ou faça o merge no `main`).

## Publicar na Vercel (quando finalizar)

Projeto Vercel apontando para este repo, pasta raiz `/`, sem build
(Framework: Other). O `vercel.json` da raiz já tem as regras de rota.
O projeto de `intro.ojo-studio.com` continua como está (pasta raiz `intro`).
