import { simulationProbe } from './simulation-profiler';
import { ultimateFor, ULTIMATE_COOLDOWN, type UltimateId, type CinematicKind } from "./ultimates";
import type { GameEventFeelFields } from "./overhaul-contract";

export type CharacterId = "ember" | "nova" | "cloud" | "eclipse";
export interface Character {
  id: CharacterId;
  name: string;
  title: string;
  color: string;
  secondary: string;
  power: string;
  description: string;
  cooldown: number;
  duration: number;
  symbol: string;
}
export const CHARACTERS: Character[] = [
  {
    id: "ember",
    name: "Kitsu",
    title: "SPEED BOOST",
    color: "#ff9352",
    secondary: "#ffc75d",
    power: "Fox Rush",
    description: "Rush forward for 3 seconds without spending energy.",
    cooldown: 12,
    duration: 3,
    symbol: "火",
  },
  {
    id: "nova",
    name: "Kairo",
    title: "RANGED ATTACK",
    color: "#58caff",
    secondary: "#ffab55",
    power: "Ki Cannon",
    description: "Charge for 0.3 seconds, then fire a forward shot that pushes the first opponent it hits. The shot does not directly eliminate them.",
    cooldown: 10,
    duration: 0.3,
    symbol: "星",
  },
  {
    id: "cloud",
    name: "Pomu",
    title: "FAST TURNING",
    color: "#ff697f",
    secondary: "#ffe198",
    power: "Elastic Twist",
    description: "Double your turning speed for 3 seconds.",
    cooldown: 10,
    duration: 3,
    symbol: "風",
  },
  {
    id: "eclipse",
    name: "Shiro",
    title: "AREA SLOW",
    color: "#b698ff",
    secondary: "#dcf0ff",
    power: "Infinity Veil",
    description:
      "Slow nearby rivals by 40% for 3 seconds; collisions remain lethal.",
    cooldown: 12,
    duration: 3,
    symbol: "空",
  },
];
export const RADIUS = 115,
  HEAD_RADIUS = 1.05,
  BODY_RADIUS = 0.76,
  SPACING = 0.72,
  BASE_SPEED = 7.4,
  MIN_MASS = 18,
  STEP = 1 / 60;
export const RESPAWN_DELAY = 3;
// Additional room for the first movement tick and a rival moving toward a new coil.
const SPAWN_BUFFER = 3;
// Hair, hats and aura are decorative. Keep the lethal core inside the face,
// with a small inset on the low-poly body so near misses favor the player.
export const HEAD_HIT_RADIUS = 0.78;
export const VEIL_RADIUS = 12, VEIL_SPEED = 0.6;
export const KI_CHARGE = 0.3, KI_RANGE = 24, KI_SPEED = 40, KI_RADIUS = 0.65;
export const KI_IMPULSE = 20, KI_IMPULSE_DURATION = 0.4;
export const NUKE_COOLDOWN = ULTIMATE_COOLDOWN,
  NUKE_BLAST = 3.4,
  NUKE_DURATION = 5.6;
export const MAX_SIZE = 2.5;
// Score is mass * 10. Sublinear growth keeps a high-score snake maneuverable.
export const serpentScale = (mass: number) =>
  Math.min(MAX_SIZE, Math.pow(Math.max(MIN_MASS, mass) / MIN_MASS, 0.35));
export const hasVeil = (s: Serpent) =>
  s.id === 0 && s.alive && s.character === "eclipse" && s.active > 0;
export const bodyRadiusAt = (index: number, length: number, mass = MIN_MASS) =>
  BODY_RADIUS *
  serpentScale(mass) *
  (0.48 + 0.52 * Math.min(1, (length - index) / 7));
export const bodyHitRadiusAt = (
  index: number,
  length: number,
  mass = MIN_MASS,
) => bodyRadiusAt(index, length, mass) * 0.94;
export interface Point {
  x: number;
  z: number;
}
export interface Food extends Point {
  id: number;
  value: number;
  color: number;
  source: "natural" | "drop" | "boost" | "convergence";
}
export interface ConvergenceZone extends Point {
  index: number;
  radius: number;
  phase: "telegraph" | "active";
  remaining: number;
  duration: number;
}
export interface Serpent extends Point {
  id: number;
  name: string;
  character: CharacterId;
  angle: number;
  target: number;
  mass: number;
  peak: number;
  body: Point[];
  alive: boolean;
  cooldown: number;
  active: number;
  boosting: boolean;
  frozen: boolean;
  slowed: boolean;
  charge?: { remaining: number; direction: number };
  knockback?: { x: number; z: number; remaining: number };
  dropClock: number;
  botClock: number;
  kills: number;
  previous: Point;
  previousAngle: number;
  botStyle?: "forager" | "interceptor" | "evasive";
}
export interface KiProjectile extends Point {
  id: number;
  ownerId: number;
  direction: number;
  remaining: number;
  radius: number;
  previous: Point;
}
export interface Input {
  nuke?: boolean;
  angle: number;
  boost: boolean;
  ability: boolean;
}
export type MatchState = "playing" | "paused" | "over";
export type MatchMode = "endless" | "sprint" | "bounty" | "practice";
export type MatchEndReason = "death" | "time";
export const SPRINT_DURATION = 180;
export const BOUNTY_DURATION = 180;
export const BOUNTY_CHARGE_MAX = 100;
export interface BountyResult {
  points: number;
  bounties: number;
  directEliminations: number;
  ultimateEliminations: number;
  peakEnergy: number;
}
export const compareBountyResults = (a: BountyResult, b: BountyResult) =>
  a.points - b.points || a.bounties - b.bounties || a.directEliminations - b.directEliminations;
export interface SprintResult {
  score: number;
  kills: number;
  survival: number;
}
/** Positive means the first completed run ranks ahead of the second. */
export const compareSprintResults = (a: SprintResult, b: SprintResult) =>
  a.score - b.score || a.kills - b.kills || a.survival - b.survival;
