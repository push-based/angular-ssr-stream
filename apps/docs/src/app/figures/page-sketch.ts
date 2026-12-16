import { Component, input } from '@angular/core';

/**
 * What one part of a drawn page is at that moment. The words are in the
 * picture; the state only picks the colour that repeats them.
 */
export type SketchState = 'plain' | 'loading' | 'server' | 'hydrated' | 'stored';

export interface SketchPart {
  label: string;
  state: SketchState;
  /** The state in words, in the picture. */
  says: string;
  /** Drawn taller, for the part the picture is about. */
  large?: boolean;
}

/**
 * A page in a browser, or on the server, at one moment: its parts from top to
 * bottom, each with what it is. Used by the `navigation` and `render-cache`
 * figures and by the home page.
 */
@Component({
  selector: 'docs-page-sketch',
  template: `
    <div class="mock">
      @for (part of parts(); track part.label) {
        <div class="mock-part" [class]="'mock-part--' + part.state">
          <span class="mock-label">{{ part.label }}</span>
          <span class="mock-state">{{ part.says }}</span>
          @if (part.large) {
            <span class="mock-bars" aria-hidden="true"></span>
          }
        </div>
      }
    </div>
  `,
  styleUrl: './page-sketch.css',
})
export class PageSketch {
  readonly parts = input.required<readonly SketchPart[]>();
}
