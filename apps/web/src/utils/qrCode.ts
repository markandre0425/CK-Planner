// Pure TypeScript ISO/IEC 18004 QR Code generator (Byte mode, ECC Level M, Versions 1–6).
// Produces a genuine scannable QR matrix and SVG/Canvas output with zero external dependencies.

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let expValue = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = expValue;
    GF_LOG[expValue] = i;
    expValue <<= 1;
    if (expValue & 0x100) expValue ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) {
    GF_EXP[i] = GF_EXP[i - 255];
  }
})();

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(degree: number): Uint8Array {
  let poly = new Uint8Array([1]);
  for (let i = 0; i < degree; i++) {
    const next = new Uint8Array(poly.length + 1);
    const factor = GF_EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], factor);
    }
    poly = next;
  }
  return poly;
}

function rsRemainder(data: Uint8Array, ecCount: number): Uint8Array {
  const gen = rsGeneratorPoly(ecCount);
  const rem = new Uint8Array(ecCount);
  for (let i = 0; i < data.length; i++) {
    const factor = data[i] ^ rem[0];
    rem.copyWithin(0, 1);
    rem[ecCount - 1] = 0;
    if (factor !== 0) {
      for (let j = 0; j < ecCount; j++) {
        rem[j] ^= gfMul(gen[j + 1], factor);
      }
    }
  }
  return rem;
}

interface VersionSpec {
  version: number;
  size: number;
  totalDataCodewords: number;
  ecPerBlock: number;
  blocks: number;
  alignmentCenters: number[];
}

// ISO/IEC 18004 ECC Level M parameters for Versions 1..6 (supports up to 106 UTF-8 bytes)
const VERSION_SPECS_M: VersionSpec[] = [
  { version: 1, size: 21, totalDataCodewords: 16, ecPerBlock: 10, blocks: 1, alignmentCenters: [] },
  { version: 2, size: 25, totalDataCodewords: 28, ecPerBlock: 16, blocks: 1, alignmentCenters: [6, 18] },
  { version: 3, size: 29, totalDataCodewords: 44, ecPerBlock: 26, blocks: 1, alignmentCenters: [6, 22] },
  { version: 4, size: 33, totalDataCodewords: 64, ecPerBlock: 18, blocks: 2, alignmentCenters: [6, 26] },
  { version: 5, size: 37, totalDataCodewords: 86, ecPerBlock: 24, blocks: 2, alignmentCenters: [6, 30] },
  { version: 6, size: 41, totalDataCodewords: 108, ecPerBlock: 16, blocks: 4, alignmentCenters: [6, 34] },
];

// Format info strings for ECC Level M (00) and masks 0..7 (BCH(15,5) masked with 0x5412)
const FORMAT_INFO_M = [
  0x5412, 0x5125, 0x5e7c, 0x5b4b, 0x45f9, 0x40ce, 0x4f97, 0x4aa0,
];

function selectVersion(byteLength: number): VersionSpec {
  // Byte mode overhead: 4-bit mode + 8-bit length = 12 bits (2 bytes max before terminator)
  for (const spec of VERSION_SPECS_M) {
    if (byteLength + 2 <= spec.totalDataCodewords) {
      return spec;
    }
  }
  throw new Error('QR payload is too long (max 106 bytes).');
}

