// Temporary: what does the public meeting point accept?
const POINT = 'wss://0.peerjs.com/peerjs';
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const secret = () => crypto.getRandomValues(new Uint32Array(3)).join('-');
const log = [];
function open(who, id, log) {
  return new Promise((resolve) => {
    const s = new WebSocket(`${POINT}?key=peerjs&id=${encodeURIComponent(id)}&token=${secret()}&version=1.5.5`);
    s.onmessage = ({ data }) => { const text = String(data); log.push(`${who} <- ${text.slice(0, 130)}`); if (text.includes('"OPEN"')) resolve(s); };
    s.onclose = (e) => { log.push(`${who} closed ${e.code} ${e.reason}`); resolve(null); };
    s.onerror = (e) => log.push(`${who} error ${e.message ?? ''}`);
  });
}
const sdp = { type: 'offer', sdp: 'v=0\r\no=- 1 2 IN IP4 127.0.0.1\r\ns=-\r\nt=0 0\r\na=extmap-allow-mixed\r\n' };
const uuid = () => crypto.randomUUID();
const real = (id) => ({ sdp, type: 'data', connectionId: `dc_${id}`, metadata: undefined, label: `dc_${id}`, serialization: 'binary', reliable: false });

const show = (name, log) => console.log(`== ${name}\n   ${log.join('\n   ')}`);
const go = (id, token, who, log) => {
  const t0 = Date.now();
  const s = new WebSocket(`${POINT}?key=peerjs&id=${encodeURIComponent(id)}&token=${token}&version=1.5.5`);
  const at = () => `${((Date.now() - t0) / 1000).toFixed(1)}s`;
  s.onopen = () => log.push(`${at()} ${who} socket open`);
  s.onmessage = ({ data }) => log.push(`${at()} ${who} <- ${String(data).slice(0, 170)}`);
  s.onclose = (e) => log.push(`${at()} ${who} closed ${e.code} ${e.reason}`);
  return s;
};
const name = () => 'itzikstars-probe-' + secret();
const pay = { type: 'data', connectionId: secret() };
const cand = { candidate: 'candidate:1 1 udp 1 127.0.0.1 9 typ host', sdpMid: '0', sdpMLineIndex: 0 };
const say = (s, m) => s.readyState === 1 && s.send(JSON.stringify(m));


const full = { ...pay, sdp, label: 'x', serialization: 'json', reliable: true };
const { label, ...noLabel } = full; const { serialization, ...noSerial } = full; const { reliable, ...noReliable } = full;
for (const [what, payload] of Object.entries({ full, noLabel, noSerial, noReliable })) {
  const log = [], id = name();
  const b = go(id, secret(), 'host ', log), a = go('guest-' + secret(), secret(), 'guest', log);
  await pause(1500); log.push('sent'); say(a, { type: 'OFFER', dst: id, payload });
  await pause(1500); a.close(); b.close(); await pause(200); show(what, log);
}
{
  const log = [], a = go('guest-' + secret(), secret(), 'guest', log);
  await pause(1200); log.push('sent'); const id = name(); say(a, { type: 'OFFER', dst: id, payload: full }); say(a, { type: 'CANDIDATE', dst: id, payload: { ...pay, candidate: cand } });
  await pause(25000); a.close(); await pause(200); show('nobody there', log);
}
{
  const log = [], id = name();
  const a = go('guest-' + secret(), secret(), 'guest', log);
  await pause(1200); log.push('sent'); say(a, { type: 'OFFER', dst: id, payload: full });
  await pause(2000); const b = go(id, secret(), 'late host', log);
  await pause(4000); a.close(); b.close(); await pause(200); show('host comes two seconds late', log);
}
process.exit(0);
