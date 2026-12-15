const ts = require('./parser.cjs');

const COMMENT = 'no-new-comments';
const SUPPRESSION = 'no-new-suppressions';
const directive = /^(?:eslint-disable(?:-next-line|-line)?\b|@ts-(?:ignore|expect-error|nocheck))/i;
const approval = /^ratchet-ignore:\s*([\w.-]+)\s*\|\s*([^|]+)\|\s*expires:(\d{4}-\d{2}-\d{2})\s*\|\s*approved-by:@[\w-]+$/;

function approved(text, rule) {
  const match = approval.exec(text);
  if (!match || !match[2].trim()) return false;
  if (rule === SUPPRESSION && match[1] !== SUPPRESSION) return false;
  if (rule === COMMENT && [SUPPRESSION, 'no-disabled-tests'].includes(match[1])) return false;
  const expiry = new Date(match[3]);
  return expiry >= new Date(new Date().toISOString().slice(0, 10))
    && expiry.toISOString().startsWith(match[3]);
}

function isPublic(node) {
  const has = (n, kind) => n.modifiers?.some(m => m.kind === kind);
  if (has(node, ts.SyntaxKind.ExportKeyword)) return true;
  const parent = node.parent;
  return parent && (ts.isClassLike(parent) || ts.isInterfaceDeclaration(parent) || ts.isEnumDeclaration(parent))
    && has(parent, ts.SyntaxKind.ExportKeyword)
    && !has(node, ts.SyntaxKind.PrivateKeyword)
    && !has(node, ts.SyntaxKind.ProtectedKeyword)
    && !(node.name && ts.isPrivateIdentifier(node.name));
}

function suppressionTarget(source, start, next, text) {
  const inline = text.startsWith('eslint-disable-line');
  const line = source.getLineAndCharacterOfPosition(inline ? start : next).line;
  const starts = source.getLineStarts();
  return source.text.slice(inline ? starts[line] : next, inline ? start : starts[line + 1]).trim();
}

module.exports = function comments(source) {
  const findings = { [COMMENT]: [], [SUPPRESSION]: [] };
  const scanner = ts.createScanner(ts.ScriptTarget.Latest, false);
  const publicDocs = new Set();
  const firstToken = source.getStart(source);

  function check(start, raw, next) {
    const body = raw.startsWith('//') ? raw.replace(/^\/\/\/?/, '').trim()
      : raw.slice(2, -2).replace(/^\s*\*+\s?/gm, '').trim();
    if (/^https?:\/\/\S+$/.test(body)) return;
    const directives = body.split(/[\n\r\u2028\u2029]/).map(line => line.trim()).filter(line => directive.test(line));
    const suppression = directives.length > 0;
    const rule = suppression ? SUPPRESSION : COMMENT;
    const exception = /\bratchet-ignore\b/.test(body);
    const key = suppression ? JSON.stringify([raw, suppressionTarget(source, start, next, body)]) : raw;
    if (exception) {
      const text = suppression ? body.replace(/^.*?\s+--\s+/, '') : body;
      if (directives.length > 1 || !approved(text, rule)) findings[rule].push({
        start, key, always: true,
        message: 'Invalid or expired exception. Specify the matching rule, reason, expiry and @approver.',
      });
      return;
    }
    if (suppression) {
      const reason = directives.length === 1 && /^@ts-expect-error(?:\s*:\s*|\s+)(.+)$/.exec(directives[0])?.[1];
      if (reason && reason.match(/[\p{L}\p{N}]/gu)?.length >= 3) return;
      findings[rule].push({ start, key, message: 'Fix the underlying issue or justify the expected type error.' });
      return;
    }
    if (start < firstToken && /^!?\s*(?:@license\b|SPDX-License-Identifier:|copyright\b)/i.test(body)) return;
    if (publicDocs.has(start) && !/@(?:internal|private|protected)\b/.test(body)) return;
    findings[rule].push({ start, key, message: 'Express intent in names or types, or document the public API.' });
  }

  function visit(node) {
    if (ts.isJSDoc(node)) return;
    if (node.jsDoc && isPublic(node)) {
      for (const doc of node.jsDoc) publicDocs.add(doc.pos);
    }
    if (!ts.isToken(node)) return node.getChildren(source).forEach(visit);
    const next = node.getStart(source);
    if (next <= node.pos) return;
    scanner.setText(source.text, node.pos, next - node.pos);
    for (let kind = scanner.scan(); kind !== ts.SyntaxKind.EndOfFileToken; kind = scanner.scan()) {
      if (ts.isComment(kind)) check(scanner.getTokenStart(), scanner.getTokenText(), next);
    }
  }

  visit(source);
  return findings;
};