function buildCodewords(bytes: Uint8Array, spec: VersionSpec): Uint8Array {
  const bits: number[] = [];
  const pushBits = (value: number, count: number) => {
    for (let i = count - 1; i >= 0; i--) {
      bits.push((value >>> i) & 1);
    }
  };

  // Mode indicator: Byte mode (0100)
  pushBits(0b0100, 4);
  // Character count (8 bits for versions 1..9)
  pushBits(bytes.length, 8);
  for (let i = 0; i < bytes.length; i++) {
    pushBits(bytes[i], 8);
  }

  const maxBits = spec.totalDataCodewords * 8;
  // Terminator (up to 4 zero bits)
  const terminator = Math.min(4, maxBits - bits.length);
  pushBits(0, terminator);
  // Pad to byte boundary
  while (bits.length % 8 !== 0) {
    bits.push(0);
  }

  const data = new Uint8Array(spec.totalDataCodewords);
  let byteIdx = 0;
  for (let i = 0; i < bits.length; i += 8) {
    let byteVal = 0;
    for (let j = 0; j < 8; j++) {
      byteVal = (byteVal << 1) | bits[i + j];
    }
    data[byteIdx++] = byteVal;
  }

  const padBytes = [0xec, 0x11];
  let padIdx = 0;
  while (byteIdx < spec.totalDataCodewords) {
    data[byteIdx++] = padBytes[padIdx % 2];
    padIdx++;
  }

  // Split into RS blocks (all specs 1..6 level M have equal block sizes)
  const blockSize = spec.totalDataCodewords / spec.blocks;
  const dataBlocks: Uint8Array[] = [];
  const ecBlocks: Uint8Array[] = [];
  for (let b = 0; b < spec.blocks; b++) {
    const slice = data.slice(b * blockSize, (b + 1) * blockSize);
    dataBlocks.push(slice);
    ecBlocks.push(rsRemainder(slice, spec.ecPerBlock));
  }

  const totalCodewords = spec.totalDataCodewords + spec.blocks * spec.ecPerBlock;
  const interleaved = new Uint8Array(totalCodewords);
  let out = 0;
  for (let i = 0; i < blockSize; i++) {
    for (let b = 0; b < spec.blocks; b++) {
      interleaved[out++] = dataBlocks[b][i];
    }
  }
  for (let i = 0; i < spec.ecPerBlock; i++) {
    for (let b = 0; b < spec.blocks; b++) {
      interleaved[out++] = ecBlocks[b][i];
    }
  }
  return interleaved;
}

