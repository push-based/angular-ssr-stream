import { Directive, effect, ElementRef, inject, input } from '@angular/core';

/**
 * Sets an iframe's `src` without going through Angular's sanitizer.
 *
 * Binding `[src]` on an iframe is a resource-URL context, so Angular rejects
 * any plain string and would need a `SafeResourceUrl` from `DomSanitizer` for
 * every trailer URL. The trailer URLs are built by the app from TMDB video
 * keys (see `video-tag.transform.ts`), never from user input, so this
 * directive writes them to the element directly.
 *
 * `false` (no trailer) leaves the iframe untouched.
 */
@Directive({
  // eslint-disable-next-line @angular-eslint/directive-selector
  selector: 'iframe[bypassSrc]',
})
export class BypassSrcDirective {
  private readonly element = inject<ElementRef<HTMLIFrameElement>>(ElementRef);

  readonly bypassSrc = input.required<string | false>();

  constructor() {
    effect(() => {
      const src = this.bypassSrc();
      if (typeof src === 'string') {
        this.element.nativeElement.src = src;
      }
    });
  }
}
