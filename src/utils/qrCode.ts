/**
 * Zero-dependency ISO/IEC 18004 QR Code Matrix & SVG Generator
 * Supports Versions 1–10 (Error Correction Level L, Byte Mode, up to 271 bytes)
 * including multi-block Reed-Solomon interleaving and full alignment grids.
 */

const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
let gfVal = 1;
for (let i = 0; i < 255; i++) {
  EXP[i] = gfVal;
  EXP[i + 255] = gfVal;
  LOG[gfVal] = i;
  gfVal = (gfVal << 1) ^ (gfVal >= 128 ? 0x11d : 0);
}

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return EXP[LOG[a] + LOG[b]];
}

function rsGenPoly(n: number): Uint8Array {
  let poly = new Uint8Array([1]);
  for (let i = 0; i < n; i++) {
    const next = new Uint8Array(poly.length + 1);
    const factor = EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= gfMul(poly[j], factor);
      next[j + 1] ^= poly[j];
    }
    poly = next;
  }
  return poly;
}

function rsCompute(data: Uint8Array, ecCount: number): Uint8Array {
  const gen = rsGenPoly(ecCount);
  const res = new Uint8Array(ecCount);
  for (let i = 0; i < data.length; i++) {
    const coef = data[i] ^ res[0];
    res.copyWithin(0, 1);
    res[ecCount - 1] = 0;
    for (let j = 0; j < ecCount; j++) {
      res[j] ^= gfMul(gen[j], coef);
    }
  }
  return res;
}

// ISO/IEC 18004 Level-L block specifications for Versions 1–10:
// [version, totalDataBytes, ecBytesPerBlock, group1Blocks, group1DataBytes, group2Blocks, group2DataBytes]
const VERSION_SPECS: [number, number, number, number, number, number, number][] = [
  [1, 19, 7, 1, 19, 0, 0],
  [2, 34, 10, 1, 34, 0, 0],
  [3, 55, 15, 1, 55, 0, 0],
  [4, 80, 20, 1, 80, 0, 0],
  [5, 108, 26, 1, 108, 0, 0],
  [6, 136, 18, 2, 68, 0, 0],
  [7, 156, 20, 2, 78, 0, 0],
  [8, 194, 24, 2, 97, 0, 0],
  [9, 232, 30, 2, 116, 0, 0],
  [10, 274, 18, 2, 68, 2, 69],
];

const ALIGNMENT_POSITIONS: Record<number, number[]> = {
  1: [],
  2: [6, 18],
  3: [6, 22],
  4: [6, 26],
  5: [6, 30],
  6: [6, 34],
  7: [6, 22, 38],
  8: [6, 24, 42],
  9: [6, 26, 46],
  10: [6, 28, 50],
};

// Version information bitstrings for versions >= 7 (ISO/IEC 18004 Annex D)
const VERSION_INFO_BITS: Record<number, number> = {
  7: 0x07c94,
  8: 0x085bc,
  9: 0x09a99,
  10: 0x0a4d3,
};

