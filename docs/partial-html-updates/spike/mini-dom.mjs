// A DOM with only what Angular asked of domino in `dom-surface.mjs`, and no
// more: nodes in linked lists, attributes in a Map, and a serializer. No HTML
// parser, no selector engine beyond the handful of lookups Angular makes, no
// events, no CSSOM. It is not a proposal for a replacement. It is the smallest
// thing Angular renders into, built to measure what a lighter DOM could save.

const VOID = new Set([
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'param',
  'source',
  'track',
  'wbr',
]);
const RAW_TEXT = new Set(['script', 'style']);

const escapeText = (value) =>
  /[&<> ]/.test(value)
    ? value
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/ /g, '&nbsp;')
    : value;
const escapeAttribute = (value) =>
  /[&" ]/.test(value)
    ? value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/ /g, '&nbsp;')
    : value;

class MiniNode {
  parentNode = null;
  nextSibling = null;
  previousSibling = null;

  constructor(ownerDocument, nodeType) {
    this.ownerDocument = ownerDocument;
    this.nodeType = nodeType;
  }

  get parentElement() {
    return this.parentNode !== null && this.parentNode.nodeType === 1 ? this.parentNode : null;
  }

  /** In a document, or in a tree whose root says it stands for one. */
  get isConnected() {
    let node = this;
    while (node.parentNode !== null) {
      node = node.parentNode;
    }
    return node.nodeType === 9 || node.standsForDocument === true;
  }

  getRootNode() {
    let node = this;
    while (node.parentNode !== null) {
      node = node.parentNode;
    }
    return node;
  }

  remove() {
    this.parentNode?.removeChild(this);
  }

  after(node) {
    this.parentNode.insertBefore(node, this.nextSibling);
  }

  addEventListener() {}
  removeEventListener() {}
}

class MiniParent extends MiniNode {
  firstChild = null;
  lastChild = null;

  appendChild(node) {
    return this.insertBefore(node, null);
  }

  insertBefore(node, reference) {
    if (node.nodeType === 11) {
      let child = node.firstChild;
      while (child !== null) {
        const next = child.nextSibling;
        this.insertBefore(child, reference);
        child = next;
      }
      return node;
    }
    if (node.parentNode !== null) {
      node.parentNode.removeChild(node);
    }
    node.parentNode = this;
    if (reference === null || reference === undefined) {
      node.previousSibling = this.lastChild;
      node.nextSibling = null;
      if (this.lastChild === null) {
        this.firstChild = node;
      } else {
        this.lastChild.nextSibling = node;
      }
      this.lastChild = node;
    } else {
      const previous = reference.previousSibling;
      node.previousSibling = previous;
      node.nextSibling = reference;
      reference.previousSibling = node;
      if (previous === null) {
        this.firstChild = node;
      } else {
        previous.nextSibling = node;
      }
    }
    return node;
  }

  removeChild(node) {
    const { previousSibling, nextSibling } = node;
    if (previousSibling === null) {
      this.firstChild = nextSibling;
    } else {
      previousSibling.nextSibling = nextSibling;
    }
    if (nextSibling === null) {
      this.lastChild = previousSibling;
    } else {
      nextSibling.previousSibling = previousSibling;
    }
    node.parentNode = node.previousSibling = node.nextSibling = null;
    return node;
  }

  get childNodes() {
    const nodes = [];
    for (let child = this.firstChild; child !== null; child = child.nextSibling) {
      nodes.push(child);
    }
    return nodes;
  }

  get textContent() {
    let text = '';
    for (let child = this.firstChild; child !== null; child = child.nextSibling) {
      if (child.nodeType !== 8) {
        text += child.textContent;
      }
    }
    return text;
  }

  set textContent(value) {
    while (this.firstChild !== null) {
      this.removeChild(this.firstChild);
    }
    if (value !== '' && value !== null) {
      this.appendChild(new MiniText(this.ownerDocument, String(value)));
    }
  }

  get innerHTML() {
    let html = '';
    const raw = this.nodeType === 1 && RAW_TEXT.has(this.localName);
    for (let child = this.firstChild; child !== null; child = child.nextSibling) {
      html += raw && child.nodeType === 3 ? child.data : child.outerHTML;
    }
    return html;
  }

  /** Depth first, document order: all that the lookups below need. */
  *descendants() {
    for (let child = this.firstChild; child !== null; child = child.nextSibling) {
      if (child.nodeType === 1) {
        yield child;
        yield* child.descendants();
      }
    }
  }

