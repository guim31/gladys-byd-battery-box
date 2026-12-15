# BYD Battery-Box for Gladys Assistant

An external integration for [Gladys Assistant](https://gladysassistant.com)
that reads a **BYD Battery-Box Premium HVS, HVM or HVL** on the local network,
from its **BMU** (port 8080), the way BYD's Be Connect tool does: state of
charge and health, power, voltages, temperatures, extreme cells, energy totals
and errors, with one device per tower on multi-tower systems. Read only.

> **Developed without the hardware: feedback welcome.** BYD does not publish
> the protocol of the BMU. The integration follows the community captures of
> Be Connect and is tested against a simulated BMU built from them (and real
> frames captured on an HVS), not against a real battery. Please report what
> works and what does not in the
> [issues](https://github.com/guim31/gladys-byd-battery-box/issues), with the
> output of the **Test the connection** button.

This project is not affiliated with BYD Company Ltd. BYD, Battery-Box and Be
Connect are trademarks of their owners.

## Features

- **The battery device**: state of charge, state of health, energy remaining
  (charge × nominal capacity), charge and discharge power, current, voltage and
  output voltage, highest and lowest cell voltage and their spread,
  temperatures, energy charged and discharged (battery indexes of energy
  tracking), modules, errors of the BMU (translated).
- **Tower and cell details** (HVS and HVM, on by default, every 10 minutes):
  balancing cells, extreme cells with their number, BMS warnings; with several
  towers (up to 3), one device per tower with its charge, health, voltage,
  current, extremes and temperatures.
- **Dashboard widget** "BYD battery": charge gauge, power and temperature
  tiles, direction, errors, cell spread, link.
- **Scene triggers**: a new BMU error (with its text), the BMU stops
  answering, answers again. **Scene action**: read the battery now, with its
  values as outputs.
- Four languages: English, French, German, Spanish.

## Requirements

- Gladys Assistant **5.2.0** or later (battery features of energy tracking).
- A BYD Battery-Box Premium HVS, HVM or HVL whose BMU is on the local network,
  at a **fixed IP address**, reachable from the Gladys host.

## Installation

1. In Gladys, open **Integrations** → **Install from GitHub** and enter the
   address of this repository: `https://github.com/guim31/gladys-byd-battery-box`
   (or install **BYD Battery-Box** from the catalog once it is listed).
2. In **Configuration**, enter the address of the BMU. Save, then click
   **Test the connection**.
3. Open the **Discover** tab and add the devices.

The user guide is in [`docs/en.md`](docs/en.md) (also in
[French](docs/fr.md), [German](docs/de.md) and [Spanish](docs/es.md)); Gladys
links it from the Configuration screen.

## How it works

- The BMU speaks **Modbus RTU frames over TCP** (unit 1, CRC-16, no MBAP
  header) on port 8080. A small client written for this integration
  (`src/byd/`, no dependency besides the SDK) sends the exact requests Be
  Connect sends: identity (serial, firmware, towers and modules), live values,
  battery line; and for the details, per tower, the start of the cell
  measurement, a 5-second wait, then the measurement FIFO.
- **One client at a time**: the BMU serves a single TCP client and stalls when
  asked too fast. Each read is one connection, one request at a time with a
  pause, closed at the end; reads never overlap (the timer, a device just
  added, the Test button and the scene action share the read in flight).
- The container reads at its own pace (30 s to 10 min): the devices are
  published with `should_poll: false`. Only changed values are sent, an index
  never goes down, and a BMU error that appears fires a scene trigger.

## Checked, and what was not

Checked: the requests are byte for byte those of the Be Connect captures; the
decoding of real status and type frames captured on an HVS; the whole
integration against the SDK's fake Gladys and a fake BMU (single client,
measurement FIFO, Modbus exception, truncated frame, silence, closed
connection); the Docker image under the Gladys sandbox constraints.

Not checked, without the hardware: a real BMU (timings, firmware variations),
HVM and HVL frames (built from the documented layout), the meaning of the
tower state word (BMS warnings), multi-tower measurement.

## Limitations

- No per-cell feature: up to 160 cells per tower would exceed the 300 states a
  minute Gladys accepts; the extremes, their cell numbers and the spread are
  published instead.
- HVL and LVS: no cell details (their layout is unknown); LVS is not a target.
- No command: the BMU settings stay in Be Connect.

## Development

```bash
npm ci
npm run format:check
npm run lint
npm test
npx -y github:GladysAssistant/integration-store --skip-image-check .
```

Tests never touch the network: the BMU is simulated on 127.0.0.1
(`test/helpers/fakeBmu.js`), Gladys by the SDK's fake
(`@gladysassistant/integration-sdk/testing`).

## Credits

- [ioBroker.bydhvs](https://github.com/christianh17/ioBroker.bydhvs) (MIT,
  Christian and contributors): the protocol notes
  (`docs/byd-hexstructure.md`) and the real frames used as test fixtures.
- [byd_hvs](https://github.com/bbr111/byd_hvs) and
  [python-bydhvs](https://github.com/bbr111/python-bydhvs) (GPL-3.0, bbr111):
  read to understand the protocol (multi-tower measurement); no code taken.
- The BYD logo of the cover comes from
  [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:BYD_Company,_Ltd._-_Logo.svg).

## Disclaimer

BYD, Battery-Box and Be Connect are trademarks of their owners. This project
is not affiliated with, endorsed by or supported by BYD Company Ltd.

## License

[Apache-2.0](LICENSE)