function buildMatrix(spec: VersionSpec, codewords: Uint8Array): boolean[][] {
  const matrixSize = spec.size;
  const modules: boolean[][] = Array.from({ length: matrixSize }, () => Array<boolean>(matrixSize).fill(false));
  const isFunc: boolean[][] = Array.from({ length: matrixSize }, () => Array<boolean>(matrixSize).fill(false));

  const setFunc = (row: number, col: number, dark: boolean) => {
    if (row < 0 || row >= matrixSize || col < 0 || col >= matrixSize) return;
    modules[row][col] = dark;
    isFunc[row][col] = true;
  };

  // Finder patterns + separators
  const drawFinder = (top: number, left: number) => {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const row = top + dr;
        const col = left + dc;
        if (row < 0 || row >= matrixSize || col < 0 || col >= matrixSize) continue;
        const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
        const isBorder = dr === 0 || dr === 6 || dc === 0 || dc === 6;
        const isCenter = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
        setFunc(row, col, inOuter && (isBorder || isCenter));
      }
    }
  };

  drawFinder(0, 0);
  drawFinder(0, matrixSize - 7);
  drawFinder(matrixSize - 7, 0);

  // Timing patterns
  for (let i = 8; i < matrixSize - 8; i++) {
    setFunc(6, i, i % 2 === 0);
    setFunc(i, 6, i % 2 === 0);
  }

  // Alignment patterns
  const centers = spec.alignmentCenters;
  for (let i = 0; i < centers.length; i++) {
    for (let j = 0; j < centers.length; j++) {
      const rCenter = centers[i];
      const cCenter = centers[j];
      const overlapsFinder =
        (rCenter < 9 && cCenter < 9) ||
        (rCenter < 9 && cCenter > matrixSize - 10) ||
        (rCenter > matrixSize - 10 && cCenter < 9);
      if (overlapsFinder) continue;
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          const dist = Math.max(Math.abs(dr), Math.abs(dc));
          setFunc(rCenter + dr, cCenter + dc, dist !== 1);
        }
      }
    }
  }

  // Dark module
  setFunc(4 * spec.version + 9, 8, true);

  // Reserve format info cells
  for (let i = 0; i < 9; i++) {
    if (i !== 6) {
      setFunc(8, i, false);
      setFunc(i, 8, false);
    }
  }
  for (let i = 0; i < 8; i++) {
    setFunc(8, matrixSize - 1 - i, false);
    if (i < 7) {
      setFunc(matrixSize - 1 - i, 8, false);
    }
  }

  // Place data bits in zig-zag order
  let bitIdx = 0;
  const totalBits = codewords.length * 8;
  for (let right = matrixSize - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    const upward = ((matrixSize - 1 - right) >> 1) % 2 === 0;
    for (let step = 0; step < matrixSize; step++) {
      const row = upward ? matrixSize - 1 - step : step;
      for (let colOffset = 0; colOffset < 2; colOffset++) {
        const col = right - colOffset;
        if (isFunc[row][col]) continue;
        let dark = false;
        if (bitIdx < totalBits) {
          const byte = codewords[bitIdx >> 3];
          dark = ((byte >>> (7 - (bitIdx & 7))) & 1) === 1;
          bitIdx++;
        }
        modules[row][col] = dark;
      }
    }
  }

  // Choose mask with lowest simple penalty
  const maskPredicate = (mask: number, r: number, c: number): boolean => {
    switch (mask) {
      case 0: return (r + c) % 2 === 0;
      case 1: return r % 2 === 0;
      case 2: return c % 3 === 0;
      case 3: return (r + c) % 3 === 0;
      case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
      case 5: return ((r * c) % 2) + ((r * c) % 3) === 0;
      case 6: return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
      default: return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
    }
  };

  const applyFormat = (grid: boolean[][], mask: number) => {
    const bits = FORMAT_INFO_M[mask];
    const getBit = (i: number) => ((bits >>> i) & 1) === 1;

    // Top-left around finder
    const tlCoords: Array<[number, number]> = [
      [8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8],
      [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8],
    ];
    for (let i = 0; i < 15; i++) {
      const [row, col] = tlCoords[i];
      grid[row][col] = getBit(14 - i);
    }
    // Bottom-left & top-right
    for (let i = 0; i < 7; i++) {
      grid[matrixSize - 1 - i][8] = getBit(14 - i);
    }
    for (let i = 0; i < 8; i++) {
      grid[8][matrixSize - 8 + i] = getBit(7 - i);
    }
  };

  const scorePenalty = (grid: boolean[][]): number => {
    let penalty = 0;
    for (let r = 0; r < matrixSize; r++) {
      let run = 1;
      for (let c = 1; c < matrixSize; c++) {
        if (grid[r][c] === grid[r][c - 1]) {
          run++;
        } else {
          if (run >= 5) penalty += 3 + (run - 5);
          run = 1;
        }
      }
      if (run >= 5) penalty += 3 + (run - 5);
    }
    for (let c = 0; c < matrixSize; c++) {
      let run = 1;
      for (let r = 1; r < matrixSize; r++) {
        if (grid[r][c] === grid[r - 1][c]) {
          run++;
        } else {
          if (run >= 5) penalty += 3 + (run - 5);
          run = 1;
        }
      }
      if (run >= 5) penalty += 3 + (run - 5);
    }
    for (let r = 0; r < matrixSize - 1; r++) {
      for (let c = 0; c < matrixSize - 1; c++) {
        const cell = grid[r][c];
        if (cell === grid[r][c + 1] && cell === grid[r + 1][c] && cell === grid[r + 1][c + 1]) {
          penalty += 3;
        }
      }
    }
    let darkCount = 0;
    for (let r = 0; r < matrixSize; r++) {
      for (let c = 0; c < matrixSize; c++) {
        if (grid[r][c]) darkCount++;
      }
    }
    const pct = Math.abs((darkCount * 100) / (matrixSize * matrixSize) - 50);
    penalty += Math.floor(pct / 5) * 10;
    return penalty;
  };

  let bestGrid: boolean[][] = modules;
  let bestScore = Number.POSITIVE_INFINITY;

  for (let mask = 0; mask < 8; mask++) {
    const candidate = modules.map((row, r) =>
      row.map((val, c) => (isFunc[r][c] ? val : maskPredicate(mask, r, c) ? !val : val))
    );
    applyFormat(candidate, mask);
    const score = scorePenalty(candidate);
    if (score < bestScore) {
      bestScore = score;
      bestGrid = candidate;
    }
  }

  return bestGrid;
}

export function generateQrMatrix(text: string): boolean[][] {
  const bytes = new TextEncoder().encode(text);
  const spec = selectVersion(bytes.length);
  const codewords = buildCodewords(bytes, spec);
  return buildMatrix(spec, codewords);
}

function escapeWifiField(value: string): string {
  return value.replace(/([\\;,:"])/g, '\\$1');
}

export function buildWifiQrPayload(ssid: string, password: string): string {
  return `WIFI:T:WPA;S:${escapeWifiField(ssid.trim() || 'CK Transient Inn 4-224')};P:${escapeWifiField(password)};;`;
}
