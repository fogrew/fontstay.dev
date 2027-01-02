window.measureSystemUi = (families, scripts, words) => {
  const probe = document.createElement('span');
  probe.style.cssText =
    'font-size:1000px;font-weight:400;white-space:pre;position:absolute;left:0;top:0;';
  document.body.append(probe);
  const width = (family, text) => {
    probe.style.fontFamily = family;
    probe.textContent = text;
    return probe.getBoundingClientRect().width;
  };
  const out = {};
  for (const family of families) {
    const widths = {};
    for (const [script, points] of Object.entries(scripts)) {
      widths[script] = points.map((point) => width(family, String.fromCodePoint(point)));
    }
    const split = {};
    for (const [script, [left, right]] of Object.entries(words)) {
      split[script] = {
        whole: width(family, `${left} ${right}`),
        left: width(family, left),
        right: width(family, right),
        space: width(family, ' '),
      };
    }
    out[family] = { widths, split };
  }
  probe.remove();
  return out;
};
