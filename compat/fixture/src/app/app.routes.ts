import type { Routes } from '@angular/router';
import { CachedPage, LeakPage } from './cached-page';
import { NextPage } from './next-page';
import { NotFound } from './not-found';
import { Page } from './page';
import { ResourcePage } from './resource-page';

export const routes: Routes = [
  { path: '', component: Page },
  { path: 'resource', component: ResourcePage },
  { path: 'teapot', component: Page },
  { path: 'static', component: Page },
  { path: 'csr', component: Page },
  { path: 'cached', component: CachedPage },
  { path: 'leak', component: LeakPage },
  { path: 'next/:id', component: NextPage, data: { heading: 'The next page' } },
  { path: 'old', redirectTo: 'teapot' },
  { path: '**', component: NotFound },
];
