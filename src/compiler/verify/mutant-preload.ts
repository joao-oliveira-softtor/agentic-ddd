// Bun preload: troca os corpos-alvo por `{}` em memória e grava o marcador.
// Não importa nada do pacote: roda no processo do `bun test` do projeto.
import { readFileSync, writeFileSync } from 'node:fs';
import { basename, extname } from 'node:path';

interface Spec {
  ranges: { file: string; start: number; end: number }[];
  marker: string;
}
const LOADERS: Record<string, 'ts' | 'tsx' | 'js' | 'jsx'> = {
  '.ts': 'ts',
  '.mts': 'ts',
  '.cts': 'ts',
  '.tsx': 'tsx',
  '.js': 'js',
  '.mjs': 'js',
  '.cjs': 'js',
  '.jsx': 'jsx',
};
const norm = (p: string) =>
  p.replaceAll('\\', '/').replace(/^[A-Z]:/, (d) => d.toLowerCase());
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Mesmo nome da constante MUTANT_ENV em exercise.ts.
const spec = JSON.parse(process.env.AGENTIC_DDD_MUTANT!) as Spec;
const targets = spec.ranges.filter(
  (r, i) => spec.ranges.findIndex((x) => x.file === r.file) === i,
);

Bun.plugin({
  name: 'agentic-ddd-mutant',
  setup(build) {
    // Filtro só pelo nome (barato); o caminho inteiro é conferido no callback.
    const names = targets.map((t) => escapeRe(basename(t.file))).join('|');
    build.onLoad({ filter: new RegExp(`(${names})$`) }, ({ path }) => {
      let contents = readFileSync(path, 'utf8');
      const mine = spec.ranges
        .filter((r) => norm(r.file) === norm(path))
        .sort((a, b) => b.start - a.start);
      for (const r of mine)
        contents = `${contents.slice(0, r.start)}{}${contents.slice(r.end)}`;
      if (mine.length) writeFileSync(spec.marker, 'applied');
      return { contents, loader: LOADERS[extname(path)] ?? 'ts' };
    });
  },
});
