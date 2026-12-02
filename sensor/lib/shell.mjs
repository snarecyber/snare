// A pretend shell. Every line is recorded and answered from a script; nothing is ever executed and nothing
// is ever downloaded (a wget/curl gets a timeout message, and the URL is kept as evidence).
import { classifyShell } from './classify.mjs';
import { clean } from './guard.mjs';
import { HOST, KERNEL, OS } from './persona.mjs';

const PROMPT = `root@${HOST}:~# `;
const OUT = {
  'uname -a': KERNEL, uname: 'Linux', 'uname -m': 'x86_64', 'uname -r': '5.15.0-105-generic',
  whoami: 'root', id: 'uid=0(root) gid=0(root) groups=0(root)', pwd: '/root', hostname: HOST,
  nproc: '4', 'cat /etc/os-release': `PRETTY_NAME="${OS}"\nNAME="Ubuntu"\nVERSION_ID="22.04"\nID=ubuntu`,
  'cat /proc/cpuinfo': 'processor\t: 0\nvendor_id\t: GenuineIntel\nmodel name\t: Intel(R) Xeon(R) CPU E5-2680 v4 @ 2.40GHz\ncpu cores\t: 4',
  'free -m': '               total        used        free      shared  buff/cache   available\nMem:            7951        1204        5310          12        1436        6460\nSwap:           2047           0        2047',
  uptime: ' 03:12:44 up 41 days,  6:02,  1 user,  load average: 0.08, 0.05, 0.01', w: ' 03:12:44 up 41 days,  6:02,  1 user,  load average: 0.08, 0.05, 0.01',
  ls: 'backup.sql  deploy.sh  snap', 'ls -la': 'total 32\ndrwx------  5 root root 4096 Nov 28 10:02 .\ndrwxr-xr-x 19 root root 4096 Oct 17 08:11 ..\n-rw-------  1 root root 1844 Nov 30 22:41 .bash_history\n-rw-r--r--  1 root root 3106 Oct 15  2021 .bashrc\n-rw-r--r--  1 root root  912 Nov 28 10:02 backup.sql\n-rwxr-xr-x  1 root root  377 Nov 20 14:15 deploy.sh\ndrwx------  2 root root 4096 Oct 17 08:15 .ssh',
};

function answer(cmd) {
  const c = cmd.trim();
  if (!c) return '';
  if (OUT[c] !== undefined) return OUT[c];
  const word = c.split(/\s+/)[0];
  if (word === 'echo') return c.slice(5).replace(/^["']|["']$/g, '');
  if (['cd', 'export', 'unset', 'history', 'chmod', 'chattr', 'rm', 'mkdir', 'touch', 'kill', 'pkill', 'sleep', 'ulimit', 'crontab'].includes(word)) return '';
  if (word === 'wget') return `--${new Date().toISOString().slice(0, 19).replace('T', ' ')}--  ${c.split(/\s+/).find((x) => /^https?:/.test(x)) ?? ''}\nConnecting... failed: Connection timed out.\nRetrying.`;
  if (word === 'curl') return 'curl: (28) Failed to connect: Connection timed out';
  if (/busybox/.test(word)) { const a = c.split(/\s+/)[1]; return a ? `${a}: applet not found` : 'BusyBox v1.30.1 (Ubuntu 1:1.30.1-7ubuntu3) multi-call binary.'; }
  if (word === 'cat') return `cat: ${c.split(/\s+/)[1] ?? ''}: No such file or directory`;
  return `-bash: ${word}: command not found`;
}

/**
 * Wire a shell to a byte stream. `write` sends text, `onLine(cmd, labels)` is called per command, `end()` closes.
 * Handles echo, backspace and both \r and \n line endings.
 */
export function attachShell({ write, onLine, end, motd = true }) {
  let buf = '';
  if (motd) write(`Welcome to ${OS} (GNU/Linux 5.15.0-105-generic x86_64)\r\n\r\nLast login: ${new Date(Date.now() - 86_400_000).toUTCString()} from 10.0.3.14\r\n`);
  write(PROMPT);
  return (chunk) => {
    for (const ch of chunk.toString('latin1')) {
      if (ch === '\r' || ch === '\n') {
        if (ch === '\n' && buf === '' ) continue;
        const line = clean(buf, 1000); buf = '';
        write('\r\n');
        for (const part of line.split(/;|&&|\|\|/).map((x) => x.trim()).filter(Boolean)) {
          if (/^(exit|logout|quit)$/.test(part)) { onLine(part, { sev: 0, tags: [], ttps: [] }); end(); return; }
        }
        if (line.trim()) onLine(line, classifyShell(line));
        const out = line.split(/;|&&/).map((p) => answer(p.split('|')[0])).filter(Boolean).join('\n');
        if (out) write(out.replace(/\n/g, '\r\n') + '\r\n');
        write(PROMPT);
      } else if (ch === '\x7f' || ch === '\b') { if (buf) { buf = buf.slice(0, -1); write('\b \b'); } }
      else if (ch === '\x03') { buf = ''; write('^C\r\n' + PROMPT); }
      else if (ch >= ' ' || ch === '\t') { buf += ch; write(ch); }
    }
  };
}

/** One-shot command (ssh exec): the scripted answer only. */
export const runOnce = (cmd) => cmd.split(/;|&&/).map((p) => answer(p.split('|')[0])).filter(Boolean).join('\n');
