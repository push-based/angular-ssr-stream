import { bootstrapApplication } from '@angular/platform-browser';
import { App } from './app/app';
import { appConfig } from './app/app.config';

const start = () => bootstrapApplication(App, appConfig).catch((error) => console.error(error));

// `?boot=<ms>` starts Angular late, for the replay page: time to click what
// the server sent before anything on the page is hydrated.
const late = Number(new URLSearchParams(location.search).get('boot') ?? 0);
if (late > 0 && late <= 10000) {
  setTimeout(start, late);
} else {
  void start();
}
