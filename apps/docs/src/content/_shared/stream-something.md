A part of a page streams when it is in a `@defer` block that hydrates once its data is
there. Here the name and the description are sent at once, and the reviews follow when
the API has answered:

<!-- code ../../../../examples/node/src/app/product-page.ts -->

Three things in it matter:

- **`hydrate when reviews.hasValue()`** tells the server that this block can be sent
  later, and what it waits for.
- **The `@else` branch** is what the visitor sees until then.
- **The block is directly inside an element**, the `<section>`. The server finds its
  place in the page by that.

The page goes in the routes, and the root component has the outlet:

<!-- code ../../../../examples/node/src/app/app.routes.ts -->

<!-- code ../../../../examples/node/src/app/app.ts -->

No slow API at hand? This one is inside the app and answers after two seconds:

<!-- code ../../../../examples/node/src/app/slow-api.ts -->

Add it to the providers in `app.config.ts`, after `provideHttpClient()`, and take it
out when you have an API of your own:

```ts title="src/app/app.config.ts"
import { HttpBackend } from '@angular/common/http';
import { SlowApi } from './slow-api';

// in providers:
{ provide: HttpBackend, useExisting: SlowApi },
```

[Making something stream](../guides/making-something-stream.md) has the rules for where
a block can go, and [Data and failures](../streaming/data.md) says what happens when a
request fails.
