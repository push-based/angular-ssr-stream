import { RxState } from '@rx-angular/state';
import { toDictionary } from '@rx-angular/cdk/transformations';
import { inject, Service } from '@angular/core';
import { map } from 'rxjs';
import { optimizedFetch } from '../shared/cdk/optimized-fetch';
import { rxActions } from '@rx-angular/state/actions';
import { withLoadingEmission } from '../shared/cdk/loading/withLoadingEmissions';
import { accumulateKeyedContext } from '../shared/cdk/loading/merge-keyed-context';
import { PersonResource, PersonResponse } from '../data-access/api/resources/person.resource';
import { AppInitializer } from '../shared/cdk/app-initializer';
import { WithContext } from '../shared/cdk/loading/context.interface';
import { pluck } from '../shared/cdk/get';
import { TMDBSortOptions } from '../data-access/api/sort/sort.interface';

export interface State {
  person: WithContext<Record<string, PersonResponse>>;
}

interface Actions {
  fetchPerson: string;
  sortMovies: TMDBSortOptions;
}

@Service()
export class PersonState extends RxState<State> implements AppInitializer {
  private readonly actions = rxActions<Actions>();

  private personResource = inject(PersonResource);
  fetchPerson = this.actions.fetchPerson;

  personByIdCtx = (id: string) =>
    this.select(
      map(({ person: { value, loading } }) => ({
        loading,
        value: pluck(value, id),
      })),
    );

  constructor() {
    super();
    this.connect(
      'person',
      this.actions.fetchPerson$.pipe(
        optimizedFetch(
          (id) => id,
          (id) => {
            return this.personResource.getPerson(id).pipe(
              map((result) => ({ value: toDictionary([result], 'id') })),
              withLoadingEmission(),
            );
          },
        ),
        accumulateKeyedContext<PersonResponse>(),
      ),
    );
  }

  initialize(identifier: unknown): void {
    this.fetchPerson(identifier as string);
  }
}
