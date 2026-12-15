const ts = require('./parser.cjs');

const runners = new Set(['@jest/globals', 'vitest']);
const functions = new Set(['it', 'test', 'describe', 'suite', 'fit', 'fdescribe', 'xit', 'xdescribe', 'xtest']);
const modifiers = new Set(['skip', 'only', 'concurrent', 'sequential', 'fails', 'failing', 'shuffle']);
const factories = new Set(['each', 'for', 'skipIf', 'runIf']);

function bind(source) {
  const options = { noResolve: true, noLib: true, allowJs: true, types: [] };
  const host = ts.createCompilerHost(options);
  host.getSourceFile = () => source;
  host.fileExists = () => false;
  host.readFile = () => undefined;
  return ts.createProgram([source.fileName], options, host).getTypeChecker();
}

function resolveName(root, checker) {
  const decl = checker.getSymbolAtLocation(root)?.declarations?.[0];
  if (!decl) return root.text;
  if (ts.isImportSpecifier(decl) || ts.isNamespaceImport(decl)) {
    const imp = ts.findAncestor(decl, ts.isImportDeclaration);
    if (!runners.has(imp.moduleSpecifier.text)) return;
    return ts.isNamespaceImport(decl) ? '*' : (decl.propertyName ?? decl.name).text;
  }
  const binding = ts.isBindingElement(decl);
  const init = (binding ? decl.parent.parent : decl).initializer;
  if (init && ts.isCallExpression(init) && ts.isIdentifier(init.expression)
      && init.expression.text === 'require' && runners.has(init.arguments[0]?.text)) {
    return binding ? (decl.propertyName ?? decl.name).text : '*';
  }
}

function chain(expression) {
  const parts = [];
  while (!ts.isIdentifier(expression)) {
    if (ts.isParenthesizedExpression(expression) || ts.isAsExpression(expression) || ts.isNonNullExpression(expression)) {
      expression = expression.expression;
      continue;
    }
    const factory = ts.isCallExpression(expression) || ts.isTaggedTemplateExpression(expression);
    if (ts.isCallExpression(expression)) expression = expression.expression;
    else if (ts.isTaggedTemplateExpression(expression)) expression = expression.tag;
    let name;
    if (ts.isPropertyAccessExpression(expression)) name = expression.name;
    if (ts.isElementAccessExpression(expression) && ts.isStringLiteralLike(expression.argumentExpression)) {
      name = expression.argumentExpression;
    }
    if (!name || factory !== factories.has(name.text)) return;
    parts.unshift(name);
    expression = expression.expression;
  }
  return { root: expression, parts };
}

module.exports = function disabledTests(source) {
  if (!/\b(?:skip|only|xit|xdescribe|xtest|fit|fdescribe)\b|\\u/.test(source.text)) return [];
  let checker;
  const findings = [];
  const suites = [];
  function inspect(call) {
    const path = chain(call.expression);
    if (!path) return;
    const { root, parts } = path;
    checker ??= bind(source);
    let name = resolveName(root, checker);
    const base = name === '*' ? parts.shift() : root;
    if (name === '*') name = base?.text;
    if (!functions.has(name) || parts.some(p => !modifiers.has(p.text) && !factories.has(p.text))) return;
    const alias = /^[xf]/.test(name);
    const modifier = alias ? base : parts.find(p => p.text === 'skip' || p.text === 'only');
    const title = call.arguments[0];
    const label = title && ts.isStringLiteralLike(title) ? title.text : title?.getText(source);
    if (modifier) findings.push({
      start: modifier.getStart(source),
      key: JSON.stringify([suites, name, ...parts.map(p => p.text), label]),
      message: alias
        ? 'Replace ' + name + ' with ' + name.slice(1) + ' to run the normal suite.'
        : 'Remove .' + modifier.text + ' so the full suite runs.',
    });
    if (name.endsWith('describe') || name === 'suite') return label ?? '';
  }
  function visit(node) {
    const suite = ts.isCallExpression(node) ? inspect(node) : undefined;
    if (suite !== undefined) suites.push(suite);
    ts.forEachChild(node, visit);
    if (suite !== undefined) suites.pop();
  }
  visit(source);
  return findings;
};
