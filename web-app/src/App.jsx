import { useState, useEffect, useRef } from 'react';
import { onData, sendCommand } from './lib/ble-service';
import { buildShowRequest, parseResponse } from './lib/votol-protocol';
import BluetoothManager from './components/BluetoothManager';
import LiveData from './components/LiveData';
import ConfigPanel from './components/ConfigPanel';

const POLL_MS = 500;

function App() {
  const [connected, setConnected]   = useState(false);
  const [liveData, setLiveData]     = useState(null);
  const [parseError, setParseError] = useState('');
  const pollRef = useRef(null);

  useEffect(() => {
    onData((bytes, err) => {
      if (err) { setConnected(false); stopPolling(); setLiveData(null); return; }
      try { setLiveData(parseResponse(bytes)); setParseError(''); }
      catch (e) { setParseError(e.message); }
    });
  }, []);

  function startPolling() {
    clearInterval(pollRef.current);
    pollRef.current = setInterval(() => {
      sendCommand(buildShowRequest()).catch(() => {});
    }, POLL_MS);
  }
  function stopPolling()  { clearInterval(pollRef.current); pollRef.current = null; setLiveData(null); }
  function pausePoll()    { clearInterval(pollRef.current); }
  function resumePoll()   { startPolling(); }

  const wrap    = { maxWidth: 960, margin: '0 auto', padding: '64px 48px 96px' };
  const title   = { fontSize: 40, fontWeight: 500, color: '#171A20', margin: '0 0 48px', lineHeight: 1.2 };
  const divider = { height: 1, background: '#EEEEEE', margin: '40px 0', border: 0 };
  const errorTxt = { color: '#393C41', marginTop: 12, fontSize: 13 };

  return (
    <div style={wrap}>
      <h1 style={title}>Votol EM Diagnostic</h1>

      <BluetoothManager
        onConnected={() => { setConnected(true); startPolling(); }}
        onDisconnected={() => { setConnected(false); stopPolling(); }}
      />

      <hr style={divider} />

      <LiveData data={liveData} isMock={!connected || liveData === null} />
      {parseError && <p style={errorTxt}>Parse error: {parseError}</p>}

      <hr style={divider} />

      <ConfigPanel
        connected={connected}
        pausePoll={pausePoll}
        resumePoll={resumePoll}
        faultCode={liveData?.faultCode ?? 0}
      />
    </div>
  );
}

export default App;
