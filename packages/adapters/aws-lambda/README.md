<p align="center">
  <img
    src="https://raw.githubusercontent.com/push-based/ngstream/main/press-kit/logo/png/ngstream-logo.png"
    alt="NgStream"
    width="500"
  />
</p>

# @push-based/ngstream-aws-lambda

Streamed server-side rendering for Angular on AWS Lambda. The browser starts
hydrating the page while the response is still arriving. This is the Lambda
adapter of
[`@push-based/ngstream-core`](https://www.npmjs.com/package/@push-based/ngstream-core):
`createStreamingLambda()`, a response-streaming handler for a Function URL.

```bash
npm install @push-based/ngstream-core@next @push-based/ngstream-aws-lambda@next
```

```ts
// src/lambda.ts
import { join } from 'node:path';
import eventDispatchContract from '@angular/core/event-dispatch-contract.min.js?raw';
import { createStreamingLambda } from '@push-based/ngstream-aws-lambda';

export const handler = createStreamingLambda({
  rootComponent: App,
  config, // the server ApplicationConfig
  eventDispatchContract, // for withEventReplay()
  templatePath: join(import.meta.dirname, '../client/index.html'),
  allowedHosts: ['localhost', `*.lambda-url.${process.env['AWS_REGION']}.on.aws`],
});
```

The page only streams when the Function URL's invoke mode is
`RESPONSE_STREAM`. With the default, `BUFFERED`, or behind an API Gateway HTTP
API, it arrives all at once.

- [The docs](https://push-based.github.io/ngstream/): start with
  [AWS Lambda](https://push-based.github.io/ngstream/docs/getting-started/aws-lambda),
  then [this package's API](https://push-based.github.io/ngstream/docs/reference/aws-lambda).
- [The repository](https://github.com/push-based/ngstream), with an
  example that uses it.
