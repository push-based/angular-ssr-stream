A server renders a page for every request, from nothing. Angular starts, the
router navigates, every component is created and its HTML written out, and then
all of it is thrown away. The next visitor gets the same header, the same menu
and the same list of popular movies, rendered again.

The server render cache keeps a part the server has rendered and writes it into the next
response. The part is kept with everything hydration needs, so the browser gets
the page it would have had, hydrates all of it, and cannot tell.

<!-- figure render-cache -->

You say which component, and what makes two requests the same:

```angular-html
<movie-list *ssrCache="listKey()" [movies]="movies()" />
```

> [!NOTE]
> Experimental: the API may change. It keeps one component at a time, in one
> server process's memory. [Setting it up](setup.md) takes two lines, and
> [Keys and limits](limits.md) is the page to read before using it on anything
> that shows a visitor something of their own.

## Between two things you can do already

- **Cache the data.** The API is not asked again, but the page is still rendered.
  That is simple, always possible, and leaves the server's own work as it was.
- **Cache the whole page.** Nothing is rendered at all. That is the fastest, and
  only right for a page that is the same for everyone: one name in the header
  rules it out.

The server render cache is for the pages in between, where most is shared and some of it
is the visitor's own. The shared parts are reused, the rest is rendered, and it
is one response.

## What it gains

These numbers are from the prototype this package was made from, which could also
keep a route's data. The package keeps HTML: the second row. The page was the movie browser's popular list, on one Node process, with the API answering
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

The package alone, on its demo, answered 424 to 502 requests per second instead of
312 to 318.

These are one laptop's numbers for two pages. [Design and
measurements](design.md) has the conditions and the rest of them.

So if your pages are slow because an API is, this is not what fixes it. Cache the
API's answers for that, and [stream](../streaming/overview.md) what is left to wait for.

## Where it stands

| Part                                                     | State                                 |
| -------------------------------------------------------- | ------------------------------------- |
| A component's HTML kept by a key, reused and hydrated    | In the package, checked on 19.2 to 22 |
| In the shell, in a streamed part, and one inside another | In the package                        |
| A check that a kept part really is the same for everyone | In the package, on during development |
| A whole route's HTML and data, by URL and age            | Prototype, measured                   |
| A route reused while its resolved data is equal          | Prototype, measured                   |
| A store shared between servers                           | Not built                             |
| Sending a kept shell before Angular starts               | Designed, not built                   |

## Use something else when

- **Nothing on the page is a visitor's own.** Prerender it (with the Angular CLI,
  `RenderMode.Prerender`), or put a page cache in front of it and serve it without
  streaming.
- **The API is what takes the time.** Cache its answers, in front of it or in the
  server.

[Caching](../guides/production.md#caching) in the production guide has both with
the details.
