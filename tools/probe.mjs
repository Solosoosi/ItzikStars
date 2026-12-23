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

for (const [what, payload, type] of [
  ['offer small', { ...pay, sdp }, 'OFFER'],
  ['answer small', { ...pay, sdp: { ...sdp, type: 'answer' } }, 'ANSWER'],
  ['candidate small', { ...pay, candidate: cand }, 'CANDIDATE'],
  ['candidate null', { ...pay, candidate: null }, 'CANDIDATE'],
]) {
  const log = [], id = name();
  const b = go(id, secret(), 'host ', log), a = go('guest-' + secret(), secret(), 'guest', log);
  await pause(1500); log.push('sent'); say(a, { type, dst: id, payload });
  await pause(1500); a.close(); b.close(); await pause(200); show(what, log);
}
{
  const log = [], a = go('guest-' + secret(), secret(), 'guest', log);
  await pause(1200); log.push('sent'); say(a, { type: 'OFFER', dst: name(), payload: { ...pay, sdp } });
  await pause(12000); a.close(); await pause(200); show('nobody there', log);
}
{
  const log = [], id = name(), key = secret();
  const a = go(id, key, 'first', log); await pause(1200);
  const b = go(id, secret(), 'other', log); await pause(1500);
  const c = go(id, key, 'same key while the first is there', log); await pause(1500);
  const d = go('guest-' + secret(), secret(), 'guest', log); await pause(1000); log.push('guest calls'); say(d, { type: 'OFFER', dst: id, payload: { ...pay, sdp } }); await pause(1200);
  for (const s of [a, b, c, d]) s.close(); await pause(200); show('same name twice', log);
}
{
  const log = [], id = name(), key = secret();
  const a = go(id, key, 'first', log); await pause(1200); a.close(); await pause(300);
  const c = go(id, key, 'back', log); await pause(2500);
  const d = go('guest-' + secret(), secret(), 'guest', log); await pause(1000); log.push('guest calls'); say(d, { type: 'OFFER', dst: id, payload: { ...pay, sdp } }); await pause(1500);
  c.close(); await pause(300);
  const e = go(id, secret(), 'somebody else after the end', log); await pause(1500); e.close(); d.close(); await pause(200); show('coming back', log);
}
{
  const log = [], id = name();
  const a = go(id, secret(), 'quiet', log), b = go(name(), secret(), 'beating', log);
  const beat = setInterval(() => say(b, { type: 'HEARTBEAT' }), 5000);
  await pause(100000); clearInterval(beat); a.close(); b.close(); await pause(200); show('a long time', log);
}
process.exit(0);
