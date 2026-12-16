import type { Routes } from '@angular/router';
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
  { path: 'next', component: NextPage },
  { path: 'old', redirectTo: 'teapot' },
  { path: '**', component: NotFound },
];
