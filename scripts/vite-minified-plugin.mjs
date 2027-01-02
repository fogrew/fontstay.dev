import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { minifySync } from 'rolldown/experimental';

const SUFFIX = '?minified-expression';

export function minifiedExpression() {
  return {
    name: 'fontstay:minified-expression',
    enforce: 'pre',
    resolveId(source, importer) {
      if (!source.endsWith(SUFFIX) || !importer) return null;
      const file = resolve(dirname(importer.split('?')[0]), source.slice(0, -SUFFIX.length));
      return `\0minified:${file}`;
    },
    load(id) {
      if (!id.startsWith('\0minified:')) return null;
      const file = id.slice('\0minified:'.length);
      this.addWatchFile(file);
      const body = readFileSync(file, 'utf8').replace(/^export /gm, '');
      const wrapped = `(() => {\n${body}\nreturn fontstayCollect;\n})()`;
      const { code, errors } = minifySync('collector.js', `const e = ${wrapped};`, {
        compress: true,
        mangle: true,
        codegen: { removeWhitespace: true },
      });
      if (errors.length) throw new Error(errors.map((error) => error.message).join('\n'));
      const expression = code.replace(/^const e=/, '').replace(/;$/, '');
      return `export default ${JSON.stringify(expression)};`;
    },
  };
}
