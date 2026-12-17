// Preloaded through NODE_OPTIONS=--import by scripts/run-project-tools-coverage.ts.
// Project Tools tests run the built `wp-typia` CLI in child `node` processes,
// which `bun test --coverage` does not see. This records V8 block coverage in
// those CLI processes and keeps only the Project Tools build, in the format
// NODE_V8_COVERAGE writes, so `c8 report` can map it back to `src` through the
// build's source maps. NODE_V8_COVERAGE alone also records TypeScript and
// every other dependency, about ten times the size.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const outputDirectory = process.env.WP_TYPIA_CLI_COVERAGE_DIR;
const entrypoint = process.argv[1] ?? '';

// Other node processes, such as generated project builds, run without a
// profiler.
if (
  outputDirectory &&
  /[\\/]wp-typia[\\/]bin[\\/]wp-typia\.js$/u.test(entrypoint)
) {
  const repoRoot = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    '..',
  );
  const projectToolsBuild =
    pathToFileURL(
      path.join(repoRoot, 'packages', 'wp-typia-project-tools', 'dist'),
    ).href + '/';
  const { Session } = await import('node:inspector');
  const session = new Session();
  session.connect();
  session.post('Profiler.enable');
  session.post('Profiler.startPreciseCoverage', {
    callCount: true,
    detailed: true,
  });
  process.on('exit', () => {
    // A session on the same thread answers synchronously, so the callback
    // still runs while the process exits.
    session.post('Profiler.takePreciseCoverage', (error, coverage) => {
      if (error) {
        return;
      }
      const result = coverage.result.filter(({ url }) =>
        url.startsWith(projectToolsBuild),
      );
      if (result.length === 0) {
        return;
      }
      fs.mkdirSync(outputDirectory, { recursive: true });
      fs.writeFileSync(
        path.join(
          outputDirectory,
          `coverage-${process.pid}-${Date.now()}-${Math.random()
            .toString(36)
            .slice(2)}.json`,
        ),
        JSON.stringify({ result }),
      );
    });
  });
}
