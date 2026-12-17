import { mergeApplicationConfig, ApplicationConfig } from '@angular/core';
import { provideServerRendering, withRoutes } from '@angular/ssr';
import { appConfig } from './app.config';
import { serverRoutes } from './app.routes.server';
import { RANGER_LOG } from './ranger-log';
import { rangerLog } from './ranger-log.server';

const serverConfig: ApplicationConfig = {
  providers: [
    provideServerRendering(withRoutes(serverRoutes)),
    // Only here: the browser's config has no ranger log.
    { provide: RANGER_LOG, useValue: rangerLog },
  ],
};

export const config = mergeApplicationConfig(appConfig, serverConfig);
