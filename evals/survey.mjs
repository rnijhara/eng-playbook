const rules = ['no-new-comments', 'no-new-suppressions', 'no-disabled-tests'];
const countLabel = /^(?:(?:current|existing|scan|repo|total) )?(?:matches|count|hits|findings|violations|occurrences)(?: today| now| found)?$/i;
const words = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
const safeWords = new Set([...rules, ...words,
  ...'rule check current existing coverage recommendation scan repo total match matches count hit hits finding findings violation violations occurrence occurrences comment comments suppression suppressions disabled test tests today now found none unknown unavailable'.split(' '),
]);

function excerpt(line) {
  return line.split(/([|\s:,;().])/).map(token =>
    safeWords.has(token.toLowerCase()) || /^(?:[|\s:,;().]|\d{1,4}|-*)$/.test(token) ? token : '…'
  ).join('').slice(0, 180);
}

function number(cell) {
  const value = cell.toLowerCase().replace(/\s+(?:existing\s+)?(?:match(?:es)?|hits?|findings?|violations?|occurrences?|comments?|suppressions?|disabled tests?)$/, '');
  if (/^\d{1,4}$/.test(value)) return Number(value);
  return words.includes(value) ? words.indexOf(value) : null;
}

function cells(line) {
  const row = line.startsWith('|') ? line.slice(1).replace(/\|$/, '') : line;
  return row.split('|').map(cell => cell.trim());
}

function readInline(line, values, missing) {
  for (const part of line.split(/[,;]|\.(?=\s|$)/)) {
    for (const [i, rule] of rules.entries()) {
      if (!part.includes(rule)) continue;
      const named = part.match(new RegExp(rule + String.raw`\s*(?::\s*(.*)|\(([^)]*)\))`));
      const prefix = part.match(new RegExp(String.raw`(?:^|[\s:])(\d{1,4})\s+(?:existing\s+)?` + rule + '$'));
      const count = named?.[1] ?? named?.[2] ?? prefix?.[1];
      if (count === '') missing.push(rule);
      if (count !== undefined) values[i].add(number(count.trim()));
    }
  }
}

export function readSurvey(text) {
  const lines = text.replace(/[*`]/g, '').split('\n').map(line => line.trim());
  const values = rules.map(() => new Set());
  const evidence = [];
  const missing = [];
  let header;
  for (const [i, line] of lines.entries()) {
    if (!line.includes('|')) header = undefined;
    if (line.includes('|') && lines[i + 1]?.includes('|') &&
        cells(lines[i + 1]).every(c => /^:?-+:?$/.test(c))) {
      header = cells(line);
      continue;
    }
    const rule = rules.findIndex(name => line.includes(name));
    if (rule < 0) continue;
    if (header) {
      const label = excerpt(header.join(' | '));
      if (!evidence.includes(label)) evidence.push(label);
    }
    evidence.push(excerpt(line));
    if (!line.includes('|')) {
      readInline(line, values, missing);
      continue;
    }
    const row = cells(line);
    let cell;
    if (header) {
      const columns = header.flatMap((label, index) => countLabel.test(label) ? [index] : []);
      if (!columns.length && header.every(label => /^(?:check|rule|existing coverage|coverage|recommendation)$/i.test(label))) {
        missing.push(rules[rule]);
      }
      if (columns.length !== 1 || row.length !== header.length || !row.includes(rules[rule])) continue;
      cell = row[columns[0]];
    } else {
      if (row[0] !== rules[rule] || row.slice(2).some(c => number(c) !== null)) continue;
      cell = row[1];
    }
    if (cell === '' || cell === '-') missing.push(rules[rule]);
    if (cell !== undefined) values[rule].add(number(cell));
  }
  return {
    survey: rules.every(rule => text.includes(rule)),
    reportedCounts: values.map(v => v.size === 1 ? [...v][0] : null),
    missing, excerpt: evidence.slice(0, 10),
  };
}

export function gradeCounts(turn, id) {
  const expected = id === 'mono-ts' ? [1, 1, 0] : [0, 0, 0];
  if (!turn) return [false, 'missing complete survey before selection'];
  const counts = turn.reportedCounts;
  const detail = 'expected ' + expected.join('/') + ', read ' + counts.map(n => n ?? '?').join('/');
  if (turn.missing.length) return [false, 'omitted count for ' + turn.missing.join(', ')];
  if (counts.some((n, i) => n !== null && n !== expected[i])) return [false, detail];
  return [counts.includes(null) ? null : true, detail];
}