export interface GameEvent extends GameEventFeelFields {
  character?: CharacterId;
  targetId?: number;
  direction?: number;
  type: "collect" | "ability" | "death" | "player-respawn" | "player-elimination" | "nuke" | "blast" | "ki-launch" | "ki-impact" | "graze" | "convergence-telegraph" | "convergence-burst";
  sequence?: number;
  ultimate?: UltimateId;
  reason?: string;
  killerId?: number;
  killerName?: string;
  source?: "natural" | "drop" | "boost" | "convergence" | "collision" | "ultimate";
  bounty?: boolean;
  id: number;
  x: number;
  z: number;
}
export const dist2 = (a: Point, b: Point) =>
  (a.x - b.x) ** 2 + (a.z - b.z) ** 2;
export const angleDelta = (a: number, b: number) =>
  Math.atan2(Math.sin(b - a), Math.cos(b - a));
export const packCell = (gx: number, gz: number) =>
  (((gx + 8192) & 0x3fff) << 14) | ((gz + 8192) & 0x3fff);
/** Integer-hashed, array-pooled spatial grid; eliminates string-key GC pressure in reindex(). */
export class SpatialGrid<T extends Point> {
  cells = new Map<number, T[]>();
  private pool: T[][] = [];
  constructor(public size = 6) {}
  clear() {
    for (const bucket of this.cells.values()) {
      bucket.length = 0;
      this.pool.push(bucket);
    }
    this.cells.clear();
  }
  add(p: T) {
    const key = packCell(Math.floor(p.x / this.size), Math.floor(p.z / this.size));
    const c = this.cells.get(key);
    if (c) c.push(p);
    else {
      const bucket = this.pool.pop() ?? [];
      bucket.push(p);
      this.cells.set(key, bucket);
    }
  }
  queryInto(p: Point, r: number, out: T[]): T[] {
    out.length = 0;
    const minX = Math.floor((p.x - r) / this.size);
    const maxX = Math.floor((p.x + r) / this.size);
    const minZ = Math.floor((p.z - r) / this.size);
    const maxZ = Math.floor((p.z + r) / this.size);
    for (let x = minX; x <= maxX; x++) {
      for (let z = minZ; z <= maxZ; z++) {
        const c = this.cells.get(packCell(x, z));
        if (c) {
          for (let i = 0; i < c.length; i++) out.push(c[i]);
        }
      }
    }
    return out;
  }
  query(p: Point, r: number): T[] {
    return this.queryInto(p, r, []);
  }
}
interface BodyPoint extends Point {
  owner: number;
  radius: number;
}
interface IndexSnapshot {
  food: Food[]; foodLength: number; revision: number; indexedRevision: number;
  points: BodyPoint[]; pointPool: BodyPoint[]; snakes: { snake: Serpent; mass: number; length: number }[];
  bodyCells: number; foodCells: number;
}
const indexSnapshots = new WeakMap<object, IndexSnapshot>();
function indexSnapshot(arena: Arena) {
  let snapshot = indexSnapshots.get(arena);
  if (!snapshot) { snapshot = {food: arena.food, foodLength: -1, revision: 0, indexedRevision: -1, points: [], pointPool: [], snakes: [], bodyCells: -1, foodCells: -1}; indexSnapshots.set(arena, snapshot); }
  return snapshot;
}
const NAMES = [
  "Kitsune",
  "Moonwake",
  "Ronin",
  "Mochi",
  "Akari",
  "Daybreak",
  "Yūrei",
  "Neon Lotus",
  "Kumo",
  "Stardust",
  "Tengu",
  "Sora",
  "Hikari",
  "Red Comet",
  "Koi",
  "Shinobi",
  "Yuzu",
  "Nightfall",
  "Raijin",
  "Zen",
];
export class Arena {
  snakes: Serpent[] = [];
  food: Food[] = [];
  events: GameEvent[] = [];
  private eliminationSequence = 0;
  projectiles: KiProjectile[] = [];
  private projectileId = 0;
  state: MatchState = "playing";
  elapsed = 0;
  endReason: MatchEndReason | undefined;
  nukeCooldown = 0;
  bountyPoints = 0;
  bountyCharge = 0;
  bountyTargetId: number | undefined;
  bountiesClaimed = 0;
  directEliminations = 0;
  ultimateEliminations = 0;
  grazes = 0;
  convergence: ConvergenceZone | undefined;
  private nextConvergenceAt = 14;
  private convergenceIndex = 0;
  private grazeCooldowns = new Map<number, number>();
  private foodQueryBuf: Food[] = [];
  private bodyQueryBuf: BodyPoint[] = [];
  cinematic: { kind: CinematicKind; impact: { x: number; z: number }; time: number; detonated: boolean } | undefined;
  deathReason = "";
  playerRespawnRemaining = 0;
  private pendingBotRespawns: Array<{ remaining: number; index: number }> = [];
  private spawnSearchCooldown = 0;
  foodGrid = new SpatialGrid<Food>(8);
  bodyGrid = new SpatialGrid<BodyPoint>(5);
  private foodId = 0;
  private nextId = 1;
  constructor(
    public selected: CharacterId = "ember",
    public random: () => number = Math.random,
    public botCount = 20,
    public foodTarget = 850,
    public readonly mode: MatchMode = "endless",
  ) {
    if (mode === "practice") this.botCount = 0;
    this.snakes.push(this.createSnake(0, "You", selected, { x: 0, z: 0 }, 0));
    for (let i = 0; i < this.botCount; i++)
      if (!this.spawnBot(i)) this.pendingBotRespawns.push({ remaining: 0, index: i });
    while (this.food.length < foodTarget) this.spawnFood();
    this.reindex(true);
    this.assignBounty();
  }
  get player() {
    return this.snakes[0];
  }
  get remaining() {
    return this.mode === "sprint" || this.mode === "bounty" ? Math.max(0, SPRINT_DURATION - this.elapsed) : undefined;
  }
  get bountyResult(): BountyResult {
    return { points: this.bountyPoints, bounties: this.bountiesClaimed,
      directEliminations: this.directEliminations, ultimateEliminations: this.ultimateEliminations,
      peakEnergy: Math.floor(this.player.peak * 10) };
  }
  get bountyTarget() { return this.snakes.find(s => s.id === this.bountyTargetId && s.alive); }
  private assignBounty() {
    if (this.mode !== "bounty" || this.state !== "playing" || this.cinematic || !this.player.alive || this.bountyTarget) return;
    const candidates = this.snakes.filter(s => s.id !== 0 && s.alive);
    candidates.sort((a, b) => dist2(a, this.player) - dist2(b, this.player) || a.id - b.id);
    this.bountyTargetId = candidates[0]?.id;
  }
  get sprintResult(): SprintResult {
    return {
      score: Math.floor(this.player.peak * 10),
      kills: this.player.kills,
      survival: Math.min(this.elapsed, SPRINT_DURATION),
    };
  }
  private finishSprint() {
    if ((this.mode !== "sprint" && this.mode !== "bounty") || this.state !== "playing") return;
    this.state = "over";
    this.endReason = "time";
    this.deathReason = "Time’s up!";
  }
  createSnake(
    id: number,
    name: string,
    character: CharacterId,
    p: Point,
    angle: number,
  ): Serpent {
    const body = Array.from({ length: MIN_MASS }, (_, i) => ({
      x: p.x - Math.cos(angle) * i * SPACING,
      z: p.z - Math.sin(angle) * i * SPACING,
    }));
    return {
      ...p,
      id,
      name,
      character,
      angle,
      target: angle,
      mass: MIN_MASS,
      peak: MIN_MASS,
      body,
      alive: true,
      cooldown: 0,
      active: 0,
      boosting: false,
      frozen: false,
      slowed: false,
      dropClock: 0,
      botClock: 0,
      kills: 0,
      previous: { ...p },
      previousAngle: angle,
    };
  }
  spawnBot(index: number) {
    index = Math.max(0, index);
    const extra = Math.floor(this.random() * 24);
    const spawn = this.findSpawnPoint(MIN_MASS + extra);
    if (!spawn) return false;
    const { point: p, angle } = spawn;
    const s = this.createSnake(
      this.nextId++,
      NAMES[index % NAMES.length],
      CHARACTERS[index % 4].id,
      p,
      angle,
    );
    s.mass += extra;
    s.peak = s.mass;
    for (let i = s.body.length; i < Math.floor(s.mass); i++)
      s.body.push({ ...s.body[s.body.length - 1] });
    this.snakes.push(s);
    if (this.mode === "bounty") s.botStyle = index < 8 ? "forager" : index < 14 ? "interceptor" : "evasive";
    return true;
  }
  private findSpawnPoint(mass = MIN_MASS) {
    const occupied = new SpatialGrid<BodyPoint>(6);
    for (const snake of this.snakes) if (snake.alive) {
      occupied.add({ x: snake.x, z: snake.z, owner: snake.id,
        radius: HEAD_HIT_RADIUS * serpentScale(snake.mass) });
      for (let j = 1; j < snake.body.length; j++) occupied.add({ ...snake.body[j],
        owner: snake.id, radius: bodyHitRadiusAt(j, snake.body.length, snake.mass) });
    }
    const spawnRadius = HEAD_HIT_RADIUS * serpentScale(mass);
    const searchRadius = spawnRadius + HEAD_HIT_RADIUS * MAX_SIZE + SPAWN_BUFFER;
    const inspect = (point: Point, angle: number) => {
      let clearance = Infinity;
      // Check the entire starting coil and a short forward escape corridor.
      for (let i = -5; i < MIN_MASS; i++) {
        const part = { x: point.x - Math.cos(angle) * i * SPACING,
          z: point.z - Math.sin(angle) * i * SPACING };
        clearance = Math.min(clearance, RADIUS - HEAD_RADIUS * serpentScale(mass) - SPAWN_BUFFER - Math.hypot(part.x, part.z));
        for (const body of occupied.query(part, searchRadius))
          clearance = Math.min(clearance, Math.hypot(part.x - body.x, part.z - body.z) -
            (spawnRadius + body.radius + SPAWN_BUFFER));
      }
      return clearance;
    };
    for (let tries = 0; tries < 80; tries++) {
      const a = this.random() * Math.PI * 2, r = 25 + this.random() * 70;
      const point = { x: Math.cos(a) * r, z: Math.sin(a) * r }, angle = a + Math.PI;
      if (inspect(point, angle) >= 0) return { point, angle };
    }
    for (let ring = 20; ring <= 95; ring += 15)
      for (let sector = 0; sector < 24; sector++) {
        const a = sector * Math.PI / 12 + ring * .001;
        const point = { x: Math.cos(a) * ring, z: Math.sin(a) * ring };
        const angle = a + Math.PI;
        if (inspect(point, angle) >= 0) return { point, angle };
      }
    // A crowded arena can have no valid start. Wait instead of spawning in contact.
    return undefined;
  }
  private respawnPlayer() {
    const fallen = this.player;
    const spawn = this.findSpawnPoint();
    if (!spawn) return false;
    const { point, angle } = spawn;
    const returned = this.createSnake(0, fallen.name, this.selected, point, angle);
    returned.peak = fallen.peak;
    returned.kills = fallen.kills;
    this.snakes[0] = returned;
    this.playerRespawnRemaining = 0;
    this.deathReason = "";
    this.reindex(true);
    this.events.push({ type: "player-respawn", id: 0, x: returned.x, z: returned.z });
    this.assignBounty();
    return true;
  }
  private updateRespawns(dt: number) {
    if (this.playerRespawnRemaining > 0)
      this.playerRespawnRemaining = Math.max(0, this.playerRespawnRemaining - dt);
    for (const pending of this.pendingBotRespawns)
      pending.remaining = Math.max(0, pending.remaining - dt);
    const canRespawn = !this.cinematic && this.state === "playing" &&
      ((this.mode !== "sprint" && this.mode !== "bounty") || this.elapsed < SPRINT_DURATION);
    if (!canRespawn) return;
    this.spawnSearchCooldown = Math.max(0, this.spawnSearchCooldown - dt);
    if (this.spawnSearchCooldown <= 0) {
      let crowded = false;
      if (!this.player.alive && this.playerRespawnRemaining <= 0)
        crowded = !this.respawnPlayer();
      this.pendingBotRespawns = this.pendingBotRespawns.filter(pending => {
        if (pending.remaining > 0) return true;
        if (this.spawnBot(pending.index)) return false;
        crowded = true;
        return true;
      });
      if (crowded) this.spawnSearchCooldown = .25;
    }
    this.assignBounty();
  }
  spawnFood(p?: Point, value = 1, color?: number, source: Food["source"] = p ? "drop" : "natural") {
    indexSnapshot(this).revision++;
    const a = this.random() * Math.PI * 2,
      r = Math.sqrt(this.random()) * (RADIUS - 4);
    this.food.push({
      id: this.foodId++,
      x: p?.x ?? Math.cos(a) * r,
      z: p?.z ?? Math.sin(a) * r,
      value,
      color: color ?? Math.floor(this.random() * 4),
      source,
    });
  }
  /** Explicit calls always refresh; internal calls may reuse proven identical snapshots. */
  reindex(reuse = false) {
    const cache = indexSnapshot(this);
    if (!reuse || cache.food !== this.food || cache.foodLength !== this.food.length ||
      cache.indexedRevision !== cache.revision || cache.foodCells !== this.foodGrid.cells.size) {
      this.foodGrid.clear();
      for (const f of this.food) this.foodGrid.add(f);
      cache.food = this.food; cache.foodLength = this.food.length;
      cache.indexedRevision = cache.revision; cache.foodCells = this.foodGrid.cells.size;
    }
    let unchanged = reuse && cache.bodyCells === this.bodyGrid.cells.size;
    let snakeIndex = 0, pointIndex = 0;
    if (unchanged) for (const s of this.snakes) if (s.alive) {
      const previous = cache.snakes[snakeIndex++];
      if (!previous || previous.snake !== s || previous.mass !== s.mass || previous.length !== s.body.length) { unchanged = false; break; }
      for (let i = 1; i < s.body.length; i++) {
        const point = cache.points[pointIndex++];
        if (!point || point.x !== s.body[i].x || point.z !== s.body[i].z) { unchanged = false; break; }
      }
      if (!unchanged) break;
    }
    unchanged &&= snakeIndex === cache.snakes.length && pointIndex === cache.points.length;
    if (unchanged) return;
    this.bodyGrid.clear(); cache.points.length = 0; cache.snakes.length = 0;
    let poolIdx = 0;
    for (const s of this.snakes) if (s.alive) {
      const len = s.body.length;
      const baseHitR = BODY_RADIUS * serpentScale(s.mass) * 0.94;
      cache.snakes.push({snake:s,mass:s.mass,length:len});
      for (let i = 1; i < len; i++) {
        const seg = s.body[i];
        const taper = len - i >= 7 ? 1 : 0.48 + 0.52 * ((len - i) / 7);
        const radius = baseHitR * taper;
        let point = cache.pointPool[poolIdx];
        if (!point) {
          point = { x: seg.x, z: seg.z, owner: s.id, radius };
          cache.pointPool.push(point);
        } else {
          point.x = seg.x;
          point.z = seg.z;
          point.owner = s.id;
          point.radius = radius;
        }
        poolIdx++;
        cache.points.push(point); this.bodyGrid.add(point);
      }
    }
    cache.bodyCells = this.bodyGrid.cells.size;
  }
  activate(s: Serpent) {
    if (this.cinematic || this.state !== "playing") return false;
    if (!s.alive || s.frozen || s.cooldown > 0) return false;
    if (s.character === "eclipse" && s.id !== 0) return false;
    const c = CHARACTERS.find((c) => c.id === s.character)!;
    s.cooldown = c.cooldown;
    s.active = c.duration;
    if (s.character === "nova") s.charge = { remaining: KI_CHARGE, direction: s.angle };
    this.events.push({ type: "ability", id: s.id, character: s.character, direction: s.angle, x: s.x, z: s.z });
    return true;
  }
  ai(s: Serpent, dt: number): Input {
    s.botClock -= dt;
    if (s.botClock <= 0) {
      s.botClock = 0.14 + this.random() * 0.13;
      const near = this.foodGrid.queryInto(s, 26, this.foodQueryBuf);
      let best: Food | undefined,
        score = Infinity;
      for (let i = 0; i < near.length; i++) {
        const f = near[i];
        // Prioritize high-value dropped & convergence orbs to spark dynamic skirmishes.
        const valueWeight = f.value >= 2 ? 0.36 : 1;
        const cost =
          dist2(s, f) *
          valueWeight *
          (1 + Math.abs(angleDelta(s.angle, Math.atan2(f.z - s.z, f.x - s.x))));
        if (cost < score) {
          score = cost;
          best = f;
        }
      }
      if (this.convergence && dist2(s, this.convergence) < 48 ** 2 && (!best || best.value < 2)) {
        s.target = Math.atan2(this.convergence.z - s.z, this.convergence.x - s.x);
      } else {
        s.target = best
          ? Math.atan2(best.z - s.z, best.x - s.x)
          : s.angle + (this.random() - 0.5) * 0.8;
      }
      // Occasionally aim across a rival's projected path, without sacrificing obstacle avoidance.
      const rival = this.snakes.find(
        (o) =>
          o.id !== s.id &&
          o.alive &&
          dist2(s, o) < 18 ** 2 &&
          dist2(s, o) > 10 ** 2,
      );
      const style = this.mode === "bounty" ? s.botStyle : undefined;
      if (rival && s.mass > 30 && (style === "interceptor" || (!style && this.random() < 0.15)))
        s.target = Math.atan2(
          rival.z + Math.sin(rival.angle) * 8 - s.z,
          rival.x + Math.cos(rival.angle) * 8 - s.x,
        );
      if (style === "evasive") {
        const threat = this.snakes.find(o => o.id !== s.id && o.alive && dist2(s, o) < 16 ** 2);
        if (threat) s.target = Math.atan2(s.z - threat.z, s.x - threat.x);
      }
      let vx = Math.cos(s.target),
        vz = Math.sin(s.target);
      const look = {
        x: s.x + Math.cos(s.angle) * 5,
        z: s.z + Math.sin(s.angle) * 5,
      };
      const nearbyBodies = this.bodyGrid.queryInto(look, 7, this.bodyQueryBuf);
      for (let i = 0; i < nearbyBodies.length; i++) {
        const b = nearbyBodies[i];
        if (b.owner !== s.id) {
          const d = dist2(look, b);
          if (d < 49) {
            const w = ((49 - d) / Math.max(d, 1)) * 0.22;
            vx += (look.x - b.x) * w;
            vz += (look.z - b.z) * w;
          }
        }
      }
      const r = Math.hypot(s.x, s.z);
      if (r > RADIUS - 20) {
        vx -= (s.x / r) * (r - (RADIUS - 20)) * 0.5;
        vz -= (s.z / r) * (r - (RADIUS - 20)) * 0.5;
      }
      s.target = Math.atan2(vz, vx);
    }
    const nearClear = this.bodyGrid.queryInto(s, 9, this.bodyQueryBuf);
    let clear = true;
    for (let i = 0; i < nearClear.length; i++) {
      const b = nearClear[i];
      if (b.owner !== s.id && dist2(b, s) <= 64) { clear = false; break; }
    }
    return {
      angle: s.target,
      boost:
        s.mass > 30 &&
        clear &&
        Math.abs(angleDelta(s.angle, s.target)) < 0.3 &&
        Math.sin(this.elapsed + s.id) > 0.82,
      ability:
        s.cooldown === 0 &&
        (s.character === "nova"
          ? this.snakes.some(o => o.id !== s.id && o.alive && o.body.some(p => {
              const dx = p.x - s.x, dz = p.z - s.z;
              const ahead = dx * Math.cos(s.angle) + dz * Math.sin(s.angle);
              const sideways = Math.abs(-dx * Math.sin(s.angle) + dz * Math.cos(s.angle));
              return ahead > 3 && ahead <= KI_RANGE && sideways < 1.2;
            }))
          : s.character === "eclipse"
            ? false
            : this.random() < dt * 0.12),
    };
  }
  step(dt: number, input: Input) {
    if (this.state !== "playing") return;
    const timed = this.mode === "sprint" || this.mode === "bounty";
    if (timed && this.elapsed >= SPRINT_DURATION && !this.cinematic) {
      this.events = [];
      this.finishSprint();
      return;
    }
    this.events = [];
    const playableDt = timed && !this.cinematic
      ? Math.min(dt, SPRINT_DURATION - this.elapsed)
      : dt;
    this.elapsed = timed
      ? Math.min(SPRINT_DURATION, this.elapsed + playableDt)
      : this.elapsed + dt;
    this.nukeCooldown = Math.max(0, this.nukeCooldown - playableDt);
    if (input.nuke && (!timed || this.elapsed < SPRINT_DURATION)) this.activateNuke(this.player);
    if (this.cinematic) {
      this.updateRespawns(playableDt);
      this.stepNuke(dt);
      if (!this.cinematic && this.elapsed >= SPRINT_DURATION) this.finishSprint();
      return;
    }
    this.updateRespawns(playableDt);
    dt = playableDt;
    for (const [ownerId, remaining] of this.grazeCooldowns) {
      const next = remaining - dt;
      if (next <= 0) this.grazeCooldowns.delete(ownerId);
      else this.grazeCooldowns.set(ownerId, next);
    }
    this.updateConvergence(dt);
    this.reindex(true);
    const controls = new Map<number, Input>();
    for (const s of this.snakes) {
      if (!s.alive) continue;
      s.previous = { x: s.x, z: s.z };
      s.previousAngle = s.angle;
      s.frozen = false;
      s.cooldown = Math.max(0, s.cooldown - dt);
      s.active = Math.max(0, s.active - dt);
      if (s.charge) {
        s.charge.remaining = Math.max(0, s.charge.remaining - dt);
        if (s.charge.remaining < 1e-8) {
          const direction = s.charge.direction;
          const offset = HEAD_HIT_RADIUS * serpentScale(s.mass) + KI_RADIUS + 0.1;
          const x = s.x + Math.cos(direction) * offset, z = s.z + Math.sin(direction) * offset;
          this.projectiles.push({ id: this.projectileId++, ownerId: s.id, x, z, previous: { x, z }, direction, remaining: KI_RANGE, radius: KI_RADIUS });
          this.events.push({ type: "ki-launch", id: s.id, character: s.character, x, z, direction });
          s.charge = undefined;
          s.active = 0;
        }
      }
      const c = s.id === 0 ? input : this.ai(s, dt);
      controls.set(s.id, c);
      if (c.ability) this.activate(s);
    }
    // All snakes move together in short steps while forced motion is possible.
    // Timers, AI and casts still run exactly once per fixed simulation tick.
    const forced = this.projectiles.length > 0 || this.snakes.some(s => s.knockback);
    const steps = forced ? Math.max(1, Math.ceil((BASE_SPEED * 1.7 + KI_IMPULSE) * dt / 0.2)) : 1;
    const h = dt / steps, consumed = new Set<number>();
    const profile = simulationProbe(this);
    if (profile) profile.substeps += steps;
    for (let tick = 0; tick < steps; tick++) {
      this.updateSlows();
      for (const s of this.snakes) {
        if (!s.alive) continue;
        const c = controls.get(s.id)!;
        const turn = 2.65 * (s.character === "cloud" && s.active > 0 ? 2 : 1) * h;
        s.angle += Math.max(-turn, Math.min(turn, angleDelta(s.angle, c.angle)));
        const free = (s.character === "ember" && s.active > 0);
        s.boosting = free || (c.boost && s.mass > MIN_MASS + 0.05);
        const speed = BASE_SPEED * (s.boosting ? 1.7 : 1) * (s.slowed ? VEIL_SPEED : 1);
        s.x += Math.cos(s.angle) * speed * h;
        s.z += Math.sin(s.angle) * speed * h;
        if (s.knockback) {
          const k = s.knockback, used = Math.min(h, k.remaining);
          const after = Math.max(0, k.remaining - used);
          const integral = used * (k.remaining + after) / (2 * KI_IMPULSE_DURATION);
          s.x += k.x * integral;
          s.z += k.z * integral;
          k.remaining = after;
          if (after < 1e-8) s.knockback = undefined;
        }
        if (s.boosting && !free) {
          const loss = Math.min(s.mass - MIN_MASS, 2.4 * h);
          s.mass -= loss;
          s.dropClock += loss;
          if (s.dropClock >= 1) {
            s.dropClock -= 1;
            this.spawnFood(s.body[s.body.length - 1], 1, CHARACTERS.findIndex(c => c.id === s.character), "boost");
          }
        }
        profile?.enter("food");
        const synergyPickup =
          s.character === "ember" && s.active > 0
            ? 1.55
            : s.character === "cloud" && s.active > 0
              ? 1.38
              : 1;
        const pickup = 1.55 * serpentScale(s.mass) * synergyPickup;
        if (s.character === "eclipse" && s.active > 0 && s.id === 0) {
          const pullRange = VEIL_RADIUS * 0.85;
          const pullRange2 = pullRange * pullRange;
          const pulled = this.foodGrid.queryInto(s, pullRange, this.foodQueryBuf);
          let movedFood = false;
          for (let fi = 0; fi < pulled.length; fi++) {
            const f = pulled[fi];
            if (consumed.has(f.id)) continue;
            const dx = s.x - f.x, dz = s.z - f.z;
            const d2 = dx * dx + dz * dz;
            if (d2 > 0.25 && d2 < pullRange2) {
              const d = Math.sqrt(d2);
              const stepPull = Math.min(d, 6.5 * h);
              f.x += (dx / d) * stepPull;
              f.z += (dz / d) * stepPull;
              movedFood = true;
            }
          }
          if (movedFood) indexSnapshot(this).revision++;
        }
        const nearFood = this.foodGrid.queryInto(s, pickup, this.foodQueryBuf);
        const pickup2 = pickup * pickup;
        for (let fi = 0; fi < nearFood.length; fi++) {
          const f = nearFood[fi];
          if (!consumed.has(f.id) && dist2(s, f) < pickup2) {
            consumed.add(f.id);
            s.mass += f.value * 0.6;
            s.peak = Math.max(s.peak, s.mass);
            if (s.id === 0) {
              this.events.push({ type: "collect", id: s.id, x: f.x, z: f.z, source: f.source });
              if (this.mode === "bounty" && (f.source === "natural" || f.source === "convergence")) {
                const pts = f.source === "convergence" ? 3 : 1;
                this.bountyPoints += pts;
                this.bountyCharge = Math.min(BOUNTY_CHARGE_MAX, this.bountyCharge + pts);
              }
            }
          }
        }
        profile?.leave();
        this.followBody(s);
      }
      this.reindex(true);
      this.resolveCollisions();
      if (this.state !== "playing") break;
      this.stepProjectiles(h);
    }
    this.updateSlows();
    if (consumed.size) this.food = this.food.filter(f => !consumed.has(f.id));
    const removed = this.snakes.filter(s => s.id !== 0 && !s.alive);
    this.snakes = this.snakes.filter(s => s.id === 0 || s.alive);
    if (this.mode !== "practice") for (const s of removed)
      this.pendingBotRespawns.push({ remaining: RESPAWN_DELAY, index: Math.max(0, NAMES.indexOf(s.name)) });
    while (this.food.length < this.foodTarget) this.spawnFood();
    if (this.food.length > 1600) this.food.splice(0, this.food.length - 1600);
    if (this.elapsed >= SPRINT_DURATION) this.finishSprint();
    this.assignBounty();
  }
  private updateConvergence(dt: number) {
    if (this.mode === "practice" || this.botCount < 4 || this.foodTarget <= 0) return;
    if (!this.convergence) {
      if (this.elapsed < this.nextConvergenceAt) return;
      const idx = ++this.convergenceIndex;
      const angle = idx * 2.399963229728653 + 0.7;
      const dist = 28 + ((idx * 19) % 44);
      const x = Math.cos(angle) * dist;
      const z = Math.sin(angle) * dist;
      this.convergence = {
        index: idx,
        x,
        z,
        radius: 13.5,
        phase: "telegraph",
        remaining: 3.0,
        duration: 3.0,
      };
      this.events.push({ type: "convergence-telegraph", id: idx, x, z });
      return;
    }
    this.convergence.remaining = Math.max(0, this.convergence.remaining - dt);
    if (this.convergence.phase === "telegraph" && this.convergence.remaining <= 1e-6) {
      this.convergence.phase = "active";
      this.convergence.duration = 6.5;
      this.convergence.remaining = 6.5;
      const cx = this.convergence.x, cz = this.convergence.z;
      for (let i = 0; i < 12; i++) {
        const ring = i < 4 ? 2.4 : 6.6;
        const a = (i < 4 ? i * (Math.PI / 2) : (i - 4) * (Math.PI / 4)) + this.convergence.index * 0.35;
        this.spawnFood(
          { x: cx + Math.cos(a) * ring, z: cz + Math.sin(a) * ring },
          3,
          i % CHARACTERS.length,
          "convergence",
        );
      }
      this.events.push({ type: "convergence-burst", id: this.convergence.index, x: cx, z: cz });
    } else if (this.convergence.phase === "active" && this.convergence.remaining <= 1e-6) {
      this.convergence = undefined;
      this.nextConvergenceAt = this.elapsed + 24;
    }
  }
  private updateSlows() {
    const field = hasVeil(this.player);
    for (const s of this.snakes) s.slowed = field && s.alive && s.id !== 0 && dist2(s, this.player) <= VEIL_RADIUS ** 2;
  }
  private followBody(s: Serpent) {
    s.body[0] = { x: s.x, z: s.z };
    const spacing = SPACING * serpentScale(s.mass);
    for (let i = 1; i < s.body.length; i++) {
      const prev = s.body[i - 1], p = s.body[i];
      const dx = p.x - prev.x, dz = p.z - prev.z, d = Math.hypot(dx, dz);
      if (d > spacing) {
        p.x = prev.x + dx / d * spacing;
        p.z = prev.z + dz / d * spacing;
      }
    }
    const length = Math.min(360, Math.floor(s.mass));
    while (s.body.length < length) s.body.push({ ...s.body[s.body.length - 1] });
    s.body.length = length;
  }
  private stepProjectiles(dt: number) {
    // No targets or contacts can be processed without a live projectile.
    if (!this.projectiles.length) return;
    // The collision index already contains the exact post-movement body positions.
    // Merge heads in the original per-cell/per-snake insertion order, excluding deaths.
    const heads = this.snakes.map(s => s.alive ? {x:s.x,z:s.z,owner:s.id,
      radius:HEAD_HIT_RADIUS * serpentScale(s.mass),cellX:Math.floor(s.x / 5),cellZ:Math.floor(s.z / 5)} : undefined);
    const candidates: BodyPoint[] = [];
    let fallback: SpatialGrid<BodyPoint> | undefined;
    if (this.bodyGrid.size !== 5) {
      fallback = new SpatialGrid<BodyPoint>(5);
      for (let i = 0; i < this.snakes.length; i++) {
        const s = this.snakes[i]; if (!s.alive) continue;
        fallback.add(heads[i]!);
        for (let j = 1; j < s.body.length; j++) fallback.add({...s.body[j],owner:s.id,radius:bodyHitRadiusAt(j,s.body.length,s.mass)});
      }
    }
    const query = (point: Point, radius: number) => {
      if (fallback) return fallback.query(point, radius);
      candidates.length = 0;
      for (let x = Math.floor((point.x - radius) / 5); x <= Math.floor((point.x + radius) / 5); x++)
        for (let z = Math.floor((point.z - radius) / 5); z <= Math.floor((point.z + radius) / 5); z++) {
          const cell = this.bodyGrid.cells.get(packCell(x, z));
          let cursor = 0;
          for (let i = 0; i < this.snakes.length; i++) {
            const s = this.snakes[i], head = heads[i];
            if (head && head.cellX === x && head.cellZ === z) candidates.push(head);
            while (cell && cursor < cell.length && cell[cursor].owner === s.id) {
              const body = cell[cursor++]; if (s.alive) candidates.push(body);
            }
          }
        }
      return candidates;
    };
    const retained: KiProjectile[] = [];
    for (const p of this.projectiles) {
      const vx = Math.cos(p.direction), vz = Math.sin(p.direction);
      const limit = RADIUS - p.radius;
      if (Math.hypot(p.x, p.z) >= limit) continue;
      const dot = p.x * vx + p.z * vz;
      const boundary = -dot + Math.sqrt(dot * dot + limit * limit - p.x * p.x - p.z * p.z);
      const travel = Math.min(KI_SPEED * dt, p.remaining, boundary);
      const midpoint = { x: p.x + vx * travel / 2, z: p.z + vz * travel / 2 };
      let hit: BodyPoint | undefined, distance = Infinity;
      for (const target of query(midpoint, travel / 2 + HEAD_HIT_RADIUS * MAX_SIZE + p.radius)) {
        if (target.owner === p.ownerId) continue;
        const dx = target.x - p.x, dz = target.z - p.z;
        const along = dx * vx + dz * vz, radius = target.radius + p.radius;
        const perpendicular2 = Math.max(0, dx * dx + dz * dz - along * along);
        if (perpendicular2 > radius * radius) continue;
        const reach = Math.sqrt(radius * radius - perpendicular2);
        if (along + reach < 0) continue;
        const contact = Math.max(0, along - reach);
        if (contact > travel) continue;
        if (contact < distance - 1e-9 || (Math.abs(contact - distance) <= 1e-9 && target.owner < (hit?.owner ?? Infinity))) {
          hit = target; distance = contact;
        }
      }
      p.previous = { x: p.x, z: p.z };
      p.x += vx * (hit ? distance : travel);
      p.z += vz * (hit ? distance : travel);
      p.remaining -= travel;
      if (hit) {
        const target = this.snakes.find(s => s.id === hit!.owner)!;
        target.knockback = { x: vx * KI_IMPULSE, z: vz * KI_IMPULSE, remaining: KI_IMPULSE_DURATION };
        this.events.push({ type: "ki-impact", id: p.ownerId, targetId: target.id, character: "nova", x: p.x, z: p.z, direction: p.direction });
        if (this.foodTarget > 0) {
          for (let k = 0; k < 3; k++) {
            const a = p.direction + (k - 1) * 0.95;
            this.spawnFood({ x: p.x + Math.cos(a) * 1.9, z: p.z + Math.sin(a) * 1.9 }, 1.5, 1, "drop");
          }
        }
      } else if (p.remaining > 1e-8 && travel < boundary - 1e-8) retained.push(p);
    }
    this.projectiles = retained;
  }
  private resolveCollisions() {
    const living = this.snakes.filter(s => s.alive);
    const dead = new Map<number, string>(), hitOwners = new Map<number, number>();
    let playerGraze: { owner: number; x: number; z: number } | undefined;
    for (let i = 0; i < living.length; i++) {
      const s = living[i], headRadius = HEAD_HIT_RADIUS * serpentScale(s.mass);
      if (Math.hypot(s.x, s.z) > RADIUS - HEAD_RADIUS * serpentScale(s.mass)) dead.set(s.id, "You crossed the spirit barrier.");
      for (let j = i + 1; j < living.length; j++) {
        const o = living[j];
        if (dist2(s, o) < (headRadius + HEAD_HIT_RADIUS * serpentScale(o.mass)) ** 2) {
          dead.set(s.id, "Head-on clash. Both spirits fell.");
          dead.set(o.id, "Head-on clash. Both spirits fell.");
          if (!hitOwners.has(s.id)) hitOwners.set(s.id, o.id);
          if (!hitOwners.has(o.id)) hitOwners.set(o.id, s.id);
        }
      }
      const queryMargin = s.id === 0 ? 1.65 : 0;
      const near = this.bodyGrid.queryInto(s, headRadius + BODY_RADIUS * MAX_SIZE + queryMargin, this.bodyQueryBuf);
      for (let bi = 0; bi < near.length; bi++) {
        const b = near[bi];
        if (b.owner === s.id) continue;
        const d2 = dist2(s, b);
        const lethal = headRadius + b.radius;
        if (d2 < lethal * lethal) {
          if (!dead.has(s.id)) { dead.set(s.id, "Your head touched a rival’s coil."); hitOwners.set(s.id, b.owner); }
          break;
        }
        if (
          s.id === 0 &&
          !playerGraze &&
          this.elapsed > 0.15 &&
          !this.grazeCooldowns.has(b.owner)
        ) {
          const grazeR = lethal + 1.55;
          if (d2 < grazeR * grazeR) {
            playerGraze = { owner: b.owner, x: (s.x + b.x) * 0.5, z: (s.z + b.z) * 0.5 };
          }
        }
      }
    }
    if (playerGraze && !dead.has(0) && this.player.alive) {
      this.grazeCooldowns.set(playerGraze.owner, 0.65);
      this.grazes++;
      this.player.mass += 1.2;
      this.player.peak = Math.max(this.player.peak, this.player.mass);
      this.player.cooldown = Math.max(0, this.player.cooldown - 0.65);
      this.nukeCooldown = Math.max(0, this.nukeCooldown - 1.5);
      if (this.mode === "bounty") {
        this.bountyPoints += 25;
        this.bountyCharge = Math.min(BOUNTY_CHARGE_MAX, this.bountyCharge + 8);
      }
      this.events.push({
        type: "graze",
        id: 0,
        targetId: playerGraze.owner,
        x: playerGraze.x,
        z: playerGraze.z,
      });
    }
    for (const [id, reason] of dead) {
      const s = living.find(s => s.id === id)!;
      this.eliminate(s, id !== 0 && !dead.has(0) && hitOwners.get(id) === 0, reason, hitOwners.get(id));
    }
  }
  private eliminate(s: Serpent, credited: boolean, reason: string, killerId?: number) {
    if (!s.alive) return false;
    s.alive = false;
    s.charge = undefined;
    s.knockback = undefined;
    s.active = 0;
    for (let i = 0; i < s.body.length; i += 2) this.spawnFood(s.body[i], 2, CHARACTERS.findIndex(c => c.id === s.character));
    this.events.push({ type: "death", id: s.id, x: s.x, z: s.z, reason, killerId,
      killerName: this.snakes.find(other => other.id === killerId)?.name });
    if (s.id === 0) {
      this.playerRespawnRemaining = RESPAWN_DELAY; this.deathReason = reason;
      if (this.mode === "bounty") this.bountyCharge = Math.floor(this.bountyCharge / 2);
    }
    else if (credited) {
      this.player.kills++;
      const bounty = this.mode === "bounty" && s.id === this.bountyTargetId;
      if (this.mode === "bounty") {
        this.directEliminations++;
        this.bountyPoints += 100 + (bounty ? 200 : 0);
        this.bountyCharge = Math.min(BOUNTY_CHARGE_MAX, this.bountyCharge + 20 + (bounty ? 15 : 0));
        if (bounty) this.bountiesClaimed++;
      }
      this.events.push({ type: "player-elimination", id: s.id, x: s.x, z: s.z,
        sequence: ++this.eliminationSequence, source: "collision", bounty });
    }
    if (s.id === this.bountyTargetId) this.bountyTargetId = undefined;
    return true;
  }
  activateNuke(s: Serpent) {
    const definition = ultimateFor(s.character);
    if (
      s !== this.player ||
      !s.alive ||
      this.mode === "practice" ||
      this.state !== "playing" ||
      this.cinematic ||
      this.nukeCooldown > 0
      || (this.mode === "bounty" && this.bountyCharge < BOUNTY_CHARGE_MAX)
    )
      return false;
    this.projectiles = [];
    for (const snake of this.snakes) { snake.charge = undefined; snake.knockback = undefined; snake.slowed = false; }
    this.nukeCooldown = definition.cooldown;
    if (this.mode === "bounty") this.bountyCharge = 0;
    const impact = { x: s.x + Math.cos(s.angle) * 22, z: s.z + Math.sin(s.angle) * 22 };
    const reach = Math.hypot(impact.x, impact.z);
    if (reach > RADIUS - 18) { impact.x *= (RADIUS - 18) / reach; impact.z *= (RADIUS - 18) / reach; }
    this.cinematic = { impact, kind: definition.id, time: 0, detonated: false };
    this.events.push({ type: "nuke", id: 0, ultimate: definition.id, x: s.x, z: s.z });
    return true;
  }
  private stepNuke(dt: number) {
    const shot = this.cinematic!,
      p = this.player;
    shot.time += dt;
    // Cinematic owns movement and collision resolution until recovery ends.
    for (const s of this.snakes) {
      s.previous = { x: s.x, z: s.z };
      s.boosting = false;
      s.frozen = s.id !== 0;
      if (s.id === 0 || !s.alive || shot.time < 1 || shot.kind !== "purple") continue;
      const pull = 1 - Math.exp(-dt * (1.1 + shot.time * 0.65));
      const dx = (p.x - s.x) * pull,
        dz = (p.z - s.z) * pull;
      s.x += dx;
      s.z += dz;
      for (const b of s.body) {
        b.x += dx;
        b.z += dz;
      }
    }
    if (!shot.detonated && shot.time >= NUKE_BLAST) {
      shot.detonated = true;
      for (const s of this.snakes) {
        if (s.id === 0 || !s.alive) continue;
        s.alive = false;
        if (this.mode !== "practice")
          this.pendingBotRespawns.push({ remaining: RESPAWN_DELAY, index: Math.max(0, NAMES.indexOf(s.name)) });
        p.kills++;
        if (this.mode === "bounty") this.ultimateEliminations++;
        this.events.push({ type: "player-elimination", id: s.id, x: s.x, z: s.z,
          sequence: ++this.eliminationSequence, source: "ultimate" });
        if (s.id === this.bountyTargetId) this.bountyTargetId = undefined;
        for (let i = 0; i < s.body.length; i += 2)
          this.spawnFood(
            s.body[i],
            2,
            CHARACTERS.findIndex((c) => c.id === s.character),
          );
        this.events.push({ type: "death", id: s.id, x: s.x, z: s.z });
      }
      this.events.push({ type: "blast", id: 0, x: p.x, z: p.z });
      if (this.food.length > 1600) this.food.splice(0, this.food.length - 1600);
    }
    if (shot.time >= NUKE_DURATION) {
      this.snakes = this.snakes.filter((s) => s.alive);
      this.cinematic = undefined;
      if ((this.mode !== "sprint" && this.mode !== "bounty") || this.elapsed < SPRINT_DURATION)
        while (this.food.length < this.foodTarget) this.spawnFood();
      this.reindex(true);
      this.assignBounty();
    }
  }
}
