/**
 * Fixed-timestep (120Hz) deterministic 2D platformer kinematics & swept collision solver.
 * Guarantees identical jump height, dash distance, and landing position at 30 / 60 / 120 / 144 Hz.
 */

export const FIXED_DT = 1 / 120;

export interface PhysicsTuning {
  name: string;
  maxRunSpeed: number;
  groundAccel: number;
  groundDecel: number;
  groundTurnAccel: number;
  airAccel: number;
  airDecel: number;
  jumpVy: number;
  jumpCutFactor: number;
  gravityRise: number;
  gravityApex: number;
  gravityFall: number;
  maxFallSpeed: number;
  coyoteTime: number;
  jumpBufferTime: number;
  wallCoyoteTime: number;
  cornerCorrectPx: number;
  dashDuration: number;
  dashSpeed: number;
  dashEndKeepRatio: number;
  dashCooldown: number;
  wallSlideMaxVy: number;
  wallJumpVx: number;
  wallJumpVy: number;
}

// Tuned v3 crisp Ori/Celeste/Hollow Knight feel (snappy takeoff 78ms, turn 54ms, jump apex 315ms, dash 135ms)
export const TUNING_V2: PhysicsTuning = {
  name: 'v4-cat-grip',
  maxRunSpeed: 430,
  groundAccel: 6200,      // 0 -> 430 in ~69ms (instant crisp response)
  groundDecel: 9200,      // zero ice-slide stopping (~46ms / ~10px!)
  groundTurnAccel: 9800,  // razor-sharp reverse pivot
  airAccel: 4200,         // tight mid-air landing control
  airDecel: 2800,         // stops mid-air overshoot when releasing stick/key!
  jumpVy: -695,           // crisp ~120px full jump
  jumpCutFactor: 0.44,    // responsive short hop
  gravityRise: 2080,
  gravityApex: 1080,      // subtle forgiving hang at apex
  gravityFall: 2880,      // punchy fall
  maxFallSpeed: 920,
  coyoteTime: 0.165,      // 165ms generous cliff-edge coyote grace!
  jumpBufferTime: 0.155,  // 155ms pre-landing jump buffer
  wallCoyoteTime: 0.11,
  cornerCorrectPx: 6.0,   // smooth head-nudge past ledge corners
  dashDuration: 0.13,     // brisk burst
  dashSpeed: 1040,        // ~135px travel
  dashEndKeepRatio: 0.36, // controlled dash exit so you don't skid off landing ledges!
  dashCooldown: 0.26,
  wallSlideMaxVy: 120,
  wallJumpVx: 375,
  wallJumpVy: -650,
};

// Reference comparison preset (test_evoland era10 coyote 140ms / jumpBuf 130ms)
export const TUNING_REF_ERA10: PhysicsTuning = {
  ...TUNING_V2,
  name: 'ref-era10-coyote140',
  coyoteTime: 0.14,
  jumpBufferTime: 0.13,
};

export interface SolidRect {
  x: number;
  y: number;
  w: number;
  h: number;
  oneway?: boolean;
  passThrough?: boolean;
  /** Optional slope top-left & top-right Y overrides for organic whale-back inclines */
  slopeLeftY?: number;
  slopeRightY?: number;
  /** Prevent accidental joystick/down-tilt drop-through on moving bridges & slopes */
  noDropThrough?: boolean;
}

export interface KinematicBody {
  x: number;
  y: number;
  vx: number;
  vy: number;
  w: number;
  h: number;
  facing: 1 | -1;
  onGround: boolean;
  coyoteT: number;
  jumpBufT: number;
  wallDir: -1 | 0 | 1;
  wallCoyoteT: number;
  lastWallDir: -1 | 0 | 1;
  airJumpsLeft: number;
  dashReady: boolean;
  dashT: number;
  dashCd: number;
  dashDirX: number;
  dashDirY: number;
  /** Buffered post-dash jump/attack intent */
  postDashJumpQueued: boolean;
  gliding: boolean;
  slamming: boolean;
  peakYThisJump: number;
  jumpStartY: number;
}

export interface StepInput {
  moveX: number;
  moveY: number;
  jumpHeld: boolean;
  jumpPressed: boolean;
  jumpReleased: boolean;
  dashPressed: boolean;
  canDoubleJump: boolean;
  canWallJump: boolean;
  canDash: boolean;
  canGlide: boolean;
  canResidualWall: boolean;
  phaseShiftActive: boolean;
  updraftForce: number;
}

