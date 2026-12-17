> [!IMPORTANT]
> In development. There is no package, and no API to build on. This page is about
> an idea that was prototyped and measured in December 2026. What you can do
> today is [at the end](#what-to-do-until-then).

A server renders a page for every request, from nothing. Angular starts, the
router navigates, every component is created and its HTML written out, and then
all of it is thrown away. The next visitor gets the same header, the same menu
and the same list of popular movies, rendered again.

The server render cache keeps a part the server has rendered and writes it into the next
response. The part is kept with everything hydration needs, so the browser gets
the page it would have had, hydrates all of it, and cannot tell.

<!-- figure render-cache -->

## Between two things you can do already

- **Cache the data.** The API is not asked again, but the page is still rendered.
  That is simple, always possible, and leaves the server's own work as it was.
- **Cache the whole page.** Nothing is rendered at all. That is the fastest, and
  only right for a page that is the same for everyone: one name in the header
  rules it out.

The server render cache is for the pages in between, where most is shared and some of it
is the visitor's own. The shared parts are reused, the rest is rendered, and it
is one response.

## What the prototype gained

The movie browser's popular list, on one Node process, with the API answering
from memory. "Kept" means reused from an earlier request. Requests per second are
at eight connections with the API answering at once; the last byte is for one
visitor at a time, with an API that takes 70 ms:

| What is kept                         | Requests per second | Last byte |
| ------------------------------------ | ------------------- | --------- |
| Nothing                              | 111                 | 85 ms     |
| The list's HTML                      | 170, 1.5 times      | 79 ms     |
| The list's HTML and the route's data | 176, 1.6 times      | 8 ms      |
| The route's HTML and its data        | 190, 1.7 times      | 8 ms      |

Two effects show, and they are separate:

- **Reusing HTML saves work**, so one server answers more requests.
- **Reusing data saves the wait.** The API is not asked, so whatever it takes is
  gone.

There is a floor below both. Angular still starts for each request and renders
what was not kept, which took about 5 ms here. Keeping the whole response
instead, without Angular, answered nearly 15,000 requests per second on the same
machine. So a page with nothing personal on it belongs in a page cache, and this
does not change that.

These are one laptop's numbers for one page. [Design and
measurements](design.md) has the conditions and the rest of them.

## Where it stands

| Part                                                       | State               |
| ---------------------------------------------------------- | ------------------- |
| A component's HTML kept and reused, and hydrated in Chrome | Prototype, measured |
| A whole route's HTML and data, by URL and age              | Prototype, measured |
| A route reused while its resolved data is equal            | Prototype, measured |
| A check that a kept part really is the same for everyone   | Designed, not built |
| A store shared between servers                             | Not built           |
| Sending a kept shell before Angular starts                 | Designed, not built |
| A package                                                  | Not started         |

The order matters. A part that is kept by mistake is shown to the wrong visitor,
and nothing fails. The check comes before a release.

## What to do until then

- **Cache the API's answers**, in front of the API or in the server. A streamed
  page sends each part when its data is there, so every block gets faster.
- **Prerender what never changes.** With the Angular CLI, give the route
  `RenderMode.Prerender`, and it is a file.
- **Put a page cache in front of pages that are the same for everyone**, and
  serve those without streaming. A streamed response is sent with
  `Cache-Control: no-store`, so that a page that broke off is never kept.

[Caching](../guides/production.md#caching) in the production guide has these with
the details.
