// QR Code Model 2 encoder: byte mode, error correction level M, versions 1-15.
// Kept dependency-free so the presentation can generate a scannable code for its own URL.

const RS_BLOCKS = [
  [[1, 26, 16]],
  [[1, 44, 28]],
  [[1, 70, 44]],
  [[2, 50, 32]],
  [[2, 67, 43]],
  [[4, 43, 27]],
  [[4, 49, 31]],
  [[2, 60, 38], [2, 61, 39]],
  [[3, 58, 36], [2, 59, 37]],
  [[4, 69, 43], [1, 70, 44]],
  [[1, 80, 50], [4, 81, 51]],
  [[6, 58, 36], [2, 59, 37]],
  [[8, 59, 37], [1, 60, 38]],
  [[4, 64, 40], [5, 65, 41]],
  [[5, 65, 41], [5, 66, 42]]
];

const ALIGNMENT = [
  [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34],
  [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50],
  [6, 30, 54], [6, 32, 58], [6, 34, 62], [6, 26, 46, 66], [6, 26, 48, 70]
];

const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
let gfValue = 1;
for (let i = 0; i < 255; i += 1) {
  EXP[i] = gfValue;
  LOG[gfValue] = i;
  gfValue <<= 1;
  if (gfValue & 0x100) gfValue ^= 0x11d;
}
for (let i = 255; i < 512; i += 1) EXP[i] = EXP[i - 255];

function gfMul(a, b) {
  return a && b ? EXP[LOG[a] + LOG[b]] : 0;
}

function polyMul(a, b) {
  const result = new Array(a.length + b.length - 1).fill(0);
  for (let i = 0; i < a.length; i += 1) {
    for (let j = 0; j < b.length; j += 1) result[i + j] ^= gfMul(a[i], b[j]);
  }
  return result;
}

function generatorPoly(degree) {
  let poly = [1];
  for (let i = 0; i < degree; i += 1) poly = polyMul(poly, [1, EXP[i]]);
  return poly;
}

function errorCorrection(data, degree) {
  const generator = generatorPoly(degree);
  const result = new Array(degree).fill(0);
  for (const byte of data) {
    const factor = byte ^ result[0];
    result.shift();
    result.push(0);
    for (let i = 0; i < degree; i += 1) result[i] ^= gfMul(generator[i + 1], factor);
  }
  return result;
}

function dataCodewords(text, version) {
  const groups = RS_BLOCKS[version - 1];
  const capacity = groups.reduce((sum, [count, , data]) => sum + count * data, 0);
  const bytes = new TextEncoder().encode(text);
  const bits = [];

  const put = (value, length) => {
    for (let i = length - 1; i >= 0; i -= 1) bits.push((value >>> i) & 1);
  };

  put(4, 4);
  put(bytes.length, version < 10 ? 8 : 16);
  for (const byte of bytes) put(byte, 8);
  put(0, Math.min(4, capacity * 8 - bits.length));
  while (bits.length % 8) put(0, 1);

  let pad = 0xec;
  while (bits.length < capacity * 8) {
    put(pad, 8);
    pad ^= 0xec ^ 0x11;
  }

  const result = [];
  for (let i = 0; i < bits.length; i += 8) {
    let byte = 0;
    for (let j = 0; j < 8; j += 1) byte = (byte << 1) | bits[i + j];
    result.push(byte);
  }
  return result;
}

function interleave(data, version) {
  const blocks = [];
  let offset = 0;
  for (const [count, total, dataLength] of RS_BLOCKS[version - 1]) {
    const ecLength = total - dataLength;
    for (let i = 0; i < count; i += 1) {
      const chunk = data.slice(offset, offset + dataLength);
      offset += dataLength;
      blocks.push({ chunk, ec: errorCorrection(chunk, ecLength) });
    }
  }

  const result = [];
  const dataLength = Math.max(...blocks.map((block) => block.chunk.length));
  for (let i = 0; i < dataLength; i += 1) {
    for (const block of blocks) {
      if (i < block.chunk.length) result.push(block.chunk[i]);
    }
  }
  const ecLength = Math.max(...blocks.map((block) => block.ec.length));
  for (let i = 0; i < ecLength; i += 1) {
    for (const block of blocks) {
      if (i < block.ec.length) result.push(block.ec[i]);
    }
  }
  return result;
}

function bch(data, generator, mask) {
  let remainder = data << (mask === 0x5412 ? 10 : 12);
  const digits = (value) => 32 - Math.clz32(value);
  while (digits(remainder) - digits(generator) >= 0) {
    remainder ^= generator << (digits(remainder) - digits(generator));
  }
  return ((data << (mask === 0x5412 ? 10 : 12)) | remainder) ^ mask;
}

