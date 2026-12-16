import { DOCUMENT } from '@angular/common';
import { Component, effect, inject, signal } from '@angular/core';
import { FastSvgComponent } from '@push-based/ngx-fast-svg';

@Component({
  imports: [FastSvgComponent],
  selector: 'ui-dark-mode-toggle',
  template: `
    <button
      type="button"
      class="icon-button"
      aria-label="Dark theme"
      [attr.aria-pressed]="!isLightTheme()"
      (click)="isLightTheme.set(!isLightTheme())"
    >
      <fast-svg [name]="isLightTheme() ? 'light-mode' : 'dark-mode'" size="24" />
    </button>
  `,
  host: { class: 'dark-mode-toggle' },
})
/**
 * Switches the page between the light and dark theme.
 *
 * One toggle button: screen readers hear "Dark theme, pressed" or "not
 * pressed", and the icon shows the current theme (moon or sun).
 *
 * The theme is a `light` or `dark` class on `<body>`, which the design tokens
 * in `ui/token/_dark-light-mode.scss` key off. The effect also runs during
 * SSR, so the server-rendered page already carries `class="dark"` and the
 * first paint is themed before the app hydrates.
 */
export class DarkModeToggleComponent {
  private readonly document = inject(DOCUMENT);

  /**
   * Dark is the default, since the cinematic theme is designed dark-first.
   * The choice is not persisted between visits.
   */
  readonly isLightTheme = signal(false);

  constructor() {
    effect(() => this.toggleTheme(this.isLightTheme()));
  }

  private toggleTheme(isLightTheme: boolean): void {
    if (isLightTheme) {
      this.document.body.classList.remove('dark');
      this.document.body.classList.add('light');
    } else {
      this.document.body.classList.add('dark');
      this.document.body.classList.remove('light');
    }
  }
}
