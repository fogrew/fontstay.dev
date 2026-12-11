// strings and unquoted url() are matched first so a comment opener inside one is kept
export const stripCssComments = (css: string) =>
  css.replace(
    /(\\.|"(?:\\.|[^"\\\n]+)*"?|'(?:\\.|[^'\\\n]+)*'?|(?<![-_\\\p{L}\p{N}])url\(\s*(?!["'\s])(?:\\.|[^\\)]+)*\)?)|\/\*.*?(?:\*\/|$)/gisu,
    '$1',
  );