export function generateQrMatrix(text: string): boolean[][] {
  const textBytes = new TextEncoder().encode(text);
  const dataLen = textBytes.length;

  let spec = VERSION_SPECS[VERSION_SPECS.length - 1];
  let matched = false;
  for (const candidate of VERSION_SPECS) {
    const v = candidate[0];
    const cap = candidate[1];
    const countBits = v <= 9 ? 8 : 16;
    const overheadBytes = Math.ceil((4 + countBits) / 8);
    if (dataLen + overheadBytes <= cap) {
      spec = candidate;
      matched = true;
      break;
    }
  }
  if (!matched) {
    throw new Error(`QR payload exceeds Version 10-L capacity (${dataLen} bytes)`);
  }

  const [chosenVersion, dataCapacity, ecPerBlock, g1Blocks, g1DataLen, g2Blocks, g2DataLen] = spec;
  const charCountBits = chosenVersion <= 9 ? 8 : 16;

  const bits: number[] = [];
  const pushBits = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i--) {
      bits.push((val >>> i) & 1);
    }
  };

  // Byte mode = 0100
  pushBits(0b0100, 4);
  pushBits(dataLen, charCountBits);
  for (let i = 0; i < dataLen; i++) {
    pushBits(textBytes[i], 8);
  }

  const remainingBits = dataCapacity * 8 - bits.length;
  pushBits(0, Math.min(4, Math.max(0, remainingBits)));
  while (bits.length % 8 !== 0) {
    bits.push(0);
  }

  const padBytes = [0xec, 0x11];
  let padIdx = 0;
  while (bits.length < dataCapacity * 8) {
    pushBits(padBytes[padIdx % 2], 8);
    padIdx++;
  }

  const dataCodewords = new Uint8Array(dataCapacity);
  for (let i = 0; i < dataCapacity; i++) {
    let byteVal = 0;
    for (let b = 0; b < 8; b++) {
      byteVal = (byteVal << 1) | bits[i * 8 + b];
    }
    dataCodewords[i] = byteVal;
  }

  // Split into RS blocks and interleave per ISO/IEC 18004
  const dataBlocks: Uint8Array[] = [];
  const ecBlocks: Uint8Array[] = [];
  let offset = 0;
  for (let b = 0; b < g1Blocks; b++) {
    const block = dataCodewords.subarray(offset, offset + g1DataLen);
    offset += g1DataLen;
    dataBlocks.push(block);
    ecBlocks.push(rsCompute(block, ecPerBlock));
  }
  for (let b = 0; b < g2Blocks; b++) {
    const block = dataCodewords.subarray(offset, offset + g2DataLen);
    offset += g2DataLen;
    dataBlocks.push(block);
    ecBlocks.push(rsCompute(block, ecPerBlock));
  }

  const interleaved: number[] = [];
  const maxDataBlockLen = Math.max(g1DataLen, g2DataLen);
  for (let i = 0; i < maxDataBlockLen; i++) {
    for (const block of dataBlocks) {
      if (i < block.length) interleaved.push(block[i]);
    }
  }
  for (let i = 0; i < ecPerBlock; i++) {
    for (const ec of ecBlocks) {
      interleaved.push(ec[i]);
    }
  }
  const allCodewords = new Uint8Array(interleaved);

  const size = 17 + 4 * chosenVersion;
  const matrix: (boolean | null)[][] = Array.from({ length: size }, () => Array(size).fill(null));
  const isFunction: boolean[][] = Array.from({ length: size }, () => Array(size).fill(false));

  const setModule = (r: number, c: number, val: boolean, isFunc = true) => {
    if (r >= 0 && r < size && c >= 0 && c < size) {
      matrix[r][c] = val;
      if (isFunc) isFunction[r][c] = true;
    }
  };

  const drawFinder = (r: number, c: number) => {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const row = r + dr;
        const col = c + dc;
        if (row < 0 || row >= size || col < 0 || col >= size) continue;
        if (dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6) {
          const isBorder = dr === 0 || dr === 6 || dc === 0 || dc === 6;
          const isCenter = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
          setModule(row, col, isBorder || isCenter);
        } else {
          setModule(row, col, false);
        }
      }
    }
  };

  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  for (let i = 8; i < size - 8; i++) {
    setModule(6, i, i % 2 === 0);
    setModule(i, 6, i % 2 === 0);
  }

  setModule(4 * chosenVersion + 9, 8, true);

  for (let i = 0; i < 9; i++) {
    if (!isFunction[8][i]) setModule(8, i, false);
    if (!isFunction[i][8]) setModule(i, 8, false);
  }
  for (let i = 0; i < 8; i++) {
    if (!isFunction[8][size - 1 - i]) setModule(8, size - 1 - i, false);
    if (!isFunction[size - 1 - i][8]) setModule(size - 1 - i, 8, false);
  }

  const centers = ALIGNMENT_POSITIONS[chosenVersion] || [];
  for (const ar of centers) {
    for (const ac of centers) {
      if (isFunction[ar][ac]) continue;
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          const isDark = Math.max(Math.abs(dr), Math.abs(dc)) !== 1;
          setModule(ar + dr, ac + dc, isDark);
        }
      }
    }
  }

  if (chosenVersion >= 7) {
    const vInfo = VERSION_INFO_BITS[chosenVersion];
    for (let i = 0; i < 18; i++) {
      const bit = ((vInfo >>> i) & 1) === 1;
      const a = Math.floor(i / 3);
      const b = (i % 3) + size - 11;
      setModule(a, b, bit);
      setModule(b, a, bit);
    }
  }

  let bitIdx = 0;
  const totalBitsCount = allCodewords.length * 8;
  let right = size - 1;
  let upward = true;

  while (right > 0) {
    if (right === 6) right--;
    const rows = upward
      ? Array.from({ length: size }, (_, i) => size - 1 - i)
      : Array.from({ length: size }, (_, i) => i);

    for (const r of rows) {
      for (let c = 0; c < 2; c++) {
        const col = right - c;
        if (!isFunction[r][col]) {
          let bit = false;
          if (bitIdx < totalBitsCount) {
            const byte = allCodewords[Math.floor(bitIdx / 8)];
            bit = ((byte >>> (7 - (bitIdx % 8))) & 1) === 1;
            bitIdx++;
          }
          const mask = (r + col) % 2 === 0;
          matrix[r][col] = bit !== mask;
        }
      }
    }
    right -= 2;
    upward = !upward;
  }

  const formatInfo = 0x77c4; // Level L + Mask 0
  for (let i = 0; i < 15; i++) {
    const bit = ((formatInfo >>> (14 - i)) & 1) === 1;
    if (i < 6) matrix[i][8] = bit;
    else if (i < 8) matrix[i + 1][8] = bit;
    else matrix[size - (15 - i)][8] = bit;

    if (i < 8) matrix[8][size - 1 - i] = bit;
    else if (i < 9) matrix[8][15 - i] = bit;
    else matrix[8][14 - i] = bit;
  }

  return matrix.map(row => row.map(cell => Boolean(cell)));
}

export function generateQrSvgPath(text: string): { path: string; size: number } {
  const matrix = generateQrMatrix(text);
  const size = matrix.length;
  let d = '';

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (matrix[r][c]) {
        d += `M${c},${r}h1v1h-1z `;
      }
    }
  }

  return { path: d, size };
}
