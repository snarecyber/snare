export default function Footer() {
  return (
    <footer className="site">
      <div className="wrap">
        <span className="fb"><img src="/mark.png" alt="" width={22} height={22} />Snare · every attacker walks into a trap</span>
        <span className="fl"><a href="/console">Console</a><a href="/feed">Live feed</a><a href="/reports">Reports</a><a href="/traps">Traps</a><a href="/caught">Caught</a><a href="/api/stats">API</a><a href="https://x.com/snarecyber" rel="noreferrer">X</a><a href="https://github.com/snarecyber/snare" rel="noreferrer">GitHub</a></span>
      </div>
      <div className="wrap credit">IP geolocation by <a href="https://db-ip.com">DB-IP</a> (CC BY 4.0). Map data from Natural Earth.</div>
    </footer>
  );
}
