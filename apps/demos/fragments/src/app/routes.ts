import type { Routes } from '@angular/router';

/** Every title ends with whose page it is. */
const DEMO = ' · fragment navigation demo';

export const routes: Routes = [
  {
    path: '',
    title: `Trails${DEMO}`,
    loadComponent: () => import('./pages/catalog').then((m) => m.Catalog),
  },
  {
    path: 'trail/:id',
    title: `A trail${DEMO}`,
    loadComponent: () => import('./pages/trail').then((m) => m.TrailPage),
  },
  {
    path: 'how',
    title: `How it works${DEMO}`,
    loadComponent: () => import('./pages/how').then((m) => m.How),
  },
  { path: '**', redirectTo: '' },
];
