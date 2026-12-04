# OJO Studio · Site

Infraestrutura completa do site OJO Studio: portfolio público + painel admin.

## Stack

- HTML / CSS / JS puro, sem build (app de página única do Fred + admin e apresentações)
- ES Modules (`<script type="module">`)
- Supabase (banco de dados, auth, storage)
- Design system do Fred em `design-system/` (Gloock, Azo Mono, tokens `--ds-*`)

---

## Configuração inicial

### 1. Supabase

1. Acesse [supabase.com](https://supabase.com) e crie um projeto
2. No SQL Editor, execute todo o conteúdo de `schema.sql`
3. Em **Storage → New bucket**: crie o bucket `covers` como **Public** (capas enviadas pelo admin)
4. Em **Authentication → Users**: crie o usuário admin

### 2. Configurar credenciais no código

Edite o arquivo `assets/js/config/supabase.js`:

```js
const SUPABASE_URL  = 'https://SEU-PROJETO.supabase.co'   // ← substitua
const SUPABASE_ANON = 'SUA-CHAVE-ANON-PUBLICA'            // ← substitua
```

Os valores estão em **Supabase Dashboard → Settings → API**.

### 3. Hospedagem

Vercel, pasta raiz `/`, sem build. As regras de rota estão no `vercel.json`.

---

## Estrutura e como rodar

Veja `INTEGRACAO.md`: rotas, como rodar localmente, o que veio do app do Fred
e o que é nosso.

---

## Painel Admin

Acesse em `intro.ojo-studio.com/admin` (arquivo `intro/admin.html`).

Funcionalidades:
- Dashboard com estatísticas (projetos publicados, mensagens)
- Gestão completa do portfolio: criar, editar, excluir, reordenar (drag & drop)
- Upload de imagens (Supabase Storage)
- Suporte a PT / EN via campos `locale_pt` e `locale_en`
- Marcar projetos como publicados e/ou em destaque

---

## Idiomas

PT / EN pelo seletor do header (i18n do design system, `i18n/`).
Os projetos têm `locale_pt` e `locale_en` (JSONB) com título, resumo e descrição;
`assets/js/modules/portfolio.js` aplica a tradução.

---

## Próximos passos

- [ ] Reset de senha do admin
- [ ] Publicar na Vercel quando a integração for aprovada