export function encodeQr(text) {
  const bytes = new TextEncoder().encode(text);
  let version = 0;
  for (let candidate = 1; candidate <= RS_BLOCKS.length; candidate += 1) {
    const capacity = RS_BLOCKS[candidate - 1].reduce((sum, [count, , data]) => sum + count * data, 0);
    if (bytes.length + (candidate < 10 ? 2 : 3) <= capacity) {
      version = candidate;
      break;
    }
  }
  if (!version) throw new Error("QR payload is too long");

  const size = version * 4 + 17;
  const modules = Array.from({ length: size }, () => Array(size).fill(0));
  const reserved = Array.from({ length: size }, () => Array(size).fill(false));
  const codewords = interleave(dataCodewords(text, version), version);

  const setFunction = (row, col, dark) => {
    modules[row][col] = dark ? 1 : 0;
    reserved[row][col] = true;
  };

  const finder = (row, col) => {
    for (let dy = -1; dy <= 7; dy += 1) {
      for (let dx = -1; dx <= 7; dx += 1) {
        const r = row + dy;
        const c = col + dx;
        if (r < 0 || r >= size || c < 0 || c >= size) continue;
        const inRing = dy >= 0 && dy <= 6 && dx >= 0 && dx <= 6;
        const dark = inRing && (dy === 0 || dy === 6 || dx === 0 || dx === 6 || (dy >= 2 && dy <= 4 && dx >= 2 && dx <= 4));
        setFunction(r, c, dark);
      }
    }
  };
  finder(0, 0);
  finder(0, size - 7);
  finder(size - 7, 0);

  for (let i = 8; i < size - 8; i += 1) {
    setFunction(6, i, i % 2 === 0);
    setFunction(i, 6, i % 2 === 0);
  }

  const positions = ALIGNMENT[version - 1];
  for (const row of positions) {
    for (const col of positions) {
      if ((row === 6 && col === 6) || (row === 6 && col === size - 7) || (row === size - 7 && col === 6)) continue;
      for (let dy = -2; dy <= 2; dy += 1) {
        for (let dx = -2; dx <= 2; dx += 1) {
          setFunction(row + dy, col + dx, Math.max(Math.abs(dy), Math.abs(dx)) !== 1);
        }
      }
    }
  }
  setFunction(size - 8, 8, true);

  for (let i = 0; i < 15; i += 1) {
    const verticalRow = i < 6 ? i : i < 8 ? i + 1 : size - 15 + i;
    if (!reserved[verticalRow][8]) setFunction(verticalRow, 8, false);
    const horizontalCol = i < 8 ? size - i - 1 : i < 9 ? 15 - i : 15 - i - 1;
    if (!reserved[8][horizontalCol]) setFunction(8, horizontalCol, false);
  }
  if (version >= 7) {
    for (let i = 0; i < 18; i += 1) {
      const row = Math.floor(i / 3);
      const col = i % 3 + size - 11;
      setFunction(row, col, false);
      setFunction(col, row, false);
    }
  }

  let bitIndex = 0;
  let upward = true;
  let row = size - 1;
  for (let col = size - 1; col > 0; col -= 2) {
    const right = col <= 6 ? col - 1 : col;
    while (true) {
      for (let i = 0; i < 2; i += 1) {
        const current = right - i;
        if (!reserved[row][current]) {
          let dark = bitIndex < codewords.length * 8
            ? (codewords[bitIndex >>> 3] >>> (7 - (bitIndex & 7))) & 1
            : 0;
          bitIndex += 1;
          if ((row + current) % 2 === 0) dark ^= 1;
          modules[row][current] = dark;
        }
      }
      row += upward ? -1 : 1;
      if (row < 0 || row >= size) {
        row += upward ? 1 : -1;
        upward = !upward;
        break;
      }
    }
  }

  const formatBits = bch(0, 0x537, 0x5412);
  for (let i = 0; i < 15; i += 1) {
    const dark = ((formatBits >>> i) & 1) === 1;
    if (i < 6) modules[i][8] = dark ? 1 : 0;
    else if (i < 8) modules[i + 1][8] = dark ? 1 : 0;
    else modules[size - 15 + i][8] = dark ? 1 : 0;

    if (i < 8) modules[8][size - i - 1] = dark ? 1 : 0;
    else if (i < 9) modules[8][15 - i] = dark ? 1 : 0;
    else modules[8][15 - i - 1] = dark ? 1 : 0;
  }
  modules[size - 8][8] = 1;

  if (version >= 7) {
    const versionBits = bch(version, 0x1f25, 0);
    for (let i = 0; i < 18; i += 1) {
      const dark = ((versionBits >>> i) & 1) === 1 ? 1 : 0;
      modules[Math.floor(i / 3)][i % 3 + size - 11] = dark;
      modules[i % 3 + size - 11][Math.floor(i / 3)] = dark;
    }
  }

  return modules;
}

export function qrSvg(text, label) {
  const modules = encodeQr(text);
  const quiet = 4;
  const size = modules.length + quiet * 2;
  let path = "";
  modules.forEach((line, row) => {
    line.forEach((dark, col) => {
      if (dark) path += `M${col + quiet} ${row + quiet}h1v1h-1z`;
    });
  });
  return `<svg class="qr-svg" viewBox="0 0 ${size} ${size}" role="img" aria-label="${label}" shape-rendering="crispEdges"><rect width="${size}" height="${size}" fill="#ffffff"/><path d="${path}" fill="#0e2238"/></svg>`;
}
