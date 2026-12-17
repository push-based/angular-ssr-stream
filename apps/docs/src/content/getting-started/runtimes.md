Each of these is one page with the whole setup, from the app config to running
it. That is streaming. [The platform router](../platform-router/setup.md) is set up
after it, with a page of its own.

<!-- figure runtimes -->

An app made by the Angular CLI keeps `ng build` and `@angular/ssr`, so take that
page even if it is served by Node or Express. All the others build with Vite.
An adapter connects the streamed response to a server that has its own kind of
request; where there is none, the core is enough.
[Installation](installation.md) has the requirements and the packages.
