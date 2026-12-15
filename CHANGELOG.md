# Changelog

All notable changes to this integration are documented in this file. The format
follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project
uses [semantic versioning](https://semver.org/).

Describe each change under `## [Unreleased]` as you make it. The Release
workflow moves that section under the version it ships, and the section becomes
the notes of the version's GitHub Release.

## [Unreleased]

## [1.0.0] - 2026-12-15

### Added

- BYD Battery-Box Premium HVS, HVM and HVL read locally from the BMU (port
  8080), with the requests of BYD's Be Connect tool: state of charge and
  health, energy remaining, charge and discharge power, current, voltages,
  highest and lowest cell voltage and their spread, temperatures, energy
  charged and discharged (battery indexes of energy tracking), modules and the
  errors of the BMU.
- Tower and cell details (HVS and HVM, every 10 minutes): balancing cells,
  extreme cells with their number, BMS warnings; one device per tower on
  multi-tower systems.
- One connection per read, one request at a time, closed at the end: the BMU
  stays free for Be Connect between two reads.
- "BYD battery" dashboard widget; scene triggers for a new BMU error, the BMU
  lost and back; "Read the BYD battery" scene action; "Test the connection"
  button.
- English, French, German and Spanish.

[Unreleased]: https://github.com/guim31/gladys-byd-battery-box/compare/v1.0.0...HEAD
[1.0.0]: https://github.com/guim31/gladys-byd-battery-box/releases/tag/v1.0.0