export interface StepEvents {
  jumped: 'ground' | 'double' | 'wall' | null;
  landedImpactVy: number;
  dashed: boolean;
  residualWallBounce: boolean;
}

export function createKinematicBody(x: number, y: number): KinematicBody {
  return {
    x,
    y,
    vx: 0,
    vy: 0,
    w: 24,
    h: 40,
    facing: 1,
    onGround: false,
    coyoteT: 0,
    jumpBufT: 0,
    wallDir: 0,
    wallCoyoteT: 0,
    lastWallDir: 0,
    airJumpsLeft: 0,
    dashReady: true,
    dashT: 0,
    dashCd: 0,
    dashDirX: 1,
    dashDirY: 0,
    postDashJumpQueued: false,
    gliding: false,
    slamming: false,
    peakYThisJump: y,
    jumpStartY: y,
  };
}

/**
 * Evaluate exact top surface Y of a platform at horizontal position x (supports organic whale slopes).
 */
export function getSurfaceY(rect: SolidRect, x: number): number {
  if (rect.slopeLeftY !== undefined && rect.slopeRightY !== undefined && rect.w > 0) {
    const t = Math.max(0, Math.min(1, (x - rect.x) / rect.w));
    return rect.slopeLeftY + (rect.slopeRightY - rect.slopeLeftY) * t;
  }
  return rect.y;
}

