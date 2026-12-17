import { defineConfig } from '@agentic-ddd/compiler';
export default defineConfig({
  mirrors: [],
  modules: [{ name: 'tasks', path: 'app', text: 'tasks.agentic' }],
  verify: {
    test: ['bun', 'test'],
    commands: {
      typecheck: ['bun', 'node_modules/typescript/bin/tsc', '--noEmit', '--project', 'tsconfig.json'],
    },
  },
});
