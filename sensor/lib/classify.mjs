// Rule-based labels for what the attacker tried. Severity 1 = recon, 2 = intrusion attempt, 3 = takeover / theft.
// MITRE ATT&CK technique IDs are attached where the match is unambiguous.
const R = (re, sev, tags, ttps = []) => ({ re, sev, tags, ttps });

const SHELL = [
  R(/docker|containerd|\/var\/run\/docker\.sock/i, 2, ['container-abuse'], ['T1610']),
  R(/(wget|curl)\s+\S+.*\|\s*(ba)?sh|(wget|curl)\s+-?\S*\s*https?:\/\//i, 3, ['dropper'], ['T1105']),
  R(/xmrig|minerd|stratum\+tcp|c3pool|nanopool|monero/i, 3, ['cryptominer'], ['T1496']),
  R(/authorized_keys/i, 3, ['ssh-key-implant'], ['T1098.004']),
  R(/crontab|\/etc\/cron/i, 3, ['persistence'], ['T1053.003']),
  R(/chmod\s+\+?7?77|chmod\s+\+x/i, 2, ['exec-prep'], ['T1222']),
  R(/uname|cat\s+\/proc\/cpuinfo|nproc|lscpu|whoami|\bid\b/i, 1, ['host-recon'], ['T1082']),
  R(/rm\s+-rf|history\s+-c|unset\s+HISTFILE/i, 2, ['anti-forensics'], ['T1070']),
  R(/\/bin\/busybox|mirai|ECCHI/i, 3, ['botnet'], ['T1584.005']),
];
export const classifyShell = (cmd) => match(SHELL, cmd);

const REDIS = [
  R(/^config\s+set\s+dir/i, 3, ['redis-takeover'], ['T1190']),
  R(/^config\s+set\s+dbfilename/i, 3, ['redis-takeover'], ['T1190']),
  R(/^(slaveof|replicaof)\s+(?!no\b)/i, 3, ['redis-rogue-master'], ['T1190']),
  R(/^module\s+load/i, 3, ['redis-module-rce'], ['T1190']),
  R(/^(eval|evalsha)\b/i, 2, ['redis-lua'], ['T1059']),
  R(/^set\s+\S+\s+.*(\*\/|\bcron\b|ssh-rsa|wget|curl)/i, 3, ['redis-payload'], ['T1053.003']),
  R(/^(info|config\s+get|keys|dbsize|client\s+list)/i, 1, ['redis-recon'], ['T1046']),
  R(/^(flushall|flushdb)/i, 2, ['redis-wipe'], ['T1485']),
];
export const classifyRedis = (cmd) => match(REDIS, cmd);

const HTTP = [
  R(/\/\.env(\.|$|\?)|\/\.env\.\w+/i, 2, ['secret-hunt'], ['T1552.001']),
  R(/\/\.git\/(config|HEAD)|\/\.svn\//i, 2, ['repo-leak'], ['T1213']),
  R(/wp-login|xmlrpc\.php|wp-admin/i, 1, ['wordpress'], ['T1595.002']),
  R(/phpmyadmin|adminer|\/pma\b/i, 1, ['db-admin-hunt'], ['T1595.002']),
  R(/\/cgi-bin\/|\/boaform|\/HNAP1|\/GponForm|\/setup\.cgi/i, 2, ['router-exploit'], ['T1190']),
  R(/\.\.\/|%2e%2e|\/etc\/passwd/i, 2, ['path-traversal'], ['T1190']),
  R(/\$\{jndi:|\$\{\$\{/i, 3, ['log4shell'], ['T1190']),
  R(/(union\s+select|or\s+1=1|sleep\(\d+\))/i, 2, ['sqli'], ['T1190']),
  R(/shell_exec|base64_decode|eval\(|system\(|cmd=|exec=/i, 3, ['webshell'], ['T1505.003']),
  R(/(wallet|keystore|mnemonic|seed|private[_-]?key|\.sol|hardhat|foundry|truffle)/i, 2, ['crypto-secret-hunt'], ['T1552.001']),
  R(/\/actuator|\/server-status|\/debug|\/metrics|\/swagger/i, 1, ['info-leak'], ['T1595.002']),
];
export const classifyHttp = (line) => match(HTTP, line);

const RPC = {
  personal_unlockAccount: [3, ['rpc-unlock-bruteforce'], ['T1110']],
  eth_sendTransaction: [3, ['rpc-theft'], ['T1657']],
  eth_sign: [3, ['rpc-theft'], ['T1657']],
  personal_sign: [3, ['rpc-theft'], ['T1657']],
  eth_signTransaction: [3, ['rpc-theft'], ['T1657']],
  personal_listAccounts: [2, ['rpc-account-enum'], ['T1087']],
  eth_accounts: [2, ['rpc-account-enum'], ['T1087']],
  admin_peers: [1, ['rpc-recon'], ['T1046']], admin_nodeInfo: [1, ['rpc-recon'], ['T1046']],
  eth_getBalance: [1, ['rpc-recon'], ['T1046']], eth_chainId: [1, ['rpc-recon'], ['T1046']],
  net_version: [1, ['rpc-recon'], ['T1046']], web3_clientVersion: [1, ['rpc-recon'], ['T1046']], eth_blockNumber: [1, ['rpc-recon'], ['T1046']],
  miner_start: [3, ['rpc-mining-abuse'], ['T1496']], miner_setEtherbase: [3, ['rpc-mining-abuse'], ['T1496']],
};
export function classifyRpc(method) {
  const r = RPC[method];
  return r ? { sev: r[0], tags: r[1], ttps: r[2] } : { sev: 1, tags: ['rpc-other'], ttps: ['T1046'] };
}

export const AUTH = { sev: 2, tags: ['credential-bruteforce'], ttps: ['T1110.001'] };

function match(rules, s) {
  const out = { sev: 0, tags: [], ttps: [] };
  for (const r of rules) if (r.re.test(s)) { out.sev = Math.max(out.sev, r.sev); out.tags.push(...r.tags); out.ttps.push(...r.ttps); }
  out.tags = [...new Set(out.tags)]; out.ttps = [...new Set(out.ttps)];
  return out;
}
