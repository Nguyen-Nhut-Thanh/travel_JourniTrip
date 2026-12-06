import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const reportDir = dirname(fileURLToPath(import.meta.url));
const root = resolve(reportDir, '..');
const venv = join(root, 'apps/ai/.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
const python = process.env.AI_REPORT_PYTHON || process.env.AI_PYTHON || venv;
if (python === venv && !existsSync(venv)) {
  console.error('Chưa có môi trường Python AI. Chạy npm run setup --workspace=ai trước.');
  process.exit(1);
}
const args = process.argv.slice(2);
const setup = args[0] === '--setup';
const command = setup
  ? ['-m', 'pip', 'install', '-r', join(reportDir, 'requirements.txt')]
  : ['-X', 'utf8', join(reportDir, 'generate_report.py'), ...args];
const child = spawn(python, command, { cwd: root, stdio: 'inherit' });
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => child.kill(signal));
child.on('error', error => { console.error(error.message); process.exitCode = 1; });
child.on('exit', code => { process.exitCode = code ?? 1; });
