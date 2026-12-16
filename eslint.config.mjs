import js from '@eslint/js'
import tseslint from 'typescript-eslint'

const MSG_NUCLEO = 'El núcleo es TypeScript puro (DEMO_SPEC §2): sin react, next, alias @/ ni dependencias fuera de xlsx y decimal.js.'

export default tseslint.config(
  { ignores: ['dist', 'entregas', 'node_modules'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,

  // Núcleo (código de producción): sin React, Next, @/, APIs del navegador, Math.random ni Date.now.
  {
    files: ['packages/nucleo/src/**/*.ts'],
    ignores: ['**/*.test.ts'],
    rules: {
      'no-restricted-imports': ['error', {
        patterns: [{ regex: '^(?!\\.{1,2}/|decimal\\.js$|xlsx$).+', message: MSG_NUCLEO }],
      }],
      'no-restricted-globals': ['error',
        ...['window', 'document', 'localStorage', 'sessionStorage', 'navigator', 'fetch', 'location', 'alert'].map((name) => ({
          name, message: 'API del navegador: no va en el núcleo (se inyecta por un puerto).',
        })),
      ],
      'no-restricted-properties': ['error',
        { object: 'Math', property: 'random', message: 'El azar se inyecta (puertos/azar.ts).' },
        { object: 'Date', property: 'now', message: 'El reloj se inyecta (puertos/reloj.ts).' },
      ],
      'no-restricted-syntax': ['error', {
        selector: "NewExpression[callee.name='Date'][arguments.length=0]",
        message: 'new Date() sin argumentos lee el reloj del sistema: usá el puerto Reloj.',
      }],
    },
  },
  // Tests del núcleo: pueden usar node:*, pero tampoco React, Next ni @/.
  {
    files: ['packages/nucleo/src/**/*.test.ts'],
    rules: {
      'no-restricted-imports': ['error', {
        patterns: [{ regex: '^(react|react-dom|next)(/|$)|^@/', message: MSG_NUCLEO }],
      }],
    },
  },
)
