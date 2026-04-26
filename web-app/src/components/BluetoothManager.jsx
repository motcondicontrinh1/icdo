import { useState } from 'react';
import { connect, disconnect } from '../lib/ble-service';

export default function BluetoothManager({ onConnected, onDisconnected }) {
  const [status, setStatus] = useState('disconnected'); // disconnected | connecting | connected
  const [deviceName, setDeviceName] = useState('');
  const [error, setError] = useState('');

  async function handleConnect() {
    setStatus('connecting');
    setError('');
    try {
      const name = await connect();
      setDeviceName(name);
      setStatus('connected');
      onConnected?.();
    } catch (e) {
      setStatus('disconnected');
      setError(e.message);
    }
  }

  async function handleDisconnect() {
    await disconnect();
    setStatus('disconnected');
    setDeviceName('');
    onDisconnected?.();
  }

  return (
    <div>
      {status === 'connected' ? (
        <>
          <span>Connected: {deviceName}</span>
          <button onClick={handleDisconnect} style={{ marginLeft: 12 }}>Disconnect</button>
        </>
      ) : (
        <button onClick={handleConnect} disabled={status === 'connecting'}>
          {status === 'connecting' ? 'Connecting…' : 'Connect to ESP32'}
        </button>
      )}
      {error && <p style={{ color: 'red' }}>{error}</p>}
    </div>
  );
}
