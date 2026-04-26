import { useState } from 'react';
import { readConfig, writeConfig } from '../lib/ble-service';
import { parseConfigResponse } from '../lib/votol-protocol';

const TABS = ['PAGE1', 'PAGE2', 'PAGE3', 'Faults', 'Ports'];

const FIELDS = [
  ['batteryType','Battery type','0=Lead 1=Li 2=NMC'],       ['nominalVoltage','Nominal voltage','raw'],
  ['currentLimit','Current limit','A'],                       ['boostCurrent','Boost current','A'],
  ['speedLimit','Speed limit','%'],                           ['throttleStart','Throttle start','raw ADC'],
  ['overvoltage','Overvoltage','×10mV'],                     ['undervoltage','Undervoltage','×10mV'],
  ['softUndervoltage','Soft undervoltage','×10mV'],           ['accelDelay','Accel delay','0–350'],
  ['throttleEnd','Throttle end','raw ADC'],                   ['kp','KP','×10 KI'],
  ['ki','KI','torque coefficient'],                           ['phaseConfig','Phase config','raw'],
  ['hallConfig','Hall config','raw'],
];
const FAULT_MAP = [
  [0x00000001,'E_BRAKE_ON','Brake active at startup'],        [0x00000002,'OVER_CURRENT_HW','HW overcurrent (MOSFET/motor short)'],
  [0x00000004,'UNDER_VOLTAGE','Low voltage'],                 [0x00000008,'HALL_ERROR','Hall sensor fault'],
  [0x00000010,'OVER_VOLTAGE','Overvoltage'],                  [0x00000020,'MCU_ERROR','MCU fault'],
  [0x00000040,'MOTOR_BLOCK','Motor locked'],                  [0x00000080,'THROTTLE_ERR','Throttle out of range (ADC fault)'],
  [0x00000200,'WRITING_EEPROM','EEPROM write error — reset required'], [0x00000800,'STARTUP_FAILURE','RPM exceeded HW limit at startup'],
  [0x00001000,'OVERHEAT_IC','Controller overheat'],           [0x00002000,'OVER_CURRENT_SW','SW overcurrent'],
  [0x00800000,'MCU_CHIP_ERROR','MCU chip fault — reflash or replace IC'], [0x01000000,'PRE_CHARGE_ERROR','Pre-charge capacitor fault'],
  [0x08000000,'OVERHEAT_MOTOR','Motor overheat'],             [0x80000000,'SOC_ZERO_ERROR','Battery depleted'],
];

const PORT_LIST = [
  [1,'empty_func','Empty'],                    [2,'low_speed_switch','Gear 1 when GND'],
  [6,'high_speed_switch','Gear 3 when GND'],   [7,'egear_button','Shift up'],
  [8,'stealavoid','Antitheft (GND = no-walk)'],[9,'lamehome','Half speed on throttle fault'],
  [10,'reverse_set','Reverse gear'],           [11,'single_wire_comm','Single-wire dashboard comms'],
  [12,'side_sustain','Side-stand / low brake'],[15,'cruise_button','Cruise control'],
  [16,'high_brake','High brake'],              [17,'park_input','Park (P)'],
  [18,'sport_input','Sport (S)'],              [22,'LY_e_gear','Self-learn wire'],
  [24,'speed_limit','Speed limit on/off'],     [25,'eabs_on_off','Regen brake on/off'],
  [26,'cruise_with_lamehome','Cruise + lamehome'],[27,'egear_with_lamehome','E-gear + lamehome'],
  [31,'reverse_pressed_run','Press-to-reverse'],[33,'voltage_select','Double voltage shift'],
  [35,'DRN_switch_D','Drive switch (fwd) — needs port 36'],[36,'DRN_switch_R','Reverse switch — needs port 35'],
  [38,'Ext_temp_KTY83_122','Temp sensor KTY83-122'],[43,'change_motor_direct','Reverse motor direction'],
  [44,'low_speed_switch_btn','Press for gear 1'],[45,'120_change_motor','Direction preset change'],
  [47,'two_egear','E-gear 2-speed (L, M)'],   [48,'four_egear','E-gear 4-speed (L, M, H, S)'],
  [52,'Ext_temp_KTY84_150','Temp sensor KTY84-150'],[53,'Ext_temp_MF52_103','Temp sensor MF52-103-B3380'],
  [54,'egear_add','Shift up'],                 [55,'egear_sub','Shift down'],
  [56,'park_auto','Auto-park after 5 s idle'],
];

