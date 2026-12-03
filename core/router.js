import { eventBus } from './eventBus.js';
import { isMobileExperienceBypass } from '../design-system/tokens.js';

function isLocalStaticServer() {
  const host = window.location.hostname;
  return (
    window.location.protocol === 'file:' ||
    host === '127.0.0.1' ||
    host === 'localhost' ||
    host.endsWith('github.io') || // [integração] GitHub Pages não reescreve rotas: usa #/rota
    window.location.pathname.endsWith('.html')
  );
}

function normalizePath(raw) {
  if (!raw) return '/';
  let clean = String(raw).trim();
  if (clean.startsWith('#')) clean = clean.slice(1);
  clean = clean.split('?')[0].split('#')[0];
  if (!clean.startsWith('/')) clean = `/${clean}`;
  if (clean.length > 1 && clean.endsWith('/')) clean = clean.slice(0, -1);
  if (clean === '/index.html') return '/';
  return clean;
}

function matchRoute(pathname) {
  if (pathname === '/') return { name: 'index', path: '/', params: {} };
  if (pathname === '/experience') return { name: 'experience', path: '/experience', params: {} };
  if (pathname === '/about') return { name: 'about', path: '/about', params: {} };
  if (pathname === '/work') return { name: 'work', path: '/work', params: {} };
  if (pathname.startsWith('/work/')) {
    const slug = decodeURIComponent(pathname.slice(6));
    return { name: 'case-detail', path: pathname, params: { slug } };
  }
  if (pathname === '/contact') return { name: 'contact', path: '/contact', params: {} };
  return { name: 'index', path: '/', params: {} };
}

class AppRouter {
  constructor() {
    this.useHash = isLocalStaticServer();
    this.listeners = new Set();
    this.current = { name: 'index', path: '/', params: {} };
    this.initialized = false;
  }

  readBrowserPath() {
    if (window.location.hash && window.location.hash.startsWith('#/')) {
      return normalizePath(window.location.hash.slice(1));
    }
    if (this.useHash) return '/';
    return normalizePath(window.location.pathname);
  }

  applyMobileGuard(route) {
    if (isMobileExperienceBypass() && (route.name === 'index' || route.name === 'experience')) {
      return matchRoute('/about');
    }
    return route;
  }

  resolveHref(path) {
    const clean = normalizePath(path);
    return this.useHash ? `#${clean}` : clean;
  }

  init() {
    if (this.initialized) return this.current;
    this.initialized = true;

    const handleLocationChange = () => {
      const requested = matchRoute(this.readBrowserPath());
      const guarded = this.applyMobileGuard(requested);

      if (guarded.path !== requested.path) {
        this.writeUrl(guarded.path, true);
      }
      this.commitRoute(guarded);
    };

    window.addEventListener('popstate', handleLocationChange);
    window.addEventListener('hashchange', handleLocationChange);

    handleLocationChange();
    return this.current;
  }

  writeUrl(cleanPath, replace = false) {
    if (this.useHash) {
      const hashTarget = `#${cleanPath}`;
      if (replace) {
        window.history.replaceState(null, '', hashTarget);
      } else if (window.location.hash !== hashTarget) {
        window.history.pushState(null, '', hashTarget);
      }
    } else {
      if (replace) {
        window.history.replaceState(null, '', cleanPath);
      } else if (window.location.pathname !== cleanPath) {
        window.history.pushState(null, '', cleanPath);
      }
    }
  }

  navigate(targetPath, { replace = false } = {}) {
    const requested = matchRoute(normalizePath(targetPath));
    const guarded = this.applyMobileGuard(requested);

    this.writeUrl(guarded.path, replace);
    this.commitRoute(guarded);
  }

  commitRoute(nextRoute) {
    const prevRoute = this.current;
    this.current = nextRoute;
    eventBus.emit('route:change', { from: prevRoute, to: nextRoute });
    this.listeners.forEach((fn) => fn(nextRoute, prevRoute));
  }

  onChange(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
}

export const router = new AppRouter();