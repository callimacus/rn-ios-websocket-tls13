/**
 * iOS WebSocket vs fetch against a TLS 1.3-only server (../server.mjs).
 *
 * Expected on iOS today: fetch succeeds over TLS 1.3, the WebSocket fails the
 * TLS handshake (OSStatus -9836). With `node server.mjs --tls12` both connect,
 * and the WebSocket reports it is on TLS 1.2.
 */
import React, {useEffect, useState} from 'react';
import {SafeAreaView, ScrollView, StyleSheet, Text} from 'react-native';

const HOST = 'localhost:8443';

export default function App() {
  const [lines, setLines] = useState<string[]>([]);

  useEffect(() => {
    const log = (line: string) => {
      console.log(line);
      setLines(previous => [...previous, line]);
    };

    fetch(`https://${HOST}/`)
      .then(response => response.text())
      .then(
        text => log(`fetch: ${text.trim()}`),
        error => log(`fetch failed: ${error.message}`),
      );

    const ws = new WebSocket(`wss://${HOST}/`);
    ws.onopen = () => log('WebSocket: open');
    ws.onmessage = event => {
      log(`WebSocket message: ${event.data}`);
      ws.close();
    };
    ws.onerror = event => log(`WebSocket error: ${(event as {message?: string}).message}`);
    ws.onclose = event => log(`WebSocket close: ${event.code} ${event.reason}`);
    return () => ws.close();
  }, []);

  return (
    <SafeAreaView style={styles.root}>
      <ScrollView contentContainerStyle={styles.content}>
        {lines.map((line, index) => (
          <Text key={index} style={styles.line}>
            {line}
          </Text>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: {flex: 1},
  content: {padding: 16, gap: 8},
  line: {fontFamily: 'Menlo', fontSize: 13},
});