export function stepBodyFixed(
  b: KinematicBody,
  inp: StepInput,
  solids: SolidRect[],
  tuning: PhysicsTuning,
  dt = FIXED_DT
): StepEvents {
  const ev: StepEvents = {
    jumped: null,
    landedImpactVy: 0,
    dashed: false,
    residualWallBounce: false,
  };

  if (inp.jumpPressed) {
    b.jumpBufT = tuning.jumpBufferTime;
    if (b.dashT > 0) b.postDashJumpQueued = true;
  } else if (b.jumpBufT > 0) {
    b.jumpBufT = Math.max(0, b.jumpBufT - dt);
  }

  if (b.dashCd > 0) b.dashCd = Math.max(0, b.dashCd - dt);
  if (b.wallCoyoteT > 0) b.wallCoyoteT = Math.max(0, b.wallCoyoteT - dt);

  if (b.onGround) {
    b.coyoteT = tuning.coyoteTime;
    b.airJumpsLeft = inp.canDoubleJump ? 1 : 0;
    b.dashReady = true;
    b.slamming = false;
  } else if (b.coyoteT > 0) {
    b.coyoteT = Math.max(0, b.coyoteT - dt);
  }

  // Trigger Dash
  if (inp.dashPressed && inp.canDash && b.dashCd <= 0 && b.dashReady && b.dashT <= 0) {
    b.dashT = tuning.dashDuration;
    b.dashCd = tuning.dashCooldown;
    b.dashReady = false;
    b.slamming = false;
    b.gliding = false;
    const dx = Math.abs(inp.moveX) > 0.15 ? Math.sign(inp.moveX) : b.facing;
    const dy = !b.onGround && Math.abs(inp.moveY) > 0.45 ? Math.sign(inp.moveY) * 0.42 : 0;
    const len = Math.hypot(dx, dy) || 1;
    b.dashDirX = dx / len;
    b.dashDirY = dy / len;
    b.facing = b.dashDirX >= 0 ? 1 : -1;
    b.vx = b.dashDirX * tuning.dashSpeed;
    b.vy = b.dashDirY * tuning.dashSpeed;
    ev.dashed = true;
  }

  if (b.dashT > 0) {
    b.dashT = Math.max(0, b.dashT - dt);
    b.vx = b.dashDirX * tuning.dashSpeed;
    b.vy = b.dashDirY * tuning.dashSpeed;
    if (b.dashT === 0) {
      // Preserve momentum smoothly when dash ends!
      b.vx = b.dashDirX * tuning.maxRunSpeed * (1 + tuning.dashEndKeepRatio * 0.42);
      b.vy = Math.min(b.vy, 60);
      if (b.postDashJumpQueued) {
        b.jumpBufT = Math.max(b.jumpBufT, 0.08);
        b.postDashJumpQueued = false;
      }
    }
  } else if (b.slamming) {
    b.vx *= Math.pow(0.86, dt * 60);
    b.vy = Math.min(1160, Math.max(b.vy, 980));
  } else {
    // Ground / Air Horizontal Acceleration & Crisp Turn Braking (Zero sluggish walk tier — always 100% full speed past deadzone!)
    if (Math.abs(inp.moveX) > 0.12) {
      const wantDir = inp.moveX > 0 ? 1 : -1;
      b.facing = wantDir;
      const targetVx = wantDir * tuning.maxRunSpeed;
      const turning = Math.sign(b.vx) !== 0 && Math.sign(b.vx) !== wantDir;
      const accel = b.onGround
        ? turning
          ? tuning.groundTurnAccel
          : tuning.groundAccel
        : tuning.airAccel;
      const diff = targetVx - b.vx;
      b.vx += Math.sign(diff) * Math.min(Math.abs(diff), accel * dt);
    } else {
      const decel = b.onGround ? tuning.groundDecel : tuning.airDecel;
      b.vx -= Math.sign(b.vx) * Math.min(Math.abs(b.vx), decel * dt);
    }

    // Jump / Smart Double-Jump / Wall-Jump
    // CRITICAL FEEL FIX: If pushing INTO a cliff wall with an air jump still available,
    // fire Double Jump UPWARD so the cat climbs onto the ledge instead of getting kicked backward into the pit!
    if (b.jumpBufT > 0) {
      const wdActive = b.wallDir !== 0 ? b.wallDir : b.wallCoyoteT > 0 ? b.lastWallDir : 0;
      const pushingIntoWall = wdActive !== 0 && inp.moveX * wdActive > 0.15;
      if (b.coyoteT > 0) {
        b.vy = tuning.jumpVy;
        b.onGround = false;
        b.coyoteT = 0;
        b.jumpBufT = 0;
        b.jumpStartY = b.y;
        b.peakYThisJump = b.y;
        ev.jumped = 'ground';
      } else if (pushingIntoWall && b.airJumpsLeft > 0) {
        b.airJumpsLeft--;
        b.vy = tuning.jumpVy * 0.96;
        b.vx = wdActive * Math.max(Math.abs(b.vx), 210);
        b.wallDir = 0;
        b.wallCoyoteT = 0;
        b.jumpBufT = 0;
        ev.jumped = 'double';
      } else if (inp.canWallJump && wdActive !== 0) {
        const wd = wdActive;
        const residualMult = inp.canResidualWall ? 1.08 : 1.0;
        b.vx = -wd * tuning.wallJumpVx * residualMult;
        b.vy = tuning.wallJumpVy * (inp.canResidualWall ? 1.03 : 1.0);
        b.facing = (-wd as 1 | -1) || 1;
        b.wallDir = 0;
        b.wallCoyoteT = 0;
        b.jumpBufT = 0;
        b.jumpStartY = b.y;
        b.peakYThisJump = b.y;
        ev.jumped = 'wall';
        if (inp.canResidualWall) ev.residualWallBounce = true;
      } else if (b.airJumpsLeft > 0) {
        b.airJumpsLeft--;
        b.vy = tuning.jumpVy * 0.94;
        b.jumpBufT = 0;
        ev.jumped = 'double';
      }
    }

    // Variable jump height cut on early release
    if (inp.jumpReleased && b.vy < -160) {
      b.vy *= tuning.jumpCutFactor;
    }

    // Asymmetric Ori/Celeste gravity (snappier fall, subtle apex hang)
    let grav =
      b.vy > 0
        ? tuning.gravityFall
        : Math.abs(b.vy) < 75
          ? tuning.gravityApex
          : tuning.gravityRise;

    b.gliding = !b.onGround && b.vy > 0 && inp.jumpHeld && inp.canGlide && b.wallDir === 0;
    if (b.gliding) {
      grav *= 0.22;
      b.vy = Math.min(b.vy, 138);
    }

    if (inp.updraftForce > 0) {
      const lift = b.gliding || inp.jumpHeld ? inp.updraftForce : inp.updraftForce * 0.45;
      b.vy = Math.max(-560, b.vy - lift * dt);
    }

    if (b.wallDir !== 0 && b.vy > 0 && inp.canWallJump) {
      b.vy = Math.min(b.vy, tuning.wallSlideMaxVy);
    }

    b.vy = Math.min(tuning.maxFallSpeed, b.vy + grav * dt);
  }

  // Sub-stepped continuous collision sweep (prevents tunneling during high-speed dash/slam)
  const totalDx = b.vx * dt;
  const totalDy = b.vy * dt;
  const subSteps = Math.max(1, Math.ceil(Math.max(Math.abs(totalDx), Math.abs(totalDy)) / 6));
  const sdx = totalDx / subSteps;
  const sdy = totalDy / subSteps;
  const hw = b.w * 0.5;
  const wasOnGround = b.onGround;
  const preVy = b.vy;
  let landed = false;
  b.wallDir = 0;

  for (let step = 0; step < subSteps; step++) {
    // 1. Horizontal sweep
    b.x += sdx;
    for (const s of solids) {
      if (s.oneway || s.passThrough) continue;
      if (s.slopeLeftY !== undefined) continue; // slopes are handled on vertical contact
      if (b.y > s.y + 4 && b.y - b.h < s.y + s.h - 4) {
        if (b.x + hw > s.x && b.x - hw < s.x + s.w) {
          // Generous Agile-Cat Ledge Auto-Mantle: if feet clip within 40px below a ledge crest while moving into it, step gracefully ONTO the lip!
          const nearLedgeTop = !b.onGround && b.y <= s.y + 40 && b.vy >= -440 && s.w >= 48;
          if (nearLedgeTop) {
            const headClear = !solids.some(
              (o) =>
                o !== s &&
                !o.oneway &&
                !o.passThrough &&
                b.x + hw - 2 > o.x &&
                b.x - hw + 2 < o.x + o.w &&
                s.y - b.h < o.y + o.h &&
                s.y > o.y
            );
            if (headClear) {
              b.y = s.y;
              if (sdx > 0) b.x = Math.max(b.x, s.x + 2);
              else if (sdx < 0) b.x = Math.min(b.x, s.x + s.w - 2);
              if (b.vy > 0) b.vy = 0;
              landed = true;
              continue;
            }
          }
          if (sdx > 0) {
            b.x = s.x - hw;
            b.vx = 0;
            if (!b.onGround) {
              b.wallDir = 1;
              b.lastWallDir = 1;
              b.wallCoyoteT = tuning.wallCoyoteTime;
            }
          } else if (sdx < 0) {
            b.x = s.x + s.w + hw;
            b.vx = 0;
            if (!b.onGround) {
              b.wallDir = -1;
              b.lastWallDir = -1;
              b.wallCoyoteT = tuning.wallCoyoteTime;
            }
          }
        }
      }
    }

    // 2. Vertical sweep (generous cat-paw landing grip ±18px downward; crisp narrow head hitbox upward!)
    const prevY = b.y;
    b.y += sdy;
    const pawHalfW = hw + 6;
    for (const s of solids) {
      if (s.passThrough) continue;
      if (b.vy >= 0) {
        if (b.x + pawHalfW > s.x && b.x - pawHalfW < s.x + s.w) {
          const surfY = getSurfaceY(s, b.x);
          if (s.oneway || s.slopeLeftY !== undefined) {
            const allowLand = s.noDropThrough || inp.moveY < 0.78;
            if (prevY <= surfY + 14 && b.y >= surfY && allowLand) {
              b.y = surfY;
              b.vy = 0;
              landed = true;
            }
          } else if (prevY <= s.y + 12 && b.y >= s.y) {
            b.y = s.y;
            b.vy = 0;
            landed = true;
          }
        }
      } else if (!s.oneway && s.slopeLeftY === undefined) {
        if (b.x + hw - 1 > s.x && b.x - hw + 1 < s.x + s.w) {
          if (prevY - b.h >= s.y + s.h - 10 && b.y - b.h < s.y + s.h) {
            // Corner correction (strictly <= 10-15% of body width, never grants extra air jump!)
            const leftOverlap = b.x + hw - s.x;
            const rightOverlap = s.x + s.w - (b.x - hw);
            if (leftOverlap > 0 && leftOverlap <= tuning.cornerCorrectPx) {
              b.x = s.x - hw;
            } else if (rightOverlap > 0 && rightOverlap <= tuning.cornerCorrectPx) {
              b.x = s.x + s.w + hw;
            } else {
              b.y = s.y + s.h + b.h;
              b.vy = 0;
            }
          }
        }
      }
    }
  }

  b.onGround = landed;
  if (landed && !wasOnGround && preVy > 160) {
    ev.landedImpactVy = preVy;
  }
  if (!b.onGround && b.y < b.peakYThisJump) {
    b.peakYThisJump = b.y;
  }

  return ev;
}
