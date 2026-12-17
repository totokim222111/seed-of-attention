/**
 * Pure TypeScript Float32Array Neural Network & Autograd Primitives for In-Browser JEPA + BC Training.
 * Zero external runtime dependencies — runs identically in Browser Web Workers, main thread, and Node.js!
 *
 * Implements:
 *  - Deterministic seeded PRNG (Mulberry32 + Box-Muller Gaussian)
 *  - Dense Linear layers with He/Xavier initialization + full exact analytical backpropagation
 *  - SiLU (Swish) activation & exact LayerNorm (without affine collapse bias) with full backward pass
 *  - AdamW optimizer with decoupled weight decay & global L2 gradient clipping
 *  - SIGReg (Sketch Isotropic Gaussian Regularizer from LeWorldModel, arXiv:2603.19312)
 *    + VICReg variance floor to strictly prevent JEPA representation collapse!
 */

export class SeededRng {
  private s: number;
  constructor(seed: number) {
    this.s = (seed >>> 0) || 1;
  }
  public next(): number {
    let t = (this.s += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  public gaussian(): number {
    const u1 = Math.max(1e-7, this.next());
    const u2 = this.next();
    return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  }
  public int(maxExclusive: number): number {
    return Math.floor(this.next() * maxExclusive);
  }
}

export interface LinearLayer {
  inDim: number;
  outDim: number;
  w: Float32Array; // [outDim * inDim], row-major (row = output neuron)
  b: Float32Array; // [outDim]
  gw: Float32Array;
  gb: Float32Array;
  mw: Float32Array;
  vw: Float32Array;
  mb: Float32Array;
  vb: Float32Array;
}

export function createLinear(inDim: number, outDim: number, rng: SeededRng, gain = Math.SQRT2): LinearLayer {
  const w = new Float32Array(outDim * inDim);
  const b = new Float32Array(outDim);
  const std = gain / Math.sqrt(inDim);
  for (let i = 0; i < w.length; i++) {
    w[i] = rng.gaussian() * std;
  }
  return {
    inDim,
    outDim,
    w,
    b,
    gw: new Float32Array(w.length),
    gb: new Float32Array(b.length),
    mw: new Float32Array(w.length),
    vw: new Float32Array(w.length),
    mb: new Float32Array(b.length),
    vb: new Float32Array(b.length),
  };
}

export function cloneLinearWeightsOnly(src: LinearLayer): LinearLayer {
  return {
    inDim: src.inDim,
    outDim: src.outDim,
    w: new Float32Array(src.w),
    b: new Float32Array(src.b),
    gw: new Float32Array(src.w.length),
    gb: new Float32Array(src.b.length),
    mw: new Float32Array(src.w.length),
    vw: new Float32Array(src.w.length),
    mb: new Float32Array(src.b.length),
    vb: new Float32Array(src.b.length),
  };
}

export function emaUpdateLinear(target: LinearLayer, source: LinearLayer, tau: number): void {
  const keep = 1 - tau;
  const tw = target.w;
  const sw = source.w;
  for (let i = 0; i < tw.length; i++) tw[i] = tw[i] * keep + sw[i] * tau;
  const tb = target.b;
  const sb = source.b;
  for (let i = 0; i < tb.length; i++) tb[i] = tb[i] * keep + sb[i] * tau;
}

export function zeroGradLinear(layer: LinearLayer): void {
  layer.gw.fill(0);
  layer.gb.fill(0);
}

/** Single-sample forward pass: y = W x + b (4x unrolled for V8 TurboFan speed) */
export function linearForwardSingle(layer: LinearLayer, x: Float32Array, out: Float32Array): void {
  const { inDim, outDim, w, b } = layer;
  const lim = inDim - 3;
  for (let o = 0; o < outDim; o++) {
    let acc = b[o];
    const row = o * inDim;
    let i = 0;
    for (; i < lim; i += 4) {
      acc +=
        w[row + i] * x[i] +
        w[row + i + 1] * x[i + 1] +
        w[row + i + 2] * x[i + 2] +
        w[row + i + 3] * x[i + 3];
    }
    for (; i < inDim; i++) {
      acc += w[row + i] * x[i];
    }
    out[o] = acc;
  }
}

/** Batched forward pass: X[B, inDim] -> Y[B, outDim] (4x unrolled) */
export function linearForwardBatch(layer: LinearLayer, x: Float32Array, batchSize: number, out: Float32Array): void {
  const { inDim, outDim, w, b } = layer;
  const lim = inDim - 3;
  for (let n = 0; n < batchSize; n++) {
    const xOff = n * inDim;
    const yOff = n * outDim;
    for (let o = 0; o < outDim; o++) {
      let acc = b[o];
      const row = o * inDim;
      let i = 0;
      for (; i < lim; i += 4) {
        acc +=
          w[row + i] * x[xOff + i] +
          w[row + i + 1] * x[xOff + i + 1] +
          w[row + i + 2] * x[xOff + i + 2] +
          w[row + i + 3] * x[xOff + i + 3];
      }
      for (; i < inDim; i++) {
        acc += w[row + i] * x[xOff + i];
      }
      out[yOff + o] = acc;
    }
  }
}

/** Batched backward pass: accumulates gw, gb and writes dx[B, inDim] (overwrites dx!) */
export function linearBackwardBatch(
  layer: LinearLayer,
  x: Float32Array,
  dy: Float32Array,
  batchSize: number,
  dx: Float32Array | null
): void {
  const { inDim, outDim, w, gw, gb } = layer;
  if (dx) dx.fill(0);
  for (let n = 0; n < batchSize; n++) {
    const xOff = n * inDim;
    const yOff = n * outDim;
    for (let o = 0; o < outDim; o++) {
      const g = dy[yOff + o];
      if (g === 0) continue;
      gb[o] += g;
      const row = o * inDim;
      if (dx) {
        for (let i = 0; i < inDim; i++) {
          gw[row + i] += g * x[xOff + i];
          dx[xOff + i] += g * w[row + i];
        }
      } else {
        for (let i = 0; i < inDim; i++) {
          gw[row + i] += g * x[xOff + i];
        }
      }
    }
  }
}

/** SiLU activation forward: y = x * sigmoid(x) */
export function siluForward(x: Float32Array, len: number, out: Float32Array): void {
  for (let i = 0; i < len; i++) {
    const v = x[i];
    const sig = 1 / (1 + Math.exp(-Math.max(-20, Math.min(20, v))));
    out[i] = v * sig;
  }
}

/** SiLU backward: dx = dy * (sig + x * sig * (1 - sig)) */
export function siluBackward(x: Float32Array, dy: Float32Array, len: number, dx: Float32Array): void {
  for (let i = 0; i < len; i++) {
    const v = x[i];
    const sig = 1 / (1 + Math.exp(-Math.max(-20, Math.min(20, v))));
    dx[i] = dy[i] * (sig + v * sig * (1 - sig));
  }
}

/** LayerNorm (non-affine, eps=1e-5) forward for batch [B, D], caches invStd[B] & y[B, D] */
export function layerNormForward(
  x: Float32Array,
  batchSize: number,
  dim: number,
  out: Float32Array,
  invStdOut?: Float32Array
): void {
  const eps = 1e-5;
  for (let n = 0; n < batchSize; n++) {
    const off = n * dim;
    let mean = 0;
    for (let i = 0; i < dim; i++) mean += x[off + i];
    mean /= dim;
    let varAcc = 0;
    for (let i = 0; i < dim; i++) {
      const d = x[off + i] - mean;
      varAcc += d * d;
    }
    const invStd = 1 / Math.sqrt(varAcc / dim + eps);
    if (invStdOut) invStdOut[n] = invStd;
    for (let i = 0; i < dim; i++) {
      out[off + i] = (x[off + i] - mean) * invStd;
    }
  }
}

/** Exact LayerNorm backward given normalized output y[B, D], invStd[B], and upstream dy[B, D] */
export function layerNormBackward(
  y: Float32Array,
  invStd: Float32Array,
  dy: Float32Array,
  batchSize: number,
  dim: number,
  dx: Float32Array
): void {
  const invD = 1 / dim;
  for (let n = 0; n < batchSize; n++) {
    const off = n * dim;
    let sumDy = 0;
    let sumDyY = 0;
    for (let i = 0; i < dim; i++) {
      const g = dy[off + i];
      sumDy += g;
      sumDyY += g * y[off + i];
    }
    const s = invStd[n];
    for (let i = 0; i < dim; i++) {
      dx[off + i] = s * (dy[off + i] - (sumDy + y[off + i] * sumDyY) * invD);
    }
  }
}

/**
 * Variance-Floor + Random-Projection Moment Regularizer (inspired by LeWorldModel SIGReg).
 * Note: differs from the paper's characteristic-function Epps-Pulley test; this lightweight CPU version
 * combines a per-dimension std >= 0.78 hinge floor with K random unit-sketch moment penalties
 * (mean=0, var=1, 3rd central moment=0). Accumulates gradients directly into dZ[B, D].
 */
export function sigRegAntiCollapseLossAndGrad(
  z: Float32Array,
  batchSize: number,
  dim: number,
  weight: number,
  rng: SeededRng,
  dz: Float32Array,
  numSketches = 16
): { loss: number; meanStd: number } {
  if (batchSize < 4) return { loss: 0, meanStd: 1 };
  const invB = 1 / batchSize;
  let totalLoss = 0;

  // 1. Per-dimension variance floor (VICReg hinge std >= 0.78) + mean centering
  let meanStdAcc = 0;
  const gamma = 0.78;
  for (let d = 0; d < dim; d++) {
    let mu = 0;
    for (let n = 0; n < batchSize; n++) mu += z[n * dim + d];
    mu *= invB;
    let v = 0;
    for (let n = 0; n < batchSize; n++) {
      const diff = z[n * dim + d] - mu;
      v += diff * diff;
    }
    const varD = v * invB + 1e-4;
    const stdD = Math.sqrt(varD);
    meanStdAcc += stdD;

    if (stdD < gamma) {
      const pen = gamma - stdD;
      totalLoss += (pen * pen) / dim;
      const coeff = (weight * 2 * (-pen) * invB) / (stdD * dim);
      for (let n = 0; n < batchSize; n++) {
        dz[n * dim + d] += coeff * (z[n * dim + d] - mu);
      }
    }
  }

  // 2. SIGReg: Sketch Isotropic Gaussian Regularizer across K random unit directions
  const u = new Float32Array(dim);
  const proj = new Float32Array(batchSize);
  const scaleK = 1 / numSketches;
  for (let k = 0; k < numSketches; k++) {
    let normSq = 0;
    for (let d = 0; d < dim; d++) {
      const g = rng.gaussian();
      u[d] = g;
      normSq += g * g;
    }
    const invNorm = 1 / Math.sqrt(normSq + 1e-8);
    for (let d = 0; d < dim; d++) u[d] *= invNorm;

    let mu = 0;
    for (let n = 0; n < batchSize; n++) {
      let s = 0;
      const off = n * dim;
      for (let d = 0; d < dim; d++) s += z[off + d] * u[d];
      proj[n] = s;
      mu += s;
    }
    mu *= invB;

    let m2 = 0;
    let m3 = 0;
    for (let n = 0; n < batchSize; n++) {
      const c = proj[n] - mu;
      m2 += c * c;
      m3 += c * c * c;
    }
    m2 *= invB; // target = 1.0
    m3 *= invB; // target = 0.0 (symmetry/skewness)

    const lossK = (mu * mu + (m2 - 1) * (m2 - 1) + 0.15 * m3 * m3) * scaleK;
    totalLoss += lossK;

    // Analytical gradient w.r.t. proj[n]
    const wK = weight * scaleK * invB;
    const dMu = 2 * mu;
    const dM2 = 2 * (m2 - 1);
    const dM3 = 0.3 * m3;
    for (let n = 0; n < batchSize; n++) {
      const c = proj[n] - mu;
      const dProj = wK * (dMu + 2 * dM2 * c + 3 * dM3 * (c * c - m2));
      const off = n * dim;
      for (let d = 0; d < dim; d++) {
        dz[off + d] += dProj * u[d];
      }
    }
  }

  return { loss: totalLoss, meanStd: meanStdAcc / dim };
}

/** AdamW step with global L2 gradient clipping across an arbitrary list of layers */
export function adamWStep(
  layers: LinearLayer[],
  stepCount: number,
  lr: number,
  weightDecay = 1e-4,
  maxGradNorm = 1.5
): number {
  let normSq = 0;
  for (const l of layers) {
    for (let i = 0; i < l.gw.length; i++) normSq += l.gw[i] * l.gw[i];
    for (let i = 0; i < l.gb.length; i++) normSq += l.gb[i] * l.gb[i];
  }
  const gradNorm = Math.sqrt(normSq);
  const clipScale = gradNorm > maxGradNorm ? maxGradNorm / (gradNorm + 1e-8) : 1;

  const beta1 = 0.9;
  const beta2 = 0.999;
  const eps = 1e-8;
  const bc1 = 1 - Math.pow(beta1, stepCount);
  const bc2 = 1 - Math.pow(beta2, stepCount);

  for (const l of layers) {
    const { w, b, gw, gb, mw, vw, mb, vb } = l;
    for (let i = 0; i < w.length; i++) {
      const g = gw[i] * clipScale;
      const m = beta1 * mw[i] + (1 - beta1) * g;
      const v = beta2 * vw[i] + (1 - beta2) * g * g;
      mw[i] = m;
      vw[i] = v;
      const mHat = m / bc1;
      const vHat = v / bc2;
      w[i] = w[i] * (1 - lr * weightDecay) - (lr * mHat) / (Math.sqrt(vHat) + eps);
    }
    for (let i = 0; i < b.length; i++) {
      const g = gb[i] * clipScale;
      const m = beta1 * mb[i] + (1 - beta1) * g;
      const v = beta2 * vb[i] + (1 - beta2) * g * g;
      mb[i] = m;
      vb[i] = v;
      const mHat = m / bc1;
      const vHat = v / bc2;
      b[i] -= (lr * mHat) / (Math.sqrt(vHat) + eps);
    }
  }
  return gradNorm;
}

export function countLayerParams(layers: LinearLayer[]): number {
  let total = 0;
  for (const l of layers) total += l.w.length + l.b.length;
  return total;
}

export function sigmoid(x: number): number {
  return 1 / (1 + Math.exp(-Math.max(-18, Math.min(18, x))));
}
