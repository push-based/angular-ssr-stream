/**
 * The stylesheets Angular adds to `<head>` for components: a `<style>` for
 * inline styles, or a `<link>` for external ones in dev. A component that
 * first renders inside a streamed block does so after the shell has gone out,
 * so each flush has to carry the stylesheets the shell did not, or the block
 * arrives unstyled and stays that way until the browser renders the component
 * itself.
 *
 * What was sent is read from the serialized shell, not from `<head>`: the
 * stylesheet of a component a `@defer` block depends on can already be in
 * `<head>` while the component has not rendered, and serialization leaves it
 * out.
 */
export class ComponentStyles {
  private readonly sent: Set<Element>;

  constructor(
    private readonly doc: Document,
    shell: string,
  ) {
    this.sent = new Set(this.current().filter((element) => shell.includes(element.outerHTML)));
  }

  /** Markup for every component stylesheet the client does not have yet. */
  takeNew(): string {
    let markup = '';
    for (const element of this.current()) {
      if (!this.sent.has(element)) {
        this.sent.add(element);
        markup += element.outerHTML;
      }
    }
    return markup;
  }

  private current(): Element[] {
    return Array.from(
      this.doc.head.querySelectorAll('style[ng-app-id], link[rel="stylesheet"][ng-app-id]'),
    );
  }
}
