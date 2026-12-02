// Every trap on the sensor, grouped for the console. Ports are what scanners see.
export type TrapInfo = { key: string; name: string; group: 'Remote access' | 'Databases' | 'Web & devices' | 'Crypto & cloud'; ports: string };
export const TRAPS: TrapInfo[] = [
  { key: 'ssh', name: 'SSH', group: 'Remote access', ports: '2222 22222' },
  { key: 'telnet', name: 'Telnet', group: 'Remote access', ports: '23 2323' },
  { key: 'rdp', name: 'RDP', group: 'Remote access', ports: '3389' },
  { key: 'adb', name: 'Android ADB', group: 'Remote access', ports: '5555' },
  { key: 'ftp', name: 'FTP', group: 'Remote access', ports: '21' },
  { key: 'smb', name: 'SMB', group: 'Remote access', ports: '445' },
  { key: 'redis', name: 'Redis', group: 'Databases', ports: '6379 6380' },
  { key: 'mysql', name: 'MySQL', group: 'Databases', ports: '3306' },
  { key: 'postgres', name: 'PostgreSQL', group: 'Databases', ports: '5432' },
  { key: 'elasticsearch', name: 'Elasticsearch', group: 'Databases', ports: '9200' },
  { key: 'mongodb', name: 'MongoDB', group: 'Databases', ports: '27017' },
  { key: 'memcached', name: 'Memcached', group: 'Databases', ports: '11211' },
  { key: 'mssql', name: 'MSSQL', group: 'Databases', ports: '1433' },
  { key: 'web', name: 'Web bait', group: 'Web & devices', ports: '8080 8000 8081 8888 9000' },
  { key: 'tr069', name: 'Router (TR-069)', group: 'Web & devices', ports: '7547' },
  { key: 'huawei-hg', name: 'Router (Huawei)', group: 'Web & devices', ports: '37215' },
  { key: 'mqtt', name: 'MQTT', group: 'Web & devices', ports: '1883' },
  { key: 'rpc', name: 'Ethereum RPC', group: 'Crypto & cloud', ports: '8545' },
  { key: 'docker', name: 'Docker API', group: 'Crypto & cloud', ports: '2375' },
  { key: 'docker-tls', name: 'Docker (TLS)', group: 'Crypto & cloud', ports: '2376' },
  { key: 'kube-api', name: 'Kubernetes API', group: 'Crypto & cloud', ports: '6443' },
  { key: 'kubelet', name: 'Kubelet', group: 'Crypto & cloud', ports: '10250' },
];
export const GROUPS = ['Remote access', 'Databases', 'Web & devices', 'Crypto & cloud'] as const;
