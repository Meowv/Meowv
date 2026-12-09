import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vue from 'eslint-plugin-vue';
import tseslint from 'typescript-eslint';

const src = fileURLToPath(new URL('./src/', import.meta.url));
const privateFeatureEntry = '^@/features/[^/]+/(?!index(?:\\.ts)?$).+';
const sharedLayers = ['^@/(?:app|features)(?:/|$)'];
const coreLayers = [...sharedLayers, '^@/shared/ui(?:/|$)'];

function restricted(...regexes) {
  return [
    'error',
    {
      patterns: regexes.map((regex) => ({
        regex,
        message: 'Use a public feature entry or move the shared contract into a lower layer.',
      })),
    },
  ];
}

function hasPrivateFeatureTarget(from, to) {
  return (
    from[0] === 'features' &&
    to[0] === 'features' &&
    from[1] !== to[1] &&
    to.length > 2 &&
    !(to.length === 3 && /^index(?:\.ts)?$/.test(to[2]))
  );
}

function forbiddenLayer(from, to) {
  if (!['shared', 'core'].includes(from[0])) return false;
  return (
    ['app', 'features'].includes(to[0]) ||
    (from[0] === 'core' && to[0] === 'shared' && to[1] === 'ui')
  );
}

// no-restricted-imports handles static alias imports. Resolve relative paths and lazy imports here.
const moduleBoundary = {
  meta: {
    schema: [],
    messages: {
      boundary: 'Use a public feature entry or move the shared contract into a lower layer.',
    },
  },
  create(context) {
    const filename = context.filename;
    const from = path.relative(src, filename).split(path.sep);

    function check(node, includeAlias) {
      const value = node?.value;
      if (typeof value !== 'string') return;
      const alias = value.startsWith('@/');
      if ((!alias && !value.startsWith('.')) || (alias && !includeAlias)) return;
      const absolute = alias
        ? path.resolve(src, value.slice(2))
        : path.resolve(path.dirname(filename), value);
      const to = path.relative(src, absolute).split(path.sep);
      if (forbiddenLayer(from, to) || hasPrivateFeatureTarget(from, to)) {
        context.report({ node, messageId: 'boundary' });
      }
    }

    return {
      ImportDeclaration: (node) => check(node.source, false),
      ExportNamedDeclaration: (node) => check(node.source, false),
      ExportAllDeclaration: (node) => check(node.source, false),
      ImportExpression: (node) => check(node.source, true),
      TSImportType: (node) => check(node.source ?? node.argument?.literal, true),
    };
  },
};

export default [
  { ignores: ['dist/**', 'node_modules/**'] },
  ...vue.configs['flat/base'],
  { files: ['**/*.ts'], languageOptions: { parser: tseslint.parser } },
  {
    files: ['**/*.vue'],
    languageOptions: { parserOptions: { parser: tseslint.parser } },
  },
  {
    files: ['src/**/*.{ts,vue}'],
    plugins: { meowvOS: { rules: { 'module-boundary': moduleBoundary } } },
    rules: { 'meowvOS/module-boundary': 'error', 'no-control-regex': 'error' },
  },
  {
    files: ['src/shared/**/*.{ts,vue}'],
    rules: { 'no-restricted-imports': restricted(...sharedLayers) },
  },
  {
    files: ['src/core/**/*.{ts,vue}'],
    rules: { 'no-restricted-imports': restricted(...coreLayers) },
  },
  {
    files: ['src/features/**/*.{ts,vue}'],
    rules: { 'no-restricted-imports': restricted(privateFeatureEntry) },
  },
];
