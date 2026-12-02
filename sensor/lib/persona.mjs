// The machine the traps pretend to be. Kept consistent across protocols so the lie holds together.
export const HOST = process.env.TRAP_HOSTNAME || 'db-prod-03';
export const OS = 'Ubuntu 22.04.4 LTS';
export const KERNEL = 'Linux db-prod-03 5.15.0-105-generic #115-Ubuntu SMP Mon Apr 15 09:52:04 UTC 2024 x86_64 x86_64 x86_64 GNU/Linux';
/** Passwords that "work", so bots reach the fake shell and show what they came to do. */
export const WEAK = new Set(['root', 'admin', '123456', 'password', '12345678', 'toor', '1234', 'ubuntu', 'test', 'admin123', 'P@ssw0rd', 'qwerty']);
export const accepts = (user, pass) => ['root', 'admin', 'ubuntu'].includes(user) && WEAK.has(pass);
