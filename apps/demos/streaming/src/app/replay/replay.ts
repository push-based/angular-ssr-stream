import { isPlatformBrowser } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import {
  Component,
  DestroyRef,
  PLATFORM_ID,
  type Signal,
  effect,
  inject,
  signal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { STEP_DELAYS, type Step, type StepData } from '../demo-backend';
import { Counter } from './counter';

/** `?pause=`: how long a part stays server HTML once it is in, unless it is clicked. */
export function readPause(value: string | null): number {
  const pause = Number(value ?? 3000);
  return Number.isFinite(pause) && pause >= 0 && pause <= 30000 ? pause : 3000;
}

/** `?boot=`: how late Angular starts. `main.ts` is what waits. */
export function readBoot(value: string | null): number {
  const boot = Number(value ?? 0);
  return Number.isFinite(boot) && boot >= 0 && boot <= 10000 ? boot : 0;
}

/**
 * One page in three parts, each with a button: the product in the shell, and
 * the recommendations and the reviews streamed in behind it, the slower one
 * above the faster. A click on a part that Angular has not hydrated yet has to
 * be replayed, and each count says whether it was.
 */
@Component({
  selector: 'demo-replay',
  templateUrl: './replay.html',
  styleUrl: './replay.css',
  imports: [Counter],
})
export class Replay {
  private readonly http = inject(HttpClient);
  private readonly inBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly destroyRef = inject(DestroyRef);
  private readonly query = inject(ActivatedRoute).snapshot.queryParamMap;

  protected readonly pauseMs = readPause(this.query.get('pause'));
  protected readonly bootMs = readBoot(this.query.get('boot'));
  protected readonly delay = {
    recommendations: STEP_DELAYS.recommendations,
    reviews: STEP_DELAYS.reviews,
  };

  protected readonly recommendations = this.load('recommendations');
  protected readonly reviews = this.load('reviews');

  /** Each block's hydrate trigger: false on the server, and until its pause is over. */
  protected readonly hydrateRecommendations = this.afterPause(this.recommendations);
  protected readonly hydrateReviews = this.afterPause(this.reviews);

  private load(step: Step): Signal<StepData | undefined> {
    return toSignal(
      this.http.get<StepData>(`/api/steps/${step}`, { params: { delay: STEP_DELAYS[step] } }),
    );
  }

  /** True once `data` has been there for the pause. */
  private afterPause(data: Signal<StepData | undefined>): Signal<boolean> {
    const over = signal(false);
    if (!this.inBrowser) {
      return over;
    }

    let timer: ReturnType<typeof setTimeout> | undefined;
    effect(() => {
      if (data() !== undefined && timer === undefined) {
        timer = setTimeout(() => over.set(true), this.pauseMs);
      }
    });
    this.destroyRef.onDestroy(() => clearTimeout(timer));

    return over;
  }
}