  querySelectorAll(selector) {
    const matchers = selector.split(',').map(compileSelector);
    const found = [];
    for (const element of this.descendants()) {
      if (matchers.some((matches) => matches(element))) {
        found.push(element);
      }
    }
    return found;
  }

  querySelector(selector) {
    const matchers = selector.split(',').map(compileSelector);
    for (const element of this.descendants()) {
      if (matchers.some((matches) => matches(element))) {
        return element;
      }
    }
    return null;
  }
}

/** `tag`, `[attr]`, `[attr="value"]` and `tag[attr="value"]`: every selector Angular used. */
function compileSelector(selector) {
  const match = /^\s*([\w-]*)(?:\[([\w-]+)(?:="([^"]*)")?\])?\s*$/.exec(selector);
  if (match === null) {
    throw new Error(`mini-dom: selector not supported: ${selector}`);
  }
  const [, tag, attribute, value] = match;
  return (element) =>
    (tag === '' || element.localName === tag) &&
    (attribute === undefined ||
      (value === undefined
        ? element.hasAttribute(attribute)
        : element.getAttribute(attribute) === value));
}

class MiniElement extends MiniParent {
  #attributes = null;

  constructor(ownerDocument, localName) {
    super(ownerDocument, 1);
    this.localName = localName;
  }

  get tagName() {
    return this.localName.toUpperCase();
  }

  get nodeName() {
    return this.localName.toUpperCase();
  }

  setAttribute(name, value) {
    (this.#attributes ??= new Map()).set(name, String(value));
  }

  getAttribute(name) {
    return this.#attributes?.get(name) ?? null;
  }

  hasAttribute(name) {
    return this.#attributes?.has(name) ?? false;
  }

  removeAttribute(name) {
    this.#attributes?.delete(name);
  }

  set id(value) {
    this.setAttribute('id', value);
  }

  get id() {
    return this.getAttribute('id') ?? '';
  }

  get outerHTML() {
    let html = `<${this.localName}`;
    if (this.#attributes !== null) {
      for (const [name, value] of this.#attributes) {
        html += ` ${name}="${escapeAttribute(value)}"`;
      }
    }
    if (VOID.has(this.localName)) {
      return `${html}>`;
    }
    return `${html}>${this.innerHTML}</${this.localName}>`;
  }
}

class MiniText extends MiniNode {
  constructor(ownerDocument, data) {
    super(ownerDocument, 3);
    this.data = data;
  }

  get nodeValue() {
    return this.data;
  }

  set nodeValue(value) {
    this.data = String(value);
  }

  get textContent() {
    return this.data;
  }

  set textContent(value) {
    this.data = String(value);
  }

  get outerHTML() {
    return escapeText(this.data);
  }
}

class MiniComment extends MiniNode {
  constructor(ownerDocument, data) {
    super(ownerDocument, 8);
    this.data = data;
  }

  get nodeValue() {
    return this.data;
  }

  get textContent() {
    return this.data;
  }

  set textContent(value) {
    this.data = String(value);
  }

  get outerHTML() {
    return `<!--${this.data}-->`;
  }
}

class MiniFragment extends MiniParent {
  constructor(ownerDocument) {
    super(ownerDocument, 11);
  }
}

export class MiniDocument extends MiniParent {
  defaultView = {};

  constructor(url = 'http://localhost/') {
    super(null, 9);
    this.ownerDocument = this;
    this.location = new URL(url);
    this.documentElement = this.appendChild(this.createElement('html'));
    this.head = this.documentElement.appendChild(this.createElement('head'));
    this.body = this.documentElement.appendChild(this.createElement('body'));
  }

  createElement(localName) {
    return new MiniElement(this, localName);
  }

  createElementNS(_namespace, localName) {
    return new MiniElement(this, localName);
  }

  createTextNode(data) {
    return new MiniText(this, data);
  }

  createComment(data) {
    return new MiniComment(this, data);
  }

  createDocumentFragment() {
    return new MiniFragment(this);
  }

  getElementById(id) {
    for (const element of this.descendants()) {
      if (element.getAttribute('id') === id) {
        return element;
      }
    }
    return null;
  }

  getElementsByTagName(localName) {
    return this.querySelectorAll(localName);
  }
}

/**
 * A tree with no document around it at all: a root that is nothing but a
 * parent, that says it is connected, and that serializes as its children.
 */
export function createFragmentRoot(doc) {
  const root = new MiniFragment(doc);
  root.standsForDocument = true;
  return root;
}
