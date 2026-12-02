# SvdIntel — SVD Peripheral & Register Intelligence

Silicon-awareness for C/C++ editing, powered by the target MCU's `.svd` file.
First slice of the *embedded-clangd* community track (idea #25).

## Features

- **Hover** on `GPIOA->ODR` → register description, offset, bit-field list
- **Hover** on `GPIOA->ODR.OD0` → bit-field description + bit range
- **Hover** on bare `GPIOA` → peripheral description, base address, registers
- **Completion** after `PERIPH->` → that peripheral's registers
- **Completion** after `PERIPH->REG.` → that register's bit-fields
- SVD auto-detected in workspace, or set `svdintel.svdPath`

## Commands

- `SvdIntel: Select SVD File` — pin a specific `.svd`
- `SvdIntel: Show Status` — loaded device/peripheral/register counts

## Settings

- `svdintel.svdPath` — absolute path to `.svd` (empty = auto-detect)
- `svdintel.autoDetect` — workspace scan for `*.svd` (default on)

## Notes

Regex-based name matching (not a clangd plugin yet) — covers the common
`PERIPH->REG` CMSIS style. Works alongside clangd; install both.

## Test

```
npm install
npm test
```
