// Safe DOM builder — no innerHTML, no eval.

export type ElAttrs = Record<string, string | number | boolean | ((ev: Event) => void) | undefined | null>

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs?: ElAttrs,
  ...children: (Node | string | number | false | null | undefined)[]
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v === undefined || v === null || v === false) continue
      if (k.startsWith('on') && typeof v === 'function') {
        node.addEventListener(k.slice(2).toLowerCase(), v as EventListener)
      } else if (k === 'class' || k === 'className') {
        node.className = String(v)
      } else if (v === true) {
        node.setAttribute(k, '')
      } else {
        node.setAttribute(k, String(v))
      }
    }
  }
  for (const child of children) {
    if (child === null || child === undefined || child === false) continue
    node.appendChild(child instanceof Node ? child : document.createTextNode(String(child)))
  }
  return node
}

export function clear(node: Element): void {
  node.replaceChildren()
}