const MOCK1 = { batteryType:1, nominalVoltage:52, currentLimit:60, boostCurrent:80, speedLimit:100, throttleStart:10, overvoltage:630, undervoltage:420, softUndervoltage:440, accelDelay:50, throttleEnd:40, kp:16, ki:20, phaseConfig:30, hallConfig:60 };

const tabStyle = (active) => ({
  background: 'none', border: 'none', padding: '8px 14px', cursor: 'pointer',
  fontSize: 14, fontWeight: 500, color: active ? '#3E6AE1' : '#5C5E62',
  borderBottom: active ? '2px solid #3E6AE1' : '2px solid transparent',
  transition: 'color 0.33s, border-color 0.33s',
});
const btnPrimary = (dis) => ({
  background: dis ? '#a0b4f0' : '#3E6AE1', color: '#fff', border: 'none', borderRadius: 4,
  padding: '8px 18px', fontSize: 14, fontWeight: 500, cursor: dis ? 'not-allowed' : 'pointer',
  transition: 'background 0.33s',
});
const btnSecondary = (dis) => ({
  ...btnPrimary(false), background: '#fff', color: dis ? '#aaa' : '#393C41',
  border: '1px solid #D0D1D2', cursor: dis ? 'not-allowed' : 'pointer',
});

export default function ConfigPanel({ connected, pausePoll, resumePoll, faultCode = 0 }) {
  const [tab, setTab]         = useState('PAGE1');
  const [data, setData]       = useState({});
  const [draft, setDraft]     = useState({});
  const [hasRead, setHasRead] = useState({});
  const [busy, setBusy]       = useState(false);
  const [error, setError]     = useState('');
  async function withPoll(fn) {
    setBusy(true); setError(''); pausePoll();
    try { await fn(); } catch (e) { setError(e.message); } finally { resumePoll(); setBusy(false); }
  }
  function handleRead() {
    if (!connected) return;
    withPoll(async () => {
      const parsed = parseConfigResponse(await readConfig(tab), tab);
      setData(d => ({ ...d, [tab]: parsed }));
      if (tab === 'PAGE1') setDraft(parsed);
      setHasRead(h => ({ ...h, [tab]: true }));
    });
  }
  function handleWrite() {
    if (!window.confirm('Write PAGE1 config to IC?\nThis overwrites controller settings.')) return;
    withPoll(() => writeConfig('PAGE1', draft, data.PAGE1?.rawBytes));
  }

  const current = data[tab];
  const d1 = connected ? draft : MOCK1;
  const activeFaults = FAULT_MAP.filter(([mask]) => faultCode & mask);

  return (
    <div style={{ marginTop: 40, borderTop: '1px solid #EEEEEE', paddingTop: 24, fontFamily: 'system-ui, sans-serif' }}>
      <h2 style={{ fontSize: 16, fontWeight: 500, color: '#171A20', margin: '0 0 0' }}>Configuration</h2>

      <div style={{ display: 'flex', borderBottom: '1px solid #EEEEEE', margin: '12px 0 20px' }}>
        {TABS.map(t => <button key={t} onClick={() => setTab(t)} style={tabStyle(t === tab)}>{t}</button>)}
      </div>

      {tab === 'PAGE1' && <>
        {!connected && <p style={{ fontSize: 13, color: '#5C5E62', margin: '0 0 12px' }}>Mock data — connect to read live config</p>}
        <table style={{ borderCollapse: 'collapse', width: '100%', marginBottom: 16 }}>
          <tbody>{FIELDS.map(([key, label, unit]) => (
            <tr key={key} style={{ borderBottom: '1px solid #F4F4F4' }}>
              <td style={{ padding: '7px 16px 7px 0', color: '#5C5E62', fontSize: 14 }}>{label}</td>
              <td style={{ padding: '5px 8px 5px 0' }}>
                <input type="number" value={d1[key] ?? ''} disabled={!connected}
                  onChange={e => setDraft(p => ({ ...p, [key]: Number(e.target.value) }))}
                  style={{ width: 80, padding: '5px 8px', border: '1px solid #D0D1D2', borderRadius: 4, fontSize: 14, color: '#171A20' }} />
              </td>
              <td style={{ fontSize: 12, color: '#5C5E62' }}>{unit}</td>
            </tr>
          ))}</tbody>
        </table>
        <div style={{ display: 'flex', gap: 8 }}>
          <button onClick={handleRead} disabled={!connected || busy} style={btnPrimary(!connected || busy)}>{busy ? 'Reading…' : 'Read from IC'}</button>
          <button onClick={handleWrite} disabled={!connected || busy || !hasRead.PAGE1} style={btnSecondary(!connected || busy || !hasRead.PAGE1)}>Write to IC</button>
        </div>
      </>}

      {(tab === 'PAGE2' || tab === 'PAGE3') && <>
        <p style={{ fontSize: 13, color: '#5C5E62', margin: '0 0 12px' }}>Protocol not yet fully decoded — read-only raw hex display</p>
        {current?.rawHex && <pre style={{ fontSize: 12, background: '#F4F4F4', padding: 12, borderRadius: 4, wordBreak: 'break-all', whiteSpace: 'pre-wrap', margin: '0 0 16px' }}>{current.rawHex}</pre>}
        <button onClick={handleRead} disabled={!connected || busy} style={btnPrimary(!connected || busy)}>{busy ? 'Reading…' : 'Read from IC'}</button>
      </>}

      {tab === 'Faults' && (
        activeFaults.length === 0
          ? <p style={{ fontSize: 14, color: '#5C5E62' }}>No active faults</p>
          : activeFaults.map(([mask, name, desc]) => (
            <div key={mask} style={{ display: 'flex', gap: 12, padding: '10px 0', borderBottom: '1px solid #F4F4F4', alignItems: 'baseline' }}>
              <span style={{ color: '#C0392B', fontWeight: 500, fontSize: 14, whiteSpace: 'nowrap', minWidth: 160 }}>{name}</span>
              <span style={{ color: '#5C5E62', fontSize: 13 }}>{desc}</span>
            </div>
          ))
      )}

      {tab === 'Ports' && (
        <table style={{ borderCollapse: 'collapse', width: '100%', fontSize: 14 }}>
          <thead><tr style={{ background: '#F4F4F4' }}>
            <th style={{ textAlign: 'left', padding: '7px 16px 7px 0', fontWeight: 500, color: '#171A20', width: 52 }}>#</th>
            <th style={{ textAlign: 'left', padding: '7px 0', fontWeight: 500, color: '#171A20' }}>Function · Description</th>
          </tr></thead>
          <tbody>{PORT_LIST.map(([port, name, desc], i) => (
            <tr key={port} style={{ background: i % 2 ? '#F4F4F4' : '#fff' }}>
              <td style={{ padding: '6px 16px 6px 0', color: '#5C5E62', fontWeight: 500 }}>{port}</td>
              <td style={{ padding: '6px 0' }}>
                <span style={{ fontWeight: 500, color: '#171A20', marginRight: 8 }}>{name}</span>
                <span style={{ color: '#5C5E62', fontSize: 13 }}>{desc}</span>
              </td>
            </tr>
          ))}</tbody>
        </table>
      )}

      {error && <p style={{ color: '#C0392B', marginTop: 10, fontSize: 13 }}>{error}</p>}
    </div>
  );
}
