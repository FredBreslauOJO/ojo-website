/**
 * Adaptador de rotas para o site em páginas HTML separadas.
 * Implementa a mesma interface usada pelo createGlobalHeader do design system
 * (resolveHref, navigate, onChange, current), para que o header do Fred funcione
 * aqui sem alterações. Quando o portfólio entrar no app da home, este arquivo sai
 * e o header passa a receber o router de verdade.
 */

const ROUTES = {
  '/': './',
  '/experience': './',
  '/work': 'portfolio.html',
  '/about': 'sobre.html',
  '/contact': 'contato.html',
}

export function createStaticRouter(currentPath) {
  return {
    current: { path: currentPath },
    resolveHref(path) {
      return ROUTES[path] ?? './'
    },
    navigate(path) {
      window.location.href = ROUTES[path] ?? './'
    },
    onChange() {
      return () => {}
    },
  }
}
