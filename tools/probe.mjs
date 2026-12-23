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
const tries = {
  'ours': () => ['guest-' + secret(), 'itzikstars-probe-' + secret(), { type: 'OFFER', payload: { call: secret(), sdp } }],
  'ours, uuid names': () => [uuid(), uuid(), { type: 'OFFER', payload: { call: secret(), sdp } }],
  'like the library': () => [uuid(), uuid(), { type: 'OFFER', payload: real('abc123def') }],
  'like the library, our names': () => ['guest-' + secret(), 'itzikstars-probe-' + secret(), { type: 'OFFER', payload: real('abc123def') }],
  'library plus call': () => ['guest-' + secret(), 'itzikstars-probe-' + secret(), { type: 'OFFER', payload: { ...real('abc123def'), call: secret() } }],
  'only connectionId more': () => ['guest-' + secret(), 'itzikstars-probe-' + secret(), { type: 'OFFER', payload: { call: 'x', sdp, connectionId: 'dc_x' } }],
  'only type more': () => ['guest-' + secret(), 'itzikstars-probe-' + secret(), { type: 'OFFER', payload: { call: 'x', sdp, type: 'data' } }],
  'candidate ours': () => ['guest-' + secret(), 'itzikstars-probe-' + secret(), { type: 'CANDIDATE', payload: { call: 'x', candidate: { candidate: 'candidate:1 1 udp 1 127.0.0.1 9 typ host', sdpMid: '0', sdpMLineIndex: 0 } } }],
  'candidate null': () => ['guest-' + secret(), 'itzikstars-probe-' + secret(), { type: 'CANDIDATE', payload: { call: 'x', candidate: null } }],
  'answer ours': () => ['guest-' + secret(), 'itzikstars-probe-' + secret(), { type: 'ANSWER', payload: { call: 'x', sdp } }],
  'heartbeat first': () => ['guest-' + secret(), 'itzikstars-probe-' + secret(), { type: 'HEARTBEAT' }],
  'nobody there': () => ['guest-' + secret(), null, { type: 'OFFER', payload: { call: secret(), sdp } }],
};
for (const [name, make] of Object.entries(tries)) {
  const log = [];
  const [a, b, letter] = make();
  const B = b && (await open('host ', b, log));
  const A = await open('guest', a, log);
  A?.send(JSON.stringify(letter.type === 'HEARTBEAT' ? letter : { ...letter, dst: b ?? 'itzikstars-nobody-' + secret() }));
  log.push('sent');
  await pause(b ? 2500 : 9000);
  A?.close(); B?.close();
  await pause(300);
  console.log(`== ${name}\n   ${log.join('\n   ')}`);
}
process.exit(0);
