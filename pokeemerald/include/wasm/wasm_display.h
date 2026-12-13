#ifndef GUARD_WASM_DISPLAY_H
#define GUARD_WASM_DISPLAY_H

#include "gba/types.h"

void WasmBeginHblankScanlines(void);
void WasmRecordHblankScanline(u32 y);
void WasmEndHblankScanlines(void);
void WasmClearHblankScanlines(void);

#endif // GUARD_WASM_DISPLAY_H
