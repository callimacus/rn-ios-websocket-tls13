# iOS WebSocket can't connect to a TLS 1.3-only server

React Native's iOS `WebSocket` is SocketRocket, whose TLS runs on CFStream and never
negotiates TLS 1.3. `fetch` on the same device uses URLSession and does. This app opens
both against a local `wss://` server that accepts only TLS 1.3.

## Run

```sh
mkcert localhost 127.0.0.1                                  # writes localhost+1.pem and localhost+1-key.pem here
xcrun simctl boot "iPhone 17"                               # any iOS simulator
xcrun simctl keychain booted add-root-cert "$(mkcert -CAROOT)/rootCA.pem"
node server.mjs                                             # TLS 1.3 only; no dependencies

cd ReproducerApp && yarn install && (cd ios && pod install) && yarn ios
```

| Server | `fetch` | `WebSocket` |
|---|---|---|
| `node server.mjs` (TLS 1.3 only) | `ok over TLSv1.3` | error, OSStatus -9836 (`errSSLPeerProtocolVersion`) |
| `node server.mjs --tls12` | `ok over TLSv1.3` | open, `hello over TLSv1.2` |

The server logs every handshake it refuses, and the TLS version of every connection it accepts.

## With the fix

Issue [react/react-native#61180](https://github.com/react/react-native/issues/61180); fix [react/react-native#61181](https://github.com/react/react-native/pull/61181) makes `wss://` use URLSession. Against the same TLS 1.3-only server the
WebSocket opens and the server logs `websocket open over TLSv1.3`; with `--tls12` it also picks TLS 1.3.
Screenshots: [`rn-0.89.1.png`](screenshots/rn-0.89.1.png), [`with-fix.png`](screenshots/with-fix.png).
