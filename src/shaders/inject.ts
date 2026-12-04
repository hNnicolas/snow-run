/** Adds GLSL right after (or before) a built-in three.js chunk `#include <name>`. */
export function inject(src: string, chunk: string, code: string, before = false) {
  const tag = `#include <${chunk}>`;
  return src.replace(tag, before ? `${code}\n${tag}` : `${tag}\n${code}`);
}
