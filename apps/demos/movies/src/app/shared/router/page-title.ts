import { inject, Injectable, Service } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { RouterStateSnapshot, TitleStrategy } from '@angular/router';

/**
 * The site name, shown after the page name in every tab title: this app is
 * angular-ssr-stream's movie browser, as the README and the demo's
 * " · angular-ssr-stream demo" titles name it.
 */
export const SITE_NAME = 'angular-ssr-stream movie browser';

/**
 * "Fight Club · angular-ssr-stream movie browser", or just the site name when
 * there is no page name.
 */
export function formatPageTitle(pageName: string | null | undefined): string {
  if (!pageName) {
    return SITE_NAME;
  }
  return `${pageName} · ${SITE_NAME}`;
}

/**
 * Sets the document title. On the server this writes the `<title>` into the
 * rendered HTML, so shared links and search results get the page name too.
 */
@Service()
export class PageTitle {
  private readonly title = inject(Title);

  set(pageName: string | null | undefined): void {
    this.title.setTitle(formatPageTitle(pageName));
  }
}

/**
 * Sets the title on every navigation: the route's static `title`, or the
 * bare site name. Pages named after their data (a movie, a person, a list
 * category) call `PageTitle.set` once it loads; that runs after this, so it
 * wins.
 *
 * Angular's default strategy leaves the previous title in place for routes
 * without a `title`, so every tab kept whatever page set it last.
 */
@Injectable()
export class PageTitleStrategy extends TitleStrategy {
  private readonly pageTitle = inject(PageTitle);

  override updateTitle(snapshot: RouterStateSnapshot): void {
    this.pageTitle.set(this.buildTitle(snapshot));
  }
}
