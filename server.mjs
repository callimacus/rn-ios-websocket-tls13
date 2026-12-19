// A wss:// server that accepts TLS 1.3 only (pass --tls12 to also accept 1.2).
// No dependencies: it answers the WebSocket handshake itself, sends one text
// frame naming the negotiated TLS version, and serves GET / for the fetch probe.
//
//   mkcert localhost 127.0.0.1            # once; see README for the simulator
//   node server.mjs                       # TLS 1.3 only
//   node server.mjs --tls12               # TLS 1.2 and 1.3
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {createServer} from 'node:https';

const tls12 = process.argv.includes('--tls12');
const port = 8443;

const server = createServer(
	{
		key: readFileSync('localhost+1-key.pem'),
		cert: readFileSync('localhost+1.pem'),
		minVersion: tls12 ? 'TLSv1.2' : 'TLSv1.3',
	},
	(req, res) => {
		const version = req.socket.getProtocol();
		console.log(`fetch     ${req.method} ${req.url} over ${version}`);
		res.end(`ok over ${version}\n`);
	},
);

server.on('upgrade', (req, socket) => {
	const version = socket.getProtocol();
	const accept = createHash('sha1')
		.update(req.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11')
		.digest('base64');
	const protocol = req.headers['sec-websocket-protocol']?.split(',')[0].trim();
	socket.write(
		'HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n' +
			`Sec-WebSocket-Accept: ${accept}\r\n` +
			(protocol ? `Sec-WebSocket-Protocol: ${protocol}\r\n` : '') +
			'\r\n',
	);
	console.log(`websocket open over ${version}${protocol ? `, protocol ${protocol}` : ''}`);
	socket.write(frame(0x1, Buffer.from(`hello over ${version}`)));

	// Echo text and binary messages, answer pings and closes; "close-me" makes the server close.
	let buffered = Buffer.alloc(0);
	socket.on('data', chunk => {
		buffered = Buffer.concat([buffered, chunk]);
		for (;;) {
			if (buffered.length < 2) return;
			const opcode = buffered[0] & 0x0f;
			let length = buffered[1] & 0x7f;
			let offset = 2;
			if (length === 126) {
				if (buffered.length < 4) return;
				length = buffered.readUInt16BE(2);
				offset = 4;
			} else if (length === 127) {
				if (buffered.length < 10) return;
				length = Number(buffered.readBigUInt64BE(2));
				offset = 10;
			}
			const mask = buffered[1] & 0x80 ? buffered.subarray(offset, offset + 4) : null;
			if (mask) offset += 4;
			if (buffered.length < offset + length) return;
			const payload = Buffer.from(buffered.subarray(offset, offset + length));
			if (mask) for (let i = 0; i < length; i++) payload[i] ^= mask[i & 3];
			buffered = buffered.subarray(offset + length);

			if (opcode === 0x8) {
				console.log(`websocket client closed: ${payload.length >= 2 ? payload.readUInt16BE(0) : '-'} ${payload.subarray(2)}`);
				return void socket.end(frame(0x8, payload.subarray(0, 2)));
			}
			if (opcode === 0x9) socket.write(frame(0xa, payload));
			else if (opcode === 0x1 && payload.toString() === 'close-me') {
				const code = Buffer.alloc(2);
				code.writeUInt16BE(4001);
				return void socket.end(frame(0x8, Buffer.concat([code, Buffer.from('server bye')])));
			} else if (opcode === 0x1 || opcode === 0x2) socket.write(frame(opcode, payload));
		}
	});
	socket.on('error', () => {});
});

function frame(opcode, payload) {
	const n = payload.length;
	const head =
		n < 126
			? Buffer.from([0x80 | opcode, n])
			: n < 65536
				? Buffer.from([0x80 | opcode, 126, n >> 8, n & 0xff])
				: Buffer.concat([Buffer.from([0x80 | opcode, 127]), (b => (b.writeBigUInt64BE(BigInt(n)), b))(Buffer.alloc(8))]);
	return Buffer.concat([head, payload]);
}

server.on('tlsClientError', (err, socket) => {
	console.log(`handshake refused: ${err.code ?? err.message} from ${socket.remoteAddress}`);
});

server.listen(port, () => console.log(`wss://localhost:${port}  minVersion ${tls12 ? 'TLSv1.2' : 'TLSv1.3'}`));
