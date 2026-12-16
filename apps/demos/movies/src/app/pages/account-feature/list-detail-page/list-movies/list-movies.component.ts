import { Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ListDetailAdapter } from '../list-detail-page.adapter';
import { MovieListComponent } from '../../../../ui/pattern/movie-list/movie-list.component';

@Component({
  imports: [MovieListComponent],
  selector: 'ct-list-movies',
  template: `<ui-movie-list [movies]="movies()" />`,
})
export default class ListMoviesComponent {
  private readonly adapter = inject(ListDetailAdapter);

  protected readonly movies = toSignal(this.adapter.movies$, { initialValue: [] });
}
