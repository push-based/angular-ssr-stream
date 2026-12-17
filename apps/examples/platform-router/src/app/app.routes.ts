import { Routes } from '@angular/router';
import { renderOn } from '@push-based/ngstream-platform-router';
import { noteResources } from './note-resources';
import { TrailList } from './pages/trail-list';
import { trailResources } from './trail-resources';

export const routes: Routes = [
  { path: '', component: TrailList, title: 'Trails' },
  {
    path: 'trail/:id',
    loadComponent: () => import('./pages/trail-page').then((m) => m.TrailPage),
    title: 'Trail',
    resources: trailResources,
    children: [
      {
        path: '',
        loadComponent: () => import('./pages/trail-about').then((m) => m.TrailAbout),
        resources: noteResources,
      },
      {
        path: 'reviews',
        loadComponent: () => import('./pages/trail-reviews').then((m) => m.TrailReviews),
      },
    ],
  },
  {
    path: 'packing-list',
    loadComponent: () => import('./pages/packing-list').then((m) => m.PackingList),
    title: 'Packing list',
    // It has no data to load, so the browser renders it as fast as the server would.
    data: renderOn('browser'),
  },
];
