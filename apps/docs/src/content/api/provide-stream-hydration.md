```ts
import { provideStreamHydration } from '@push-based/ngstream-core';
```

```ts title="Signature"
function provideStreamHydration(): EnvironmentProviders;
```

It has no options.

## Usage

### Add it to the app's config

Put it after `provideClientHydration()`. The browser and the server share this config,
and both need it:

```ts title="src/app/app.config.ts"
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import type { ApplicationConfig } from '@angular/core';
import { provideClientHydration, withEventReplay } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { provideStreamHydration, streamHttpInterceptor } from '@push-based/ngstream-core';
import { routes } from './app.routes';

export const appConfig: ApplicationConfig = {
  providers: [
    provideHttpClient(withInterceptors([streamHttpInterceptor])),
    provideRouter(routes),
    provideClientHydration(withEventReplay()),
    // After provideClientHydration(): it replaces a provider from there.
    provideStreamHydration(),
  ],
};
```

### On Angular 19 to 21

Incremental hydration is not on by default there, and nothing streams without it:

```ts title="src/app/app.config.ts"
provideClientHydration(withEventReplay(), withIncrementalHydration()),
provideStreamHydration(),
```

## What it does

In the browser, while the page is still arriving:

- it keeps Angular's hydration data in step with the blocks the server sends later;
- it holds back a request the server is already making, until the answer is there;
- it lets a block that hydrates on idle, on a timer, at once or in the viewport wait
  until the stream has ended, since those say nothing about the block's data.

On the server, during a streamed render, it hands Angular's pending tasks, which is
what a `resource()` holds while it loads, to the renderer. They no longer hold the
first part of the page back.

## Good to know

- **The order matters.** Before `provideClientHydration()`, its work is overwritten.
- **It does nothing on a page that is not streamed**: one that was prerendered, or
  rendered whole. With the platform router, the pages after it then still
  [arrive in parts](../platform-router/streaming.md).

## See also

- [`streamHttpInterceptor`](stream-http-interceptor.md), which goes with it
- [Making something stream](../guides/making-something-stream.md)
