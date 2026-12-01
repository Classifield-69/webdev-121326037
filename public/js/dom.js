// Малък помощник за елементи. Текстът влиза само като текстов възел (append),
// никога като innerHTML: заглавие на събитие като „<img onerror=…>“ остава текст.
export function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attrs)) {
    if (value === false || value === null || value === undefined) continue;
    node.setAttribute(name, value === true ? '' : String(value));
  }
  node.append(...children.filter((c) => c !== null && c !== undefined && c !== false));
  return node;
}
