import { tool, tools, type PageId } from '../../config/tools';

type Browser = Pick<Window, 'location' | 'history' | 'addEventListener' | 'removeEventListener'>;

export function currentPage(browser: Browser | undefined = globalThis.window): PageId {
  if (!browser?.location) return 'home';
  const { pathname, search, hash } = browser.location;
  const params = new URLSearchParams(search);
  const legacy = params.get('tab');
  const path = pathname.replace(/\/+$/, '') || '/';
  const page = (legacy && tools.find(item => item.id === legacy)) ||
    tools.find(item => item.route === path) || tool('home');
  if (params.has('tab') || pathname !== page.route) {
    params.delete('tab');
    browser.history.replaceState(browser.history.state, '', page.route + (params.size ? '?' + params : '') + hash);
  }
  return page.id;
}

export function pushPage(id: PageId, browser: Browser | undefined = globalThis.window) {
  const route = tool(id).route;
  if (browser?.location && browser.location.pathname !== route) {
    browser.history.pushState(null, '', route);
  }
}

export function listenHistory(visit: (id: PageId) => void, browser: Browser = window) {
  const pop = () => visit(currentPage(browser));
  browser.addEventListener('popstate', pop);
  return () => browser.removeEventListener('popstate', pop);
}
