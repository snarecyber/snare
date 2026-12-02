// Plain names for the MITRE ATT&CK techniques the traps label.
export const MITRE: Record<string, string> = {
  T1046: 'Service discovery', T1110: 'Brute force', 'T1110.001': 'Password guessing', T1078: 'Logging in with stolen accounts',
  T1082: 'Fingerprinting the host', T1105: 'Downloading tools', T1496: 'Hijacking machines to mine', 'T1098.004': 'Planting SSH keys',
  'T1053.003': 'Cron persistence', T1190: 'Exploiting public services', 'T1552.001': 'Hunting secrets in files', 'T1552.007': 'Stealing secrets from containers', T1657: 'Stealing funds',
  T1087: 'Listing accounts', 'T1595.002': 'Vulnerability scanning', T1213: 'Raiding repositories', 'T1505.003': 'Web shells',
  T1572: 'Tunnelling traffic', T1222: 'Making files executable', T1070: 'Covering tracks', 'T1584.005': 'Botnets', T1059: 'Running scripts', T1485: 'Wiping data',
};
export const mitre = (id: string) => MITRE[id] ?? id;
