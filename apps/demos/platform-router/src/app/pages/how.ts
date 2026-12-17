import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { DELAYS } from '../demo-backend';

/** A page with no data: its fragment is its markup and nothing else. */
@Component({
  selector: 'demo-how',
  imports: [RouterLink],
  template: `
    <header class="intro">
      <p class="text-subtitle eyebrow">What the log is showing</p>
      <h1 class="text-hero-title">How a navigation works</h1>
      <p class="text-lead">
        A page load gets a whole document. A navigation inside the app needs one component: the one
        the router puts in the outlet. The server renders that one, and Angular hydrates it.
      </p>
    </header>

    <section class="part" aria-labelledby="steps-title">
      <h2 id="steps-title" class="text-section-title">One navigation, step by step</h2>
      <ol class="steps">
        <li class="box">
          <h3 class="text-card-title">1. The router matches the link</h3>
          <p>
            Nothing is different so far: guards run, the URL is matched against the app's own
            routes.
          </p>
        </li>
        <li class="box">
          <h3 class="text-card-title">2. A resolver fetches the fragment</h3>
          <p>
            The routes sit under one route whose resolver asks the server for
            <code>/_fragment</code> plus the URL, and for the page's code at the same moment. The
            router waits for resolvers, so the old page stays up until the first part of the
            fragment is here.
          </p>
        </li>
        <li class="box">
          <h3 class="text-card-title">3. The server renders one component</h3>
          <p>
            It runs the same router to the same URL and creates the component that route leads to,
            in an empty document: no <code>index.html</code>, no root component, no header, no log.
            It does not wait for the page's data. It answers at once with the component's markup and
            its hydration data, and sends each <code>&#64;defer</code> block in the same response
            when the block's request has been answered, with that answer.
          </p>
        </li>
        <li class="box">
          <h3 class="text-card-title">4. The outlet hydrates it</h3>
          <p>
            <code>&lt;platform-router-outlet /&gt;</code> puts the markup in the page and creates
            the component on it. Angular keeps the server's nodes and attaches listeners and
            bindings. The component's requests wait for the server's, and are answered from what the
            response brought.
          </p>
        </li>
      </ol>
    </section>

    <section class="part" aria-labelledby="try-title">
      <h2 id="try-title" class="text-section-title">Things to try</h2>
      <ul class="cards">
        <li class="box">
          <h3 class="text-card-title"><a routerLink="/trail/2">Open a trail</a></h3>
          <p>
            Its data takes {{ delays.trail }} and {{ delays.reports }} ms. The page is up at once
            and fills in twice. The log should say fragment, and count no API request from the
            browser.
          </p>
        </li>
        <li class="box">
          <h3 class="text-card-title">Go to the next trail</h3>
          <p>
            The link at the foot of a trail leads to the same route with another id. The router
            keeps the component, so there is nothing to hydrate and no fragment is fetched.
          </p>
        </li>
        <li class="box">
          <h3 class="text-card-title">Switch fragments off</h3>
          <p>
            The switch above the log makes the browser render every page itself. The page fills in
            the same way, but now the browser builds it and makes the requests: the log counts them.
          </p>
        </li>
        <li class="box">
          <h3 class="text-card-title">Let a link decide</h3>
          <p>
            The two links at the foot of <a routerLink="/">the trails</a> lead to one page.
            <code>renderOn="server"</code> asks for a fragment, <code>renderOn="browser"</code>
            fetches none.
          </p>
        </li>
        <li class="box">
          <h3 class="text-card-title">Save a trail</h3>
          <p>
            The button on a trail has a click listener. It works on a page that came as a fragment,
            which server markup alone would not.
          </p>
        </li>
      </ul>
    </section>

    <section class="part" aria-labelledby="limits-title">
      <h2 id="limits-title" class="text-section-title">A fragment arrives in parts</h2>
      <p>
        The server sends a trail's component as soon as the router knows the route, the walk after
        {{ delays.trail }} ms and the reports after {{ delays.reports }} ms, each when its request
        has been answered. It is the way the page load is streamed here, and both add to the same
        hydration data. A page with no data, like this one, is sent whole.
      </p>
    </section>
  `,
})
export class How {
  protected readonly delays = DELAYS;
}
