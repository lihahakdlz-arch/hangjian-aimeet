const { spawnSync } = require('node:child_process');

const [python, helper, destination] = process.argv.slice(2);
let input = '';
process.stdin.setRawMode(true);
process.stderr.write('Ready for transfer JSON on stdin.\n');
process.stdin.setEncoding('utf8');
process.stdin.on('data', chunk => {
  input += chunk;
  const end = input.search(/[\r\n]/);
  if (end < 0) return;
  process.stdin.setRawMode(false);
  process.stdin.pause();
  const result = spawnSync(python, [helper, 'materialize', destination], {
    input: input.slice(0, end), stdio: ['pipe', 'inherit', 'inherit'], timeout: 15000,
  });
  if (result.error) console.error(result.error.message);
  process.exitCode = result.status ?? 1;
});
