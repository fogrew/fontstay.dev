import { readFileSync } from 'node:fs';
import { minifySync } from 'rolldown/experimental';

const SUFFIX = '?minified-expression';

export function minifiedExpression() {
  return {
    name: 'fontstay:minified-expression',
    enforce: 'pre',
    resolveId(source, importer) {
      if (!source.endsWith(SUFFIX)) return null;
      const path = new URL(
        source.slice(0, -SUFFIX.length),
        `file:///${importer?.replaceAll('\\', '/') ?? ''}`,
      );
      return `\0minified:${decodeURIComponent(path.pathname.replace(/^\/([A-Za-z]:)/, '$1'))}`;
    },
    load(id) {
      if (!id.startsWith('\0minified:')) return null;
      const file = id.slice('\0minified:'.length);
      this.addWatchFile(file);
      const body = readFileSync(file, 'utf8').replace(/^export /m, '');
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
