// The chain $SNARE lives on. Robinhood Chain by default; every value can be changed in web.env without touching code
// (e.g. Elysium: TOKEN_CHAIN=Elysium TOKEN_CHAIN_ID=99901 TOKEN_RPC=https://rpc.elysium.kinetiq.xyz TOKEN_EXPLORER=...).
const env = process.env;
export const CHAIN = {
  name: env.TOKEN_CHAIN || 'Robinhood Chain',
  id: Number(env.TOKEN_CHAIN_ID || 4663),
  rpc: env.TOKEN_RPC || 'https://rpc.mainnet.chain.robinhood.com',
  explorer: (env.TOKEN_EXPLORER || 'https://explorer.mainnet.chain.robinhood.com').replace(/\/$/, ''),
};
export const addressUrl = (a: string) => `${CHAIN.explorer}/address/${a}`;
