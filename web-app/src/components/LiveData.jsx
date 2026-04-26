const MOCK = {
  voltage: 52.0,
  current: 10.0,
  rpm: 500,
  ctrlTemp: 35,
  extTemp: 30,
  gear: 'M',
  reverse: false,
  park: false,
  brake: false,
  antitheft: false,
  sideStand: false,
  regen: false,
  state: 'RUN',
};

function Row({ label, value }) {
  return (
    <tr>
      <td style={{ paddingRight: 24, color: '#5C5E62' }}>{label}</td>
      <td style={{ fontWeight: 500 }}>{value}</td>
    </tr>
  );
}

export default function LiveData({ data, isMock }) {
  const d = data ?? MOCK;

  return (
    <div>
      {isMock && (
        <p style={{ color: '#5C5E62', fontSize: 13, marginBottom: 8 }}>
          Mock data — connect to see live values
        </p>
      )}
      <table style={{ borderCollapse: 'collapse', fontSize: 14 }}>
        <tbody>
          <Row label="Voltage"     value={`${d.voltage.toFixed(1)} V`} />
          <Row label="Current"     value={`${d.current.toFixed(1)} A`} />
          <Row label="RPM"         value={d.rpm} />
          <Row label="Ctrl temp"   value={`${d.ctrlTemp} °C`} />
          <Row label="Ext temp"    value={`${d.extTemp} °C`} />
          <Row label="Gear"        value={d.gear} />
          <Row label="State"       value={d.state} />
          <Row label="Flags"       value={[
            d.reverse ? 'Reverse' : null,
            d.park    ? 'Park'    : null,
            d.brake   ? 'Brake'   : null,
            d.antitheft ? 'Antitheft' : null,
            d.sideStand ? 'Side-stand' : null,
            d.regen     ? 'Regen' : null,
          ].filter(Boolean).join(' · ') || '—'} />
        </tbody>
      </table>
    </div>
  );
}
