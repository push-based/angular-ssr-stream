import { Routes } from '@angular/router';
import {
  provideHttpClient,
  withInterceptors,
  withRequestsMadeViaParent,
} from '@angular/common/http';
import { tmdbReadAccessInterceptor } from '../../auth/tmdb-http-interceptor.feature';

const ROUTES: Routes = [
  {
    path: '',
    providers: [
      provideHttpClient(withRequestsMadeViaParent(), withInterceptors([tmdbReadAccessInterceptor])),
    ],
    children: [
      {
        path: 'my-lists',
        title: 'My lists',
        loadComponent: () => import('./account-list-page/account-list-page.component'),
      },
      {
        path: 'list/create',
        title: 'New list',
        loadComponent: () => import('./list-create-page/list-create-page.component'),
      },
      {
        path: 'list/detail/:id',
        title: 'My list',
        loadChildren: () => import('./list-detail-page/list-detail-page.routes'),
      },
    ],
  },
];

export default ROUTES;
