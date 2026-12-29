// Sobe servidor (com recarga) e Vite juntos.
import { spawn } from 'node:child_process'
const run = (cmd: string, args: string[]) => spawn(cmd, args, { stdio: 'inherit', shell: process.platform === 'win32' })
const procs = [run('node', ['--watch', 'server/index.ts']), run('npx', ['vite'])]
const stop = () => { procs.forEach(p => p.kill()); process.exit() }
process.on('SIGINT', stop)
process.on('SIGTERM', stop)
