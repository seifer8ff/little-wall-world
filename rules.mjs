// src/city/rng.ts
function hash(...parts) {
	let h = 0x811c9dc5;
	for (const p of parts) {
		if (typeof p === "number" && p >= 0 && p < 1e9 && Math.floor(p) === p) {
			let unit = 1;
			while (p >= unit * 10) unit *= 10;
			for (let rest = p; unit >= 1; unit /= 10) {
				const digit = Math.floor(rest / unit);
				rest -= digit * unit;
				h = Math.imul(h ^ 48 + digit, 16777619);
			}
		} else {
			const s = String(p);
			for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
		}
		h = Math.imul(h ^ 47, 16777619);
	}
	h = Math.imul(h ^ h >>> 16, 73244475);
	h = Math.imul(h ^ h >>> 16, 73244475);
	return (h ^ h >>> 16) >>> 0;
}
/** A fixed value from 0 to 1 for the given parts. */
var noise = (...parts) => hash(...parts) / 4294967296;
/**
* How far apart, given the differences. Math.hypot may differ in its last digit
* from one browser to another, and square roots never do.
*/
var span = (x, y) => Math.sqrt(x * x + y * y);
/** Size on the map, in tiles. */
var SIZE = {
	pyramid: [8, 8],
	ring: [9, 6],
	spires: [9, 6],
	furnace: [9, 6],
	angel: [6, 6],
	tree: [9, 6],
	bubble: [8, 8]
};
var at = (x, y) => y * 35 + x;
var lake = (x, y) => (x - 3) * (x - 3) / 9 + (y - 12) * (y - 12) / 3 < 1.1;
var LAKE = Uint8Array.from({ length: 770 }, (_, i) => lake(i % 35, Math.floor(i / 35)) ? 1 : 0);
var inLake = (x, y) => x >= 0 && y >= 0 && x < 35 && y < 22 && Number.isInteger(x) && Number.isInteger(y) ? LAKE[y * 35 + x] === 1 : lake(x, y);
var cellOf = (i) => [i % 35, Math.floor(i / 35)];
/** The tiles beside a tile. */
var SIDES = [
	[1, 0],
	[-1, 0],
	[0, 1],
	[0, -1]
];
/** The tiles a house stands on, from its corner. */
var HOUSE$1 = [
	[0, 0],
	[1, 0],
	[0, 1],
	[1, 1]
];
/** Is this a tile of the map, below the sky? */
var inside = (x, y) => x >= 0 && y >= 4 && x < 35 && y < 22;
var covers = (w, x, y, edge = 0) => {
	const [a, b] = SIZE[w.kind];
	return x >= w.x - edge && x < w.x + a + edge && y >= w.y - edge && y < w.y + b + edge;
};
var middle = (w) => [w.x + SIZE[w.kind][0] / 2 - .5, w.y + SIZE[w.kind][1] / 2 - .5];
/** Tiles from a wonder's walls: 1 is the yard right beside it. */
function ring(o, x, y) {
	const [w, h] = SIZE[o.kind];
	return Math.max(o.x - x, x - (o.x + w - 1), o.y - y, y - (o.y + h - 1), 0);
}
var between$1 = (a, b) => span(a[0] - b[0], a[1] - b[1]);
var clearFor = (x, y, w, h, standing) => {
	if (x < 1 || y < 4 || x + w > 34 || y + h > 21) return false;
	for (let b = y; b <= y + h; b++) for (let a = x; a < x + w; a++) if (inLake(a, b) || standing.some((o) => covers(o, a, b, 1))) return false;
	return true;
};
/** Is there still a gap big enough for the biggest wonder? */
function roomLeft(standing) {
	for (let y = 4; y < 14; y++) for (let x = 1; x < 26; x++) if (clearFor(x, y, 9, 8, standing)) return true;
	return false;
}
/** How much of the land around a site is open. The same however the dice fall, so it's kept from one try to the next. */
function roomAround(x, y, w, h, standing) {
	let room = 0;
	let near = 0;
	for (let b = y - 5; b < y + h + 5; b++) for (let a = x - 5; a < x + w + 5; a++) {
		near++;
		if (inside(a, b) && !inLake(a, b) && !standing.some((o) => covers(o, a, b))) room++;
	}
	return room / near;
}
var roomFor = "";
var rooms = /* @__PURE__ */ new Map();
/**
* Finds ground for a wonder: anywhere free, but it likes room for a city
* around it. `staying` are those that will still stand in the next age, which
* must find a gap of its own.
*/
function findSite(seed, kind, standing, staying) {
	const [w, h] = SIZE[kind];
	const taken = standing.map((o) => `${o.kind}${o.x},${o.y}`).join() + kind;
	if (taken !== roomFor) {
		roomFor = taken;
		rooms.clear();
	}
	const sites = [];
	for (let y = 4; y < 22 - h; y++) for (let x = 1; x < 35 - w; x++) {
		let share = rooms.get(at(x, y));
		if (share === void 0) {
			share = clearFor(x, y, w, h, standing) ? roomAround(x, y, w, h, standing) : -1;
			rooms.set(at(x, y), share);
		}
		if (share < 0) continue;
		const site = {
			kind,
			x,
			y
		};
		sites.push({
			site,
			score: noise(seed, "site", kind, x, y) + share * 5
		});
	}
	sites.sort((a, b) => b.score - a.score);
	const best = sites.find((s) => roomLeft([...staying, s.site])) ?? sites[0];
	if (!best) throw new Error(`No room for the ${kind}`);
	return best.site;
}
/** Rough ground is the same for a whole valley, so it's only worked out once. */
var roughSeed = NaN;
var rough$2 = /* @__PURE__ */ new Float64Array(0);
function roughness(seed) {
	if (seed === roughSeed) return rough$2;
	roughSeed = seed;
	rough$2 = /* @__PURE__ */ new Float64Array(770);
	for (let y = 0; y < 22; y++) for (let x = 0; x < 35; x++) rough$2[at(x, y)] = x & 1 || y & 1 ? rough$2[at(x & -2, y & -2)] : .5 + noise(seed, "rough", x >> 1, y >> 1) * 2.4;
	return rough$2;
}
var COST = /* @__PURE__ */ new Float64Array(770);
var BACK = /* @__PURE__ */ new Int32Array(770);
/** An easy way between two tiles: around rough ground, so it winds, and along roads where it can. */
function route(seed, from, to, blocked, roads, avoid) {
	const land = roughness(seed);
	COST.fill(1e400);
	BACK.fill(-1);
	const goal = at(...to);
	const heap = [];
	const before = (a, b) => a.cost < b.cost || a.cost === b.cost && a.n > b.n;
	let found = 0;
	const push = (i, cost) => {
		COST[i] = cost;
		const e = {
			i,
			cost,
			n: found++
		};
		let k = heap.length;
		heap.push(e);
		while (k) {
			const up = k - 1 >> 1;
			if (!before(e, heap[up])) break;
			heap[k] = heap[up];
			k = up;
		}
		heap[k] = e;
	};
	const pop = () => {
		const top = heap[0];
		const e = heap.pop();
		if (heap.length) {
			let k = 0;
			for (;;) {
				let c = k * 2 + 1;
				if (c >= heap.length) break;
				if (c + 1 < heap.length && before(heap[c + 1], heap[c])) c++;
				if (!before(heap[c], e)) break;
				heap[k] = heap[c];
				k = c;
			}
			heap[k] = e;
		}
		return top;
	};
	push(at(...from), 0);
	while (heap.length) {
		const { i, cost } = pop();
		if (cost > COST[i]) continue;
		if (i === goal) {
			const out = [];
			for (let k = i; k >= 0; k = BACK[k]) out.push([k % 35, Math.floor(k / 35)]);
			return out.reverse();
		}
		const last = BACK[i];
		const x = i % 35;
		const y = Math.floor(i / 35);
		for (const [dx, dy] of SIDES) {
			const a = x + dx;
			const b = y + dy;
			if (!inside(a, b)) continue;
			const j = at(a, b);
			if (cost + .35 >= COST[j] || blocked(a, b)) continue;
			const c = cost + (roads.has(j) ? .35 : land[j]) + (last >= 0 && i - last !== j - i ? .25 : 0) + (avoid?.has(j) ? 5 : 0);
			if (c < COST[j]) {
				push(j, c);
				BACK[j] = i;
			}
		}
	}
	return null;
}
/** The item that scores highest, or the first of them. Each is scored once. */
function most(list, score) {
	let best = list[0];
	let top = -1e400;
	for (const t of list) {
		const s = score(t);
		if (s > top) {
			top = s;
			best = t;
		}
	}
	return best;
}
var YARD = 1;
/** How far out houses go. */
var EDGE$1 = 9;
/** Fences, sheds, vegetables, trees, wood and jars. */
var GARDEN = [
	"T2,2",
	"T1,2",
	"A0,1",
	"=seedling",
	"=seedling",
	"T4,21",
	"T1,18",
	"T8,28",
	"T4,28",
	"A0,2@OY",
	"T4,20",
	"A0,1"
];
function settle$2(seed, standing, site, count) {
	const open = Uint8Array.from({ length: 770 }, (_, i) => {
		const [x, y] = [i % 35, Math.floor(i / 35)];
		return inside(x, y) && !inLake(x, y) && ![...standing, site].some((o) => covers(o, x, y)) ? 1 : 0;
	});
	const free = (x, y) => inside(x, y) && open[at(x, y)] === 1;
	const wall = (x, y) => !free(x, y);
	const tiles = Array.from({ length: 630 }, (_, i) => [i % 35, 4 + Math.floor(i / 35)]).filter(([x, y]) => free(x, y));
	const yard = tiles.filter(([x, y]) => ring(site, x, y) === YARD);
	const reach = new Set(yard.map((c) => at(...c)));
	for (const open = [...yard]; open.length;) {
		const [x, y] = open.pop();
		for (const [a, b] of [
			[x + 1, y],
			[x - 1, y],
			[x, y + 1],
			[x, y - 1]
		]) if (free(a, b) && !reach.has(at(a, b))) {
			reach.add(at(a, b));
			open.push([a, b]);
		}
	}
	const quarries = [];
	while (quarries.length < count) {
		let best = null;
		let top = -1e400;
		for (const [x, y] of tiles) {
			if (!reach.has(at(x, y)) || y !== 4 && y !== 21 && x !== 0 && x !== 34) continue;
			const score = Math.min(...quarries.map((c) => between$1(c, [x, y])), 22) * .12 + Math.min(ring(site, x, y), 9) * .1 + (y === 4 ? .5 : 0) + noise(seed, "quarry", quarries.length, x, y) * .9;
			if (score > top) {
				top = score;
				best = [x, y];
			}
		}
		quarries.push(best);
	}
	const roads = /* @__PURE__ */ new Set();
	const paths = quarries.map((from) => {
		const r = route(seed, from, yard.filter((c) => reach.has(at(...c))).reduce((a, b) => between$1(b, from) < between$1(a, from) ? b : a), wall, roads) ?? [from];
		for (const t of r) roads.add(at(...t));
		return r;
	});
	const owner = (x, y) => {
		let best = 0;
		let near = 1e400;
		paths.forEach((r, n) => r.forEach((t) => {
			const d = between$1(t, [x, y]);
			if (d < near) {
				near = d;
				best = n;
			}
		}));
		return best;
	};
	const lanes = [];
	const ends = tiles.filter(([x, y]) => ring(site, x, y) === 7 && reach.has(at(x, y)));
	for (let n = 0; n < 4 && ends.length; n++) {
		const trodden = [...roads].map((i) => [i % 35, Math.floor(i / 35)]);
		const from = most(ends, (c) => trodden.reduce((m, o) => Math.min(m, between$1(c, o)), 6) + noise(seed, "lane", n, ...c) * 2);
		const gate = yard.reduce((a, b) => between$1(b, from) < between$1(a, from) ? b : a);
		for (const c of route(seed, from, gate, wall, roads) ?? []) if (!roads.has(at(...c))) {
			lanes.push(c);
			roads.add(at(...c));
		}
	}
	const canals = [];
	const wet = /* @__PURE__ */ new Map();
	const besideLake = (x, y) => inLake(x + 1, y) || inLake(x - 1, y) || inLake(x, y + 1) || inLake(x, y - 1);
	const mouths = tiles.filter(([x, y]) => besideLake(x, y));
	const dry = (x, y) => wall(x, y) || ring(site, x, y) < 2;
	for (let n = 0; n < 3 && mouths.length; n++) {
		let best = null;
		let top = -1e400;
		for (const [x, y] of tiles) {
			const long = span(3 - x, 12 - y);
			if (dry(x, y) || roads.has(at(x, y)) || long < 7 || long > 21) continue;
			let open = 0;
			for (let v = -3; v <= 3; v++) for (let u = -3; u <= 3; u++) if (free(x + u, y + v) && !roads.has(at(x + u, y + v)) && ring(site, x + u, y + v) > 2) open++;
			const near = Math.min(9, ...canals.flat().map((c) => between$1(c, [x, y])));
			const score = open * .05 + near * .3 - Math.abs(long - 14) * .08 + noise(seed, "canal", n, x, y) * .7;
			if (score > top) {
				top = score;
				best = [x, y];
			}
		}
		if (!best) break;
		const to = best;
		const dug = new Set(wet.keys());
		let r = null;
		for (const from of mouths.sort((a, b) => between$1(a, to) - between$1(b, to)).filter(([x, y], k) => !dry(x, y) && k % 4 === 0)) if (r = route(seed + n, from, to, dry, dug, roads)) break;
		if (!r) continue;
		canals.push(r);
		r.forEach((c, k) => {
			if (!wet.has(at(...c))) wet.set(at(...c), [canals.length - 1, k]);
		});
	}
	const used = /* @__PURE__ */ new Set([...roads, ...wet.keys()]);
	const plots = paths.map(() => []);
	const spots = tiles.filter(([x, y]) => ring(site, x, y) <= EDGE$1).map(([x, y]) => ({
		x,
		y,
		far: Math.min(ring(site, x, y), ring(site, x + 1, y + 1)) + noise(seed, "plot", x, y) * 2.6
	})).sort((a, b) => a.far - b.far);
	const homes = [];
	for (const tight of [false, true]) for (const { x, y } of spots) {
		const body = [
			[x, y],
			[x + 1, y],
			[x, y + 1],
			[x + 1, y + 1]
		];
		if (body.some(([a, b]) => !free(a, b) || used.has(at(a, b)) || ring(site, a, b) <= YARD)) continue;
		if (homes.some(([a, b]) => {
			const [dx, dy] = [Math.abs(a - x), Math.abs(b - y)];
			return tight ? dx < 3 && dy < 2 || dx < 2 && dy < 3 || !dy && dx < 4 && noise(seed, "row", x, y) < .7 : dx < 3 && dy < 3 || (dx === 0 || dy === 0) && dx + dy < 4;
		})) continue;
		homes.push([x, y]);
		for (const c of body) used.add(at(...c));
		plots[owner(x, y)].push({
			x,
			y,
			yard: []
		});
	}
	for (;;) {
		const big = plots.reduce((a, p, n) => p.length > plots[a].length ? n : a, 0);
		const small = plots.reduce((a, p, n) => p.length < plots[a].length ? n : a, 0);
		if (plots[small].length * 2 >= plots[big].length) break;
		const away = (p) => Math.min(...paths[small].map((c) => between$1(c, [p.x, p.y])), ...plots[small].map((o) => span(o.x - p.x, o.y - p.y) - 2));
		const p = plots[big].reduce((a, b) => away(b) < away(a) ? b : a);
		plots[big].splice(plots[big].indexOf(p), 1);
		plots[small].push(p);
	}
	for (const p of plots.flat()) for (let v = -1; v <= 2; v++) for (let u = -1; u <= 2; u++) {
		const [x, y] = [p.x + u, p.y + v];
		if (!free(x, y) || used.has(at(x, y)) || ring(site, x, y) <= YARD) continue;
		if (v === 2 && u === 0) continue;
		const k = noise(seed, "yard", x, y);
		if (k > .62) continue;
		used.add(at(x, y));
		const what = v === 2 && k < .4 ? "T7,5" : GARDEN[Math.floor(k / .62 * GARDEN.length)];
		p.yard.push({
			x,
			y,
			what
		});
	}
	const shapes = [
		[5, 2],
		[3, 3],
		[4, 2],
		[2, 4],
		[4, 3],
		[3, 2],
		[2, 3],
		[2, 2],
		[3, 1],
		[1, 3]
	];
	const fields = paths.map(() => []);
	const size = (f) => f.reduce((n, b) => n + b.cells.length, 0);
	let could = [];
	for (const [w, h] of shapes) for (let y = 4; y <= 22 - h; y++) for (let x = 0; x <= 35 - w; x++) {
		if (ring(site, x + (w >> 1), y + (h >> 1)) < 3) continue;
		const cells = [];
		let banks = 0;
		let canal = -1;
		let reach = 0;
		let lakeside = false;
		let clear = true;
		for (let i = 0; i < w * h && clear; i++) {
			const [a, b] = [x + i % w, y + Math.floor(i / w)];
			if (!free(a, b) || used.has(at(a, b))) {
				clear = false;
				break;
			}
			cells.push([a, b]);
			if (besideLake(a, b)) {
				banks += 1.4;
				lakeside = true;
			}
			for (const [dx, dy] of SIDES) {
				const u = a + dx;
				const c = u >= 0 && u < 35 && wet.get(at(u, b + dy));
				if (c) {
					banks++;
					if (canal < 0 || c[1] < reach) [canal, reach] = c;
				}
			}
		}
		if (!clear || !banks) continue;
		if (lakeside) {
			canal = -1;
			reach = 0;
		}
		could.push({
			cells,
			canal,
			reach,
			good: w * h * .3 + banks * .45 - reach * .05,
			n: could.length,
			w,
			x,
			y
		});
	}
	could.sort((a, b) => b.good - a.good || a.n - b.n);
	for (let tries = 0; tries < 30; tries++) {
		let pick = null;
		let top = -1e400;
		for (const f of could) {
			if (f.good + 1.2 < top) break;
			const score = f.good + noise(seed, "field", tries, f.x, f.y, f.w) * 1.2;
			if (score > top || score === top && f.n < pick.n) {
				top = score;
				pick = f;
			}
		}
		const best = pick && {
			cells: pick.cells,
			canal: pick.canal,
			reach: pick.reach
		};
		if (!best) break;
		fields[fields.reduce((a, f, n) => size(f) < size(fields[a]) ? n : a, 0)].push(best);
		for (const [x, y] of best.cells) for (const [u, v] of [
			[0, 0],
			[1, 0],
			[-1, 0],
			[0, 1],
			[0, -1]
		]) if (inside(x + u, y + v)) used.add(at(x + u, y + v));
		could = could.filter((f) => !f.cells.some((c) => used.has(at(...c))));
	}
	for (const f of fields) f.sort((a, b) => a.reach - b.reach);
	return {
		lanes,
		canals,
		quarters: paths.map((road, n) => ({
			road,
			plots: plots[n],
			fields: fields[n]
		}))
	};
}
/** How high each tile stands, from 0 in the lake to 1 beside the new wonder. The mountains never flood. */
function heights(site) {
	const [cx, cy] = middle(site);
	return Array.from({ length: 770 }, (_, i) => {
		const x = i % 35;
		const y = Math.floor(i / 35);
		if (y < 4) return 9;
		if (inLake(x, y)) return 0;
		const near = Math.max(0, 1 - span(x - cx, (y - cy) * 1.2) / 16);
		const lake = Math.min(1, span(x - 3, y - 12) / 28);
		return Math.min(.97, .06 + .5 * near + .33 * lake + .1 * noise("height", x, y));
	});
}
// src/city/town.ts
/** Every tile of the map, sky and all. It is shared, so nobody may sort it or change it. */
var TILES = Array.from({ length: 770 }, (_, i) => [i % 35, Math.floor(i / 35)]);
/** A block of tiles, `w` wide and `h` deep. */
var block = (x, y, w, h) => Array.from({ length: w * h }, (_, k) => [x + k % w, y + Math.floor(k / w)]);
/** Whichever of these is nearest. */
var closest = (list, [x, y]) => list.reduce((a, b) => span(b[0] - x, b[1] - y) < span(a[0] - x, a[1] - y) ? b : a);
/** Is there room for a house here, more than `gap` tiles from every other? With `loose`, exactly that far will do too, as long as they aren't in line. */
var roomy = (plots, x, y, gap, loose = true) => plots.every((p) => {
	const [a, b] = [Math.abs(p.x - x), Math.abs(p.y - y)];
	return a > gap || b > gap || loose && (a === gap && p.y !== y || b === gap && p.x !== x);
});
/** The best places first, until one of them works. */
var attempt = (list, cost, tries, works) => list.map((t) => [t, cost(t)]).sort((a, b) => a[1] - b[1]).slice(0, tries).some(([t]) => works(t));
/** A town on dry land as it's laid out: what is taken, where the houses go, and the paths between them. */
var Town = class {
	seed;
	open;
	plots = [];
	paths = [];
	used = /* @__PURE__ */ new Uint8Array(770);
	/** Tiles that have a path on them, and tiles that have something built on them. */
	trodden = /* @__PURE__ */ new Set();
	walls = /* @__PURE__ */ new Set();
	/** `open` says where anything may be put at all. */
	constructor(seed, open = () => true) {
		this.seed = seed;
		this.open = open;
	}
	free = (x, y) => inside(x, y) && !this.used[at(x, y)] && this.open(x, y);
	take = (x, y) => {
		if (inside(x, y)) this.used[at(x, y)] = 1;
	};
	/** Something two tiles wide and two deep is put up here. */
	build(x, y) {
		for (const [a, b] of HOUSE$1) {
			this.walls.add(at(x + a, y + b));
			this.take(x + a, y + b);
		}
	}
	/** A path or a road goes along here. */
	tread(way) {
		for (const c of way) {
			this.trodden.add(at(...c));
			this.take(...c);
		}
	}
	/** A house, and a path from its door to the nearest of the others, or of `ends`. False if there's no way, or none short enough. */
	settle([x, y], ends, shut, longest = 1e400) {
		const from = [x, y + 2];
		const own = new Set(HOUSE$1.map(([a, b]) => at(x + a, y + b)));
		const doors = [...this.plots.map((p) => [p.x, p.y + 2]), ...ends];
		const way = doors.length ? route(this.seed, from, closest(doors, from), (a, b) => shut(a, b) || own.has(at(a, b)), this.trodden) : [from];
		if (!way || way.length > longest) return false;
		this.plots.push({
			x,
			y,
			yard: []
		});
		this.paths.push(way);
		this.build(x, y);
		this.tread(way);
		return true;
	}
	/** Graves lie together, on whichever part of the lawn is best: `good` goes by the tile, and by how much lawn there is around it. */
	graves(lawn, many, good, instead, around = 2.6) {
		const middle = lawn.length ? lawn.map((c) => [c, good(c, lawn.reduce((n, o) => n + (span(o[0] - c[0], o[1] - c[1]) < around ? 1 : 0), 0))]).reduce((a, b) => b[1] > a[1] ? b : a)[0] : instead;
		return [...lawn].sort((a, b) => span(a[0] - middle[0], a[1] - middle[1]) - span(b[0] - middle[0], b[1] - middle[1])).slice(0, many);
	}
	/** Yards take what's left beside each house, but never the doorstep. */
	yards(goods, much, shut = () => false, step = 2) {
		for (const p of this.plots) for (let b = -1; b <= 2; b++) for (let a = -1; a <= 2; a++) {
			const [x, y] = [p.x + a, p.y + b];
			if (!this.free(x, y) || shut(x, y) || b === 2 && a >= 0 && a < step || noise(this.seed, "thing", x, y) > much) continue;
			this.take(x, y);
			p.yard.push({
				x,
				y,
				what: goods[Math.floor(noise(this.seed, "good", x, y) * goods.length)]
			});
		}
	}
};
/** Places a house could go, from left to right and from the top down. */
var lots = (ok) => TILES.filter(([x, y]) => y > 4 && y < 20 && x < 34 && ok(x, y));
// src/city/remember.ts
/**
* A plan of the ground takes a while to work out, and is asked for all the
* time, so the last few are kept. Some come out cramped. If `roomy` says a plan
* has less than `enough`, a few others are tried, and the best of them is it.
*/
function remembered$1(key, make, roomy = () => 1, enough = 0, tries = 1) {
	const plans = /* @__PURE__ */ new Map();
	return (seed, ...on) => {
		const name = key(seed, ...on);
		const known = plans.get(name);
		if (known) return known;
		let best = make(seed, ...on);
		for (let n = 1; n < tries && roomy(best) < enough; n++) {
			const other = make(seed + n * 7919, ...on);
			if (roomy(other) > roomy(best)) best = other;
		}
		if (plans.size >= 40) plans.delete(plans.keys().next().value);
		plans.set(name, best);
		return best;
	};
}
// src/city/layout.ts
var door = (p) => [p.x, Math.min(21, p.y + 2)];
var far$2 = (a, b) => span(a[0] - b[0], a[1] - b[1]);
/** Plans a valley, or remembers the plan if it was needed not long ago. Nobody may change a plan: a valley makes its own copies. */
var layGround = remembered$1((seed, tree) => `${seed}:${tree ? `${tree.x},${tree.y}` : ""}`, planGround);
function planGround(seed, tree = findSite(seed + 202, "tree", [], [])) {
	const standing = [tree];
	let best = null;
	let top = -1;
	const tried = /* @__PURE__ */ new Set();
	for (let n = 0; n < 16; n++) {
		const site = findSite(seed + n * 7919, "pyramid", standing, []);
		if (tried.has(at(site.x, site.y))) continue;
		tried.add(at(site.x, site.y));
		const city = settle$2(seed, standing, site, 3);
		const food = city.quarters.reduce((m, q) => m + q.fields.reduce((k, f) => k + f.cells.length, 0), 0);
		const homes = city.quarters.reduce((m, q) => m + q.plots.length, 0);
		const good = Math.min(1, food / 56) + Math.min(1, homes / 21);
		if (good > top) {
			top = good;
			best = {
				site,
				city
			};
		}
		if (good > 1.86) break;
	}
	const { site, city } = best;
	const wall = (x, y) => inLake(x, y) || ring(site, x, y) === 0 || standing.some((o) => ring(o, x, y) === 0);
	const doors = city.quarters.flatMap((q) => q.plots);
	const bodies = new Set(doors.flatMap((p) => [
		at(p.x, p.y),
		at(p.x + 1, p.y),
		at(p.x, p.y + 1),
		at(p.x + 1, p.y + 1)
	]));
	const reach = doors.map((p) => spread$1(door(p), (x, y) => wall(x, y) || bodies.has(at(x, y)))).reduce((a, b) => b.size > a.size ? b : a, /* @__PURE__ */ new Set());
	const left = doors.filter((p) => reach.has(at(...door(p))));
	const water = [6, 12];
	const plots = [];
	while (left.length) {
		const score = (p) => {
			const c = [p.x, p.y];
			if (!plots.length) return far$2(c, water) + (p.y > 17 ? 4 : 0) + (p.y < 6 ? 3 : 0) + noise(seed, "first", p.x, p.y) * 2;
			return Math.min(...plots.map((o) => far$2([o.x, o.y], c))) + far$2([plots[0].x, plots[0].y], c) * .3 + noise(seed, "next", p.x, p.y) * 2;
		};
		plots.push(...left.splice(left.indexOf(most(left, (p) => -score(p))), 1));
	}
	const houses = new Set(plots.flatMap((p) => [
		at(p.x, p.y),
		at(p.x + 1, p.y),
		at(p.x, p.y + 1),
		at(p.x + 1, p.y + 1)
	]));
	const trodden = /* @__PURE__ */ new Set();
	const paths = plots.map((p, n) => {
		const from = door(p);
		const near = n ? plots.slice(0, n).map(door).reduce((a, b) => far$2(b, from) < far$2(a, from) ? b : a) : water;
		const r = route(seed, from, near, (x, y) => wall(x, y) || houses.has(at(x, y)) && (x !== near[0] || y !== near[1]) && (x !== from[0] || y !== from[1]), trodden) ?? [from];
		for (const c of r) trodden.add(at(...c));
		return r;
	});
	const used = /* @__PURE__ */ new Set([
		...houses,
		...trodden,
		...city.lanes.map((c) => at(...c)),
		...city.canals.flat().map((c) => at(...c)),
		...city.quarters.flatMap((q) => [
			...q.road,
			...q.fields.flatMap((f) => f.cells),
			...q.plots.flatMap((p) => p.yard.map((o) => [o.x, o.y]))
		]).map((c) => at(...c))
	]);
	const open = TILES.filter(([x, y]) => inside(x, y) && y < 21 && !wall(x, y) && !used.has(at(x, y)) && ring(site, x, y) > 3 && shore(x, y) > 1.9);
	const home = [plots[0].x, plots[0].y];
	const middle = open.length ? most(open, (c) => open.reduce((n, o) => n + (far$2(o, c) < 2.6 ? 1 : 0), 0) - Math.abs(far$2(c, home) - 9) * .5) : home;
	const graves = [];
	const spots = [...open];
	while (graves.length < 40 && spots.length) {
		const score = (c) => far$2(c, middle) + (graves.length && !graves.some((o) => Math.abs(o[0] - c[0]) <= 1 && Math.abs(o[1] - c[1]) <= 1) ? 30 : 0);
		graves.push(...spots.splice(spots.indexOf(most(spots, (c) => -score(c))), 1));
	}
	const toHome = (f) => far$2(f.cells[0], home) + (f.canal < 0 ? 0 : 6 + f.reach);
	return {
		site,
		standing,
		plots,
		paths,
		graves,
		sphinx: sphinxAt(site, standing),
		canals: city.canals,
		lanes: city.lanes,
		roads: city.quarters.map((q) => q.road),
		fields: city.quarters.flatMap((q) => q.fields).sort((a, b) => toHome(a) - toHome(b))
	};
}
/** Everywhere that can be walked to from here. */
function spread$1(from, wall) {
	const out = new Set(wall(...from) ? [] : [at(...from)]);
	for (const i of out) for (const [a, b] of SIDES) {
		const [x, y] = [i % 35 + a, Math.floor(i / 35) + b];
		if (inside(x, y) && !wall(x, y)) out.add(at(x, y));
	}
	return out;
}
/** Where the old wonder's rubble comes down: on its own ground, all around it, and farther on the side it falls to. */
function rubbleOf(old, way, site) {
	const [w, h] = SIZE[old.kind];
	const out = [];
	for (let y = old.y - 1; y <= old.y + h; y++) for (let x = old.x - 4; x < old.x + w + 4; x++) {
		if (!inside(x, y) || inLake(x, y) || ring(site, x, y) === 0) continue;
		const r = ring(old, x, y);
		const side = way > 0 ? x >= old.x + w : x < old.x;
		if (r === 0 || r === 1 && noise("edge", x, y) < .8 || side && y >= old.y && y < old.y + h && r <= 4 - (noise("spill", x, y) < .4 ? 1 : 0)) out.push([x, y]);
	}
	return out;
}
/** Rubble in short rows, the outside first, each cleared by one person walking along it. */
function heaps(rubble, old) {
	const left = new Set(rubble.map((c) => at(...c)));
	const [mx, my] = [old.x + SIZE[old.kind][0] / 2, old.y + SIZE[old.kind][1] / 2];
	const out = [];
	for (const [x, y] of [...rubble].sort((a, b) => a[1] - b[1] || a[0] - b[0])) {
		if (!left.has(at(x, y))) continue;
		const row = [];
		for (let a = x; row.length < 5 && a < 35 && left.has(at(a, y)); a++) {
			row.push([a, y]);
			left.delete(at(a, y));
		}
		out.push(row);
	}
	const away = (r) => far$2(r[r.length >> 1], [mx, my]);
	return out.sort((a, b) => away(b) - away(a));
}
/** A new quarter for ground that has come free: houses with room to breathe, a lane through the middle, and paths to the rest. */
function newQuarter(seed, g, ground, old, trails = []) {
	const free = new Set(ground.map((c) => at(...c)));
	const taken = new Set([
		...g.plots.flatMap((p) => [
			[p.x, p.y],
			[p.x + 1, p.y],
			[p.x, p.y + 1],
			[p.x + 1, p.y + 1],
			...p.yard.map((o) => [o.x, o.y])
		]),
		...g.fields.flatMap((f) => f.cells),
		...g.canals.flat(),
		...g.roads.flat(),
		...g.lanes,
		...g.graves,
		...trails
	].map(([x, y]) => at(x, y)));
	const wall = (x, y) => inLake(x, y) || ring(g.site, x, y) === 0;
	const [w, h] = SIZE[old.kind];
	const roads = new Set([...g.roads.flat(), ...g.lanes].map((c) => at(...c)));
	const joins = [...g.roads.flat(), ...g.lanes].filter(([x, y]) => !free.has(at(x, y)));
	const middle = [old.x + (w >> 1), old.y + (h >> 1)];
	const lanes = [];
	if (joins.length) for (const side of [-1, 1]) {
		const near = joins.filter(([x]) => (x - middle[0]) * side >= 0);
		const to = (near.length ? near : joins).reduce((a, b) => far$2(b, middle) < far$2(a, middle) ? b : a);
		for (const c of route(seed + side, middle, to, (x, y) => wall(x, y) || taken.has(at(x, y)) && !roads.has(at(x, y)), roads) ?? []) if (!roads.has(at(...c)) && !lanes.some((o) => o[0] === c[0] && o[1] === c[1])) lanes.push(c);
	}
	for (const c of lanes) taken.add(at(...c));
	const plots = [];
	const spots = [...ground].sort((a, b) => far$2(a, middle) + noise(seed, "new", ...a) * 2 - far$2(b, middle) - noise(seed, "new", ...b) * 2);
	for (const [x, y] of spots) {
		const body = [
			[x, y],
			[x + 1, y],
			[x, y + 1],
			[x + 1, y + 1]
		];
		if (body.some(([a, b]) => !inside(a, b) || !free.has(at(a, b)) || taken.has(at(a, b)) || ring(g.site, a, b) <= 1) || y + 2 >= 22) continue;
		if (plots.some((o) => Math.abs(o.x - x) < 3 && Math.abs(o.y - y) < 3)) continue;
		for (const c of body) taken.add(at(...c));
		plots.push({
			x,
			y,
			yard: []
		});
	}
	const GARDEN = [
		"T2,2",
		"A0,1",
		"=seedling",
		"T4,21",
		"T1,18",
		"T8,28",
		"T4,28",
		"T7,5"
	];
	for (const p of plots) for (let b = -1; b <= 2; b++) for (let a = -1; a <= 2; a++) {
		const [x, y] = [p.x + a, p.y + b];
		const k = noise(seed, "newyard", x, y);
		if (!inside(x, y) || !free.has(at(x, y)) || taken.has(at(x, y)) || b === 2 && a === 0 || k > .5) continue;
		taken.add(at(x, y));
		p.yard.push({
			x,
			y,
			what: GARDEN[Math.floor(k / .5 * GARDEN.length)]
		});
	}
	const solid = new Set([...g.plots, ...plots].flatMap((p) => [
		at(p.x, p.y),
		at(p.x + 1, p.y),
		at(p.x, p.y + 1),
		at(p.x + 1, p.y + 1)
	]));
	const ways = [
		...lanes,
		...g.lanes,
		...g.roads.flat()
	];
	return {
		plots,
		paths: plots.map((p) => {
			const from = door(p);
			return route(seed, from, ways.length ? ways.reduce((a, b) => far$2(b, from) < far$2(a, from) ? b : a) : door(g.plots[0]), (x, y) => wall(x, y) || solid.has(at(x, y)) && (x !== from[0] || y !== from[1]), roads) ?? [from];
		}),
		lanes
	};
}
/** How far a tile is from the lake: 1.05 is the water's edge. */
var shore = (x, y) => Math.sqrt((x - 3) * (x - 3) / 9 + (y - 12) * (y - 12) / 3);
/** Where the sphinx can sit: beside the front door, on whichever side is free. */
function sphinxAt(site, standing) {
	const y = site.y + 7;
	const x = [site.x - 1, site.x + 8].find((c) => c >= 0 && c < 35 && !inLake(c, y) && !standing.some((o) => ring(o, c, y) === 0));
	return x === void 0 ? null : [x, y];
}
/**
* The same city, straightened: a moat, then avenues and blocks in turn, all
* mirrored across the wonder's two axes. Built outward, one ring at a time.
*/
function golden(seed, site, standing, graves = [], gardens = true) {
	const tiles = Array(770).fill(null);
	const rings = Array(770).fill(0);
	const things = [];
	const across = (x) => x <= site.x + 3 ? site.x + 3 - x : x - site.x - 4;
	const down = (y) => y <= site.y + 3 ? site.y + 3 - y : y - site.y - 4;
	const park = (x, y) => standing.some((o) => ring(o, x, y) <= 1);
	const basin = (x, y) => x <= 5 && y >= 10 && y <= 14;
	const yard = new Set(graves.map((c) => at(...c)));
	const wall = new Set(graves.flatMap(([x, y]) => [
		-1,
		0,
		1
	].flatMap((a) => [
		-1,
		0,
		1
	].map((b) => [x + a, y + b]))).filter(([x, y]) => inside(x, y) && !yard.has(at(x, y)) && !inLake(x, y) && ring(site, x, y) > 3).map((c) => at(...c)));
	let last = 0;
	for (let y = 4; y < 22; y++) for (let x = 0; x < 35; x++) {
		const i = at(x, y);
		const r = ring(site, x, y);
		rings[i] = r;
		last = Math.max(last, r);
		if (r === 0) {
			tiles[i] = "plaza";
			continue;
		}
		const axis = across(x) === 0 || down(y) === 0;
		if (yard.has(i) || wall.has(i) && !standing.some((o) => ring(o, x, y) === 0)) tiles[i] = "yard";
		else if (basin(x, y)) tiles[i] = "pool";
		else if (standing.some((o) => ring(o, x, y) === 0)) tiles[i] = "lawn";
		else if (r === 1) tiles[i] = "plaza";
		else if (r === 2) tiles[i] = axis ? "bridge" : "moat";
		else if (r === 3) tiles[i] = "plaza";
		else if (park(x, y)) tiles[i] = "lawn";
		else if (axis || r % 6 === 0 || x === 6 && y >= 9 && y <= 15 || x < 7 && (y === 9 || y === 15)) tiles[i] = "avenue";
		else tiles[i] = "lawn";
	}
	const free = (cells) => cells.every(([x, y]) => inside(x, y) && tiles[at(x, y)] === "lawn" && !park(x, y) && !basin(x, y) && !taken.has(at(x, y)));
	const taken = /* @__PURE__ */ new Set();
	const ORDER = [
		"house",
		"pool",
		"house",
		"house",
		"field",
		"house",
		"garden"
	];
	for (let band = 0; band < 10; band++) {
		const out = 4 + band * 3;
		const block = (n, flip) => {
			const plan = ORDER[(band * 5 + n + (flip ? 2 : 0) + hash(seed, "order") % 7) % 7];
			const what = plan === "garden" && !gardens ? "house" : plan;
			for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
				const place = (a, b, w) => {
					const [u, v] = flip ? [b + 3, a] : [a, b + 3];
					return [sx < 0 ? site.x + 3 - u - (flip ? 1 : w - 1) : site.x + 4 + u, sy < 0 ? site.y + 3 - v - (flip ? w - 1 : 1) : site.y + 4 + v];
				};
				const put = (along, w, kind) => {
					const [x, y] = place(along, out, w);
					const [cw, ch] = flip ? [2, w] : [w, 2];
					const cells = Array.from({ length: cw * ch }, (_, i) => [x + i % cw, y + Math.floor(i / cw)]);
					if (!free(cells)) return;
					for (const c of cells) taken.add(at(...c));
					const reach = Math.max(...cells.map((c) => rings[at(...c)]));
					if (kind === "house" || kind === "palace") things.push({
						x,
						y,
						what: kind,
						ring: reach,
						look: (n + band) % 3
					});
					else if (kind === "pool" || kind === "field") for (const c of cells) tiles[at(...c)] = kind;
					else for (const [a, b] of cells) things.push({
						x: a,
						y: b,
						what: kind === "tree" ? "fir" : "tree",
						ring: reach,
						look: 0
					});
				};
				if (!band && !n && !flip) {
					put(1, 3, "palace");
					put(4, 1, "tree");
					continue;
				}
				const from = 1 + n * 3 + (!band && !flip ? 1 : 0);
				put(from, 2, what);
				put(from + 2, 1, "tree");
			}
		};
		for (let n = 0; n < 11; n++) {
			block(n, false);
			block(n, true);
		}
	}
	const spare = [...TILES].sort((a, b) => rings[at(...a)] - rings[at(...b)]);
	for (const [x, y] of spare) {
		if (things.filter((o) => o.what === "house").length >= 14) break;
		const cells = [
			[x, y],
			[x + 1, y],
			[x, y + 1],
			[x + 1, y + 1]
		];
		if (!free(cells) || things.some((o) => o.what === "house" && Math.abs(o.x - x) < 3 && Math.abs(o.y - y) < 3)) continue;
		for (const c of cells) taken.add(at(...c));
		things.push({
			x,
			y,
			what: "house",
			ring: Math.max(...cells.map((c) => rings[at(...c)])),
			look: (x + y) % 3
		});
	}
	if (gardens && things.filter((o) => o.what === "house" || o.what === "palace").length < 12) return golden(seed, site, standing, graves, false);
	for (let y = 4; y < 22; y++) for (let x = 0; x < 35; x++) {
		const r = rings[at(x, y)];
		if (park(x, y)) continue;
		const [u, v] = [across(x), down(y)];
		if (r === 1 && u === 4 && v === 4 || r === 3 && (u === v ? u === 6 : u === 6 && v === 2 || v === 6 && u === 2)) things.push({
			x,
			y,
			what: "lamp",
			ring: r,
			look: 0
		});
	}
	const outside = (i) => [
		[1, 0],
		[-1, 0],
		[0, 1],
		[0, -1],
		[1, 1],
		[1, -1],
		[-1, 1],
		[-1, -1]
	].some(([a, b]) => {
		const [x, y] = [i % 35 + a, Math.floor(i / 35) + b];
		return inside(x, y) && tiles[at(x, y)] !== "yard";
	});
	const walls = [...wall].filter((i) => tiles[i] === "yard" && outside(i));
	const gate = walls.length ? walls.reduce((a, b) => rings[b] < rings[a] ? b : a) : -1;
	for (const i of walls) things.push({
		x: i % 35,
		y: Math.floor(i / 35),
		what: i === gate ? "gate" : "wall",
		ring: rings[i],
		look: 0
	});
	for (const o of standing) for (let y = 4; y < 22; y++) for (let x = 0; x < 35; x++) {
		if (ring(o, x, y) !== 1 || tiles[at(x, y)] !== "lawn" || rings[at(x, y)] < 4) continue;
		if ((x + y) % 2 === 0) things.push({
			x,
			y,
			what: x % 3 ? "tree" : "palm",
			ring: rings[at(x, y)],
			look: 0
		});
	}
	return {
		tiles,
		ring: rings,
		things,
		strips: strips(site, standing, tiles, last),
		last
	};
}
/** Ground that needs no work to be part of the golden city. */
var given = (standing, x, y) => inLake(x, y) || standing.some((o) => ring(o, x, y) === 0);
/** Each ring, followed around and cut into short stretches. */
function strips(site, standing, tiles, last) {
	const out = [];
	for (let r = 1; r <= last; r++) {
		const [x0, y0, x1, y1] = [
			site.x - r,
			site.y - r,
			site.x + 7 + r,
			site.y + 7 + r
		];
		const around = [];
		for (let x = x0; x < x1; x++) around.push([x, y0]);
		for (let y = y0; y < y1; y++) around.push([x1, y]);
		for (let x = x1; x > x0; x--) around.push([x, y1]);
		for (let y = y1; y > y0; y--) around.push([x0, y]);
		let run = [];
		const cut = () => {
			if (run.length) out.push({
				ring: r,
				cells: run
			});
			run = [];
		};
		for (const c of around) {
			if (!inside(...c) || !tiles[at(...c)] || given(standing, ...c)) {
				cut();
				continue;
			}
			run.push(c);
			if (run.length === 7) cut();
		}
		cut();
	}
	return out;
}
// src/city/sea-plan.ts
/** Halfway down the open sea. Everything in the garden city is the same above this line as below it. */
var MID = 12.8;
var inSea = (x, y) => x >= 0 && y >= 5 && x < 35 && y < 22;
var GOODS$2 = [
	"=rack",
	"T4,28",
	"=crate",
	"T8,28",
	"=sack",
	"=rack",
	"T4,28",
	"T8,28"
];
/** The part of the old pyramid that stands out of the water. */
var tip = (o, x, y) => x >= o.x + 1 && x <= o.x + 6 && y >= o.y && y <= o.y + 4;
/** Everything the old pyramid takes with it when it goes down. */
var struck = (o, x, y) => {
	const [a, b] = [(x + .5 - o.x - 4) / 5.2, (y + .5 - o.y - 3.4) / 3.5];
	return a * a + b * b < 1;
};
var laySea = remembered$1((seed, old) => `${seed}:${old.x},${old.y}`, planSea, (p) => Math.min(18, p.plots.length) + Math.min(8, p.fields.length), 24, 8);
/** The ring goes on whichever side of the pyramid has more room. */
function siteOf(old) {
	const left = old.x + 4 > 17.5;
	const room = left ? old.x : 27 - old.x;
	const x = Math.max(1, Math.min(7, room - 10));
	return {
		kind: "ring",
		x: left ? x : 26 - x,
		y: 9
	};
}
var apart$1 = (a, b) => {
	const [u, v] = [(a.x - b.x) / (a.rx + b.rx + .3), (a.y - b.y) / (a.ry + b.ry + .3)];
	return u * u + v * v >= 1;
};
function layIsles(site, old) {
	const isles = [];
	const [ax, bx] = [site.x + 4.5, old.x + 4];
	const way = bx > ax ? 1 : -1;
	const fits = (o) => {
		if (o.x - o.rx < .12 || o.x + o.rx > 34.88 || o.y - o.ry < 4.15 || o.y + o.ry > 21.65) return false;
		const [nx, ny] = [Math.max(site.x, Math.min(site.x + 9, o.x)), Math.max(site.y, Math.min(site.y + 6, o.y))];
		const [u, v] = [(nx - o.x) / (o.rx + .25), (ny - o.y) / (o.ry + .2)];
		if (u * u + v * v < 1) return false;
		if (!apart$1(o, {
			x: bx,
			y: old.y + 3.5,
			rx: 2.9,
			ry: 2
		})) return false;
		return isles.every((i) => apart$1(i, o));
	};
	const add = (x, y, kind, tree) => {
		const [rx, ry] = kind === "kitchen" ? [1.75, 1.2] : [2.45, 1.62];
		const cells = [];
		for (let b = 4; b < 22; b++) for (let a = 0; a < 35; a++) {
			const [u, v] = [(a + .5 - x) / rx, (b + .5 - y) / ry];
			if (u * u + v * v < .98) cells.push([a, b]);
		}
		isles.push({
			x,
			y,
			rx,
			ry,
			kind,
			tree,
			cells,
			homes: kind === "home" ? [[-1, -1.55]] : kind === "two" ? [[-1.95, -1.55], [-.05, -1.55]] : kind === "field" ? [[-1.8, -1.55]] : [],
			bed: kind === "kitchen" ? [
				-1,
				-.5,
				2
			] : kind === "field" ? [
				.35,
				-.55,
				1
			] : null
		});
	};
	/** Two islands, one above the middle and one below it, or neither. */
	const pair = (x, d, kind, tree) => {
		const [rx, ry] = kind === "kitchen" ? [1.75, 1.2] : [2.45, 1.62];
		if (!fits({
			x,
			y: MID - d,
			rx,
			ry
		}) || !fits({
			x,
			y: MID + d,
			rx,
			ry
		}) || 2 * d < 2 * ry + .3) return;
		add(x, MID - d, kind, tree);
		add(x, MID + d, kind, tree);
	};
	const single = (x, kind, tree) => {
		if (fits({
			x,
			y: MID,
			rx: 2.45,
			ry: 1.62
		})) add(x, MID, kind, tree);
	};
	single(ax - 8.8 * way, "home", 0);
	single(ax + 8.7 * way, "home", 0);
	pair(ax, 6.95, "two", 1);
	pair(ax - 6.9 * way, 4.7, "home", 2);
	pair(ax + 6.9 * way, 4.7, "home", 3);
	pair(bx, 6.95, "field", 4);
	single(bx + 7.2 * way, "home", 1);
	pair(bx + 7 * way, 4.2, "home", 2);
	for (let n = 0; n < 60 && isles.filter((i) => i.kind !== "kitchen").length < 13; n++) {
		const k = isles.length;
		for (let s = 0; s < 70 && isles.length === k; s++) {
			const x = ax + (s % 2 ? 1 : -1) * Math.ceil(s / 2) / 2;
			for (const d of [
				5.6,
				4.7,
				6.5,
				6.95,
				4
			]) {
				pair(x, d, "home", [
					2,
					3,
					1,
					0,
					4
				][isles.length % 5]);
				if (isles.length > k) break;
			}
		}
		if (isles.length === k) break;
	}
	for (let n = 0; n < 2; n++) {
		const k = isles.length;
		for (let s = 0; s < 70 && isles.length === k; s++) {
			const x = bx + (s % 2 ? 1 : -1) * Math.ceil(s / 2) / 2;
			for (const d of [
				5.6,
				7.3,
				4.5
			]) {
				pair(x, d, "kitchen", 4);
				if (isles.length > k) break;
			}
		}
	}
	return {
		isles,
		spans: laySpans(isles, site)
	};
}
/** Bridges: enough that you can walk everywhere, and a few more between close neighbors. */
function laySpans(isles, site) {
	const spans = [];
	/** The shore of an island, on the way to somewhere. */
	const shore = (i, x, y) => {
		const [dx, dy] = [x - i.x, y - i.y];
		const t = .9 / span(dx / i.rx, dy / i.ry);
		return [i.x + dx * t, i.y + dy * t];
	};
	const make = (from, to, gate) => {
		const [p, q] = [isles[from], to < 0 ? {
			x: gate[0],
			y: gate[1]
		} : isles[to]];
		const a = shore(p, q.x, q.y);
		const b = to < 0 ? gate : shore(isles[to], p.x, p.y);
		const cells = [];
		const add = (x, y) => {
			if (ring(site, x, y) > 0 && !cells.some((c) => c[0] === x && c[1] === y)) cells.push([x, y]);
		};
		const steps = Math.ceil(span(b[0] - a[0], b[1] - a[1]) * 8) + 1;
		for (let k = 0; k <= steps; k++) {
			const [x, y] = [a[0] + (b[0] - a[0]) * k / steps, a[1] + (b[1] - a[1]) * k / steps];
			if (to >= 0 && x > site.x - .2 && x < site.x + 9.2 && y > site.y - .2 && y < site.y + 6.2) return null;
			if (isles.some((o, n) => n !== from && n !== to && (x - o.x) / (o.rx + .2) * ((x - o.x) / (o.rx + .2)) + (y - o.y) / (o.ry + .2) * ((y - o.y) / (o.ry + .2)) < 1)) return null;
			const [u, v] = [Math.floor(x), Math.floor(y)];
			const last = cells[cells.length - 1];
			if (last && last[0] !== u && last[1] !== v) add(u, last[1]);
			add(u, v);
		}
		return {
			a,
			b,
			from,
			to,
			cells
		};
	};
	const long = (s) => span(s.a[0] - s.b[0], s.a[1] - s.b[1]);
	const all = [];
	for (let i = 0; i < isles.length; i++) for (let j = i + 1; j < isles.length; j++) if (span(isles[i].x - isles[j].x, isles[i].y - isles[j].y) < 17) {
		const s = make(i, j);
		if (s) all.push(s);
	}
	all.sort((p, q) => long(p) - long(q) || p.from - q.from || p.to - q.to);
	const group = isles.map((_, n) => n);
	const crosses = (s) => spans.some((o) => o.cells.some(([x, y]) => s.cells.some(([a, b]) => a === x && b === y)));
	for (const s of all) {
		if (group[s.from] === group[s.to]) continue;
		const [g, h] = [group[s.from], group[s.to]];
		group.forEach((n, k) => {
			if (n === h) group[k] = g;
		});
		spans.push(s);
	}
	for (const s of all) if (!spans.includes(s) && long(s) < 4.3 && !crosses(s)) spans.push(s);
	for (const gate of [
		[site.x + .2, 12.200000000000001],
		[site.x + 8.8, 12.200000000000001],
		[site.x + 4.5, site.y + 5.9]
	]) {
		const near = isles.map((_, n) => n).filter((n) => isles[n].kind !== "kitchen" && span(isles[n].x - gate[0], isles[n].y - gate[1]) < 7).sort((p, q) => span(isles[p].x - gate[0], isles[p].y - gate[1]) - span(isles[q].x - gate[0], isles[q].y - gate[1]));
		for (const n of near) {
			const s = make(n, -1, gate);
			if (s && !crosses(s)) {
				spans.push(s);
				break;
			}
		}
	}
	return spans;
}
function planSea(seed, old) {
	const site = siteOf(old);
	const { isles, spans } = layIsles(site, old);
	const mid = (n) => [isles[n].x, isles[n].y];
	const away = isles.map((_, n) => n).filter((n) => isles[n].kind === "home").sort((a, b) => span(mid(b)[0] - old.x - 4, mid(b)[1] - old.y - 4) - span(mid(a)[0] - old.x - 4, mid(a)[1] - old.y - 4) || a - b);
	const first = [away[0], away[1]];
	const grave = away[2];
	isles[grave].kind = "grave";
	isles[grave].tree = 0;
	isles[grave].homes = [];
	const kept = new Set([...first, grave].flatMap((n) => isles[n].cells).map((c) => at(...c)));
	const quarry = [[site.x + 1, 4], [site.x + 6, 4]];
	const start = [
		[3, 5],
		[4, 5],
		[5, 5],
		[3, 6],
		[4, 6],
		[5, 6],
		[2, 7],
		[3, 7],
		[4, 7],
		[5, 7],
		[4, 8],
		[5, 8]
	].map(([x, y]) => [old.x + x, old.y + y]);
	const pot = [old.x + 3, old.y + 7];
	const store = {
		x: old.x + 4,
		y: old.y + 7,
		w: 2,
		h: 2
	};
	const larder = /* @__PURE__ */ new Set([at(...pot), ...HOUSE$1.map(([a, b]) => at(store.x + a, store.y + b))]);
	const bad = (x, y) => !inSea(x, y) || tip(old, x, y) || ring(site, x, y) <= 1 || kept.has(at(x, y));
	const door = (p) => [p.x, p.y + 2];
	const plots = [];
	const paths = [];
	const decks = [];
	const fields = [];
	const planks = new Set(start.map((c) => at(...c)));
	const houses = /* @__PURE__ */ new Set();
	const gardens = /* @__PURE__ */ new Set();
	/** Everything boats have to reach must stay open to them. */
	const open = (more) => {
		const shut = /* @__PURE__ */ new Set([
			...planks,
			...gardens,
			...more
		]);
		const wall = (x, y) => x < 0 || y < 4 || x >= 35 || y >= 22 || shut.has(at(x, y)) || tip(old, x, y) || ring(site, x, y) === 0;
		const seen = /* @__PURE__ */ new Set([at(...quarry[0])]);
		const next = [quarry[0]];
		for (let n = 0; n < next.length; n++) for (const [dx, dy] of SIDES) {
			const [x, y] = [next[n][0] + dx, next[n][1] + dy];
			if (!wall(x, y) && !seen.has(at(x, y))) {
				seen.add(at(x, y));
				next.push([x, y]);
			}
		}
		const beside = (cells) => cells.some(([x, y]) => SIDES.some(([a, b]) => seen.has(at(x + a, y + b)) && x + a >= 0 && x + a < 35));
		return seen.has(at(site.x + 4, site.y - 1)) && seen.has(at(site.x + 4, site.y + 6)) && [...first, grave].every((n) => beside(isles[n].cells)) && fields.every((f) => beside(f.cells));
	};
	const clear = (x, y) => HOUSE$1.every(([a, b]) => !bad(x + a, y + b) && !larder.has(at(x + a, y + b)) && !gardens.has(at(x + a, y + b)) && !planks.has(at(x + a, y + b))) && [x, x + 1].every((a) => !bad(a, y + 2) && !larder.has(at(a, y + 2)) && !gardens.has(at(a, y + 2)) && !houses.has(at(a, y + 2)));
	const settle = (x, y, first = false) => {
		const from = door({
			x,
			y
		});
		const home = new Set(HOUSE$1.map(([a, b]) => at(x + a, y + b)));
		const way = route(seed, closest(plots.length ? plots.map(door) : [[old.x + 4, old.y + 6]], from), from, (a, b) => bad(a, b) || houses.has(at(a, b)) || home.has(at(a, b)) || larder.has(at(a, b)) || gardens.has(at(a, b)), planks);
		if (!way) return false;
		const deck = [];
		for (let b = 0; b <= 2; b++) for (let a = -1; a <= 2; a++) {
			const [u, v] = [x + a, y + b];
			if (a === 0 || a === 1 || !bad(u, v) && !larder.has(at(u, v)) && !houses.has(at(u, v)) && !gardens.has(at(u, v)) && noise(seed, "rag", u, v) < .5) deck.push([u, v]);
		}
		const more = [...way, ...deck].map((c) => at(...c));
		if (!first && !open(more)) return false;
		const trodden = new Set(way.map((c) => at(...c)));
		const yard = deck.filter(([a, b]) => !home.has(at(a, b)) && !trodden.has(at(a, b)) && !planks.has(at(a, b)) && noise(seed, "thing", a, b) < .55 && !(b === y + 2 && a === x)).map(([a, b]) => ({
			x: a,
			y: b,
			what: GOODS$2[Math.floor(noise(seed, "good", a, b) * GOODS$2.length)]
		}));
		plots.push({
			x,
			y,
			yard
		});
		paths.push(way);
		decks.push(deck.sort((p, q) => span(p[0] - from[0], p[1] - from[1]) - span(q[0] - from[0], q[1] - from[1])));
		for (const i of more) planks.add(i);
		for (const i of home) houses.add(i);
		return true;
	};
	plots.push({
		x: old.x + 4,
		y: old.y + 4,
		yard: []
	});
	paths.push([[old.x + 4, old.y + 6]]);
	decks.push(HOUSE$1.map(([a, b]) => [old.x + 4 + a, old.y + 4 + b]));
	for (const c of decks[0]) {
		planks.add(at(...c));
		houses.add(at(...c));
	}
	const plant = () => {
		const spots = [];
		for (const [w, h] of [[3, 2], [2, 3]]) for (let y = 5; y <= 22 - h; y++) for (let x = 0; x <= 35 - w; x++) {
			let ok = true;
			for (let b = -1; b <= h && ok; b++) for (let a = -1; a <= w && ok; a++) {
				const [u, v] = [x + a, y + b];
				if (a >= 0 && b >= 0 && a < w && b < h ? bad(u, v) || planks.has(at(u, v)) || gardens.has(at(u, v)) || struck(old, u, v) : inSea(u, v) && (planks.has(at(u, v)) || gardens.has(at(u, v)) || kept.has(at(u, v)))) ok = false;
			}
			if (ok) spots.push({
				x,
				y,
				w,
				h
			});
		}
		spots.sort((p, q) => score(p) - score(q));
		function score(p) {
			return Math.min(...plots.map((o) => span(o.x - p.x, o.y - p.y))) + noise(seed, "garden", p.x, p.y) * 5;
		}
		for (const p of spots.slice(0, 12)) {
			const cells = block(p.x, p.y, p.w, p.h);
			if (!open(cells.map((c) => at(...c)))) continue;
			for (const c of cells) gardens.add(at(...c));
			fields.push({
				cells,
				canal: -1,
				reach: 0
			});
			return;
		}
	};
	while (plots.length < 21) {
		const left = [];
		for (let y = 5; y < 20; y++) for (let x = 0; x < 34; x++) if (clear(x, y) && roomy(plots, x, y, 3)) left.push({
			x,
			y
		});
		const home = plots[0];
		left.sort((a, b) => cost(a) - cost(b));
		function cost(p) {
			return Math.min(...plots.map((o) => span(o.x - p.x, o.y - p.y))) + span(home.x - p.x, (home.y - p.y) * 1.2) * .35 + noise(seed, "float", p.x, p.y) * 3.4 + (plots.some((o) => o.y === p.y && Math.abs(o.x - p.x) < 7 || o.x === p.x && Math.abs(o.y - p.y) < 7) ? 1.6 : 0);
		}
		if (!left.slice(0, plots.length < 17 ? 90 : 14).some((p) => settle(p.x, p.y))) break;
		if (plots.length % 2) plant();
	}
	while (fields.length < 9) {
		const n = fields.length;
		plant();
		if (fields.length === n) break;
	}
	const kelp = [];
	const beds = TILES.filter(([x, y]) => inSea(x, y)).sort((a, b) => noise(seed, "bed", ...a) - noise(seed, "bed", ...b));
	const free = (x, y) => inSea(x, y) && !bad(x, y) && !planks.has(at(x, y)) && !gardens.has(at(x, y)) && !kelp.some((c) => c[0] === x && c[1] === y);
	for (let n = 0, m = 0; n < beds.length && m < 5; n++) {
		const [w, h] = noise(seed, "wide", n) < .5 ? [3, 3] : [4, 2];
		const cells = block(beds[n][0], beds[n][1], w, h);
		if (!cells.every(([x, y]) => free(x, y))) continue;
		kelp.push(...cells.filter(([x, y]) => noise(seed, "kelp", x, y) < .88));
		m++;
	}
	const graves = [...isles[grave].cells].filter(([, y]) => y >= isles[grave].y - 1.2).sort((a, b) => span(a[0] + .5 - mid(grave)[0], a[1] + .5 - mid(grave)[1]) - span(b[0] + .5 - mid(grave)[0], b[1] + .5 - mid(grave)[1]));
	return {
		site,
		standing: [old],
		plots,
		paths,
		fields,
		canals: [],
		roads: [],
		lanes: [],
		graves,
		sphinx: null,
		decks,
		start,
		pot,
		store,
		kelp,
		quarry,
		isles,
		spans,
		first,
		grave
	};
}
// src/city/magma-plan.ts
/** The mouth of the mountain. */
var MOUTH$1 = [28, 4];
var GOODS$1 = [
	"T4,28",
	"=crate",
	"T8,28",
	"=sack",
	"T0,30",
	"T4,28",
	"T8,28",
	"T3,28"
];
var layMagma = remembered$1((seed, old) => `${seed}:${old.x},${old.y}`, planMagma, (p) => Math.min(17, p.plots.length) + Math.min(8, p.fields.length) + Math.min(9, p.homes.length) * .7, 27, 10);
/** Part of an oval, six degrees at a time, beginning at the bottom. Turning by a fixed step needs no sine that a browser might round its own way. */
function arc(cx, cy, rx, ry, steps, way) {
	const [c, s] = [.9945218953682733, .10452846326765347];
	let [x, y] = [0, 1];
	const out = [];
	for (let k = 0; k <= steps; k++) {
		out.push([cx + x * rx, cy + y * ry]);
		[x, y] = [x * c + way * y * s, y * c - way * x * s];
	}
	return out;
}
/** How far a point is from a line through points. */
function away(line, x, y) {
	let best = 99;
	for (let i = 0; i < line.length - 1; i++) {
		const [a, b] = line[i];
		const [u, w] = [line[i + 1][0] - a, line[i + 1][1] - b];
		const t = Math.max(0, Math.min(1, ((x - a) * u + (y - b) * w) / (u * u + w * w || 1)));
		best = Math.min(best, span(x - a - u * t, y - b - w * t));
	}
	return best;
}
function canal(line, half, from) {
	const cells = [];
	const along = [];
	let all = 0;
	for (let i = 0; i < line.length - 1; i++) all += span(line[i + 1][0] - line[i][0], line[i + 1][1] - line[i][1]);
	let gone = 0;
	for (let i = 0; i < line.length - 1; i++) {
		const [[a, b], [c, d]] = [line[i], line[i + 1]];
		const long = span(c - a, d - b);
		const n = Math.max(1, Math.ceil(long * 6));
		for (let k = 0; k < n; k++) {
			const cell = [Math.floor(a + (c - a) * k / n), Math.floor(b + (d - b) * k / n)];
			if (inside(...cell) && !cells.some((o) => o[0] === cell[0] && o[1] === cell[1])) {
				cells.push(cell);
				along.push((gone + long * k / n) / all);
			}
		}
		gone += long;
	}
	return {
		line,
		half,
		cells,
		along,
		from
	};
}
/** The same on both sides of the furnace: a square in front of it, and two rings around it. Whatever is past the edge of the map runs off it. */
function layCanals(site) {
	const cx = site.x + 4.5;
	const cy = site.y + 5.4;
	return [
		canal([[cx, site.y + 5.6], [cx, cy + 2.5]], .42, -1),
		canal([...arc(cx, cy + 3.3, 1.2, .72, 30, 1).reverse(), ...arc(cx, cy + 3.3, 1.2, .72, 30, -1).slice(1)], .36, 0),
		canal([[cx, cy + 4], [cx, 22.5]], .36, 1),
		canal(arc(cx, cy, 7.4, 6.2, 29, 1), .32, 2),
		canal(arc(cx, cy, 7.4, 6.2, 29, -1), .32, 2),
		canal(arc(cx, cy, 15.2, 8.9, 19, 1), .32, 2),
		canal(arc(cx, cy, 15.2, 8.9, 19, -1), .32, 2)
	];
}
function planMagma(seed, old) {
	const spots = [];
	for (let y = 6; y <= 7; y++) for (let x = 4; x <= 19; x++) {
		if (Math.abs(x - old.x) < 10) continue;
		spots.push({
			x,
			y,
			score: noise(seed, "furnace", x, y) * 5 - Math.abs(x + 4.5 - 17.5) * .5
		});
	}
	const spot = spots.sort((a, b) => b.score - a.score || a.x - b.x)[0];
	const site = {
		kind: "furnace",
		x: spot.x,
		y: spot.y
	};
	const canals = layCanals(site);
	const golden = Array.from({ length: 770 }, (_, i) => Math.min(...canals.map((c) => away(c.line, i % 35 + .5, Math.floor(i / 35) + .5) - c.half)));
	const stone = (x, y) => !inside(x, y) || ring(site, x, y) <= 1 || ring(old, x, y) <= 2;
	const front = [site.x + 4, site.y + 8];
	/** Everywhere that can be reached from the furnace without coming near the lava. */
	const land = (paths) => {
		const shut = /* @__PURE__ */ new Uint8Array(770);
		for (const p of paths) for (const [x, y] of p) for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) if (inside(x + a, y + b)) shut[at(x + a, y + b)] = 1;
		const seen = /* @__PURE__ */ new Uint8Array(770);
		const next = [front];
		seen[at(...front)] = 1;
		for (let n = 0; n < next.length; n++) for (const [dx, dy] of SIDES) {
			const [x, y] = [next[n][0] + dx, next[n][1] + dy];
			if (inside(x, y) && !shut[at(x, y)] && !seen[at(x, y)] && ring(site, x, y) > 0 && ring(old, x, y) > 0) {
				seen[at(x, y)] = 1;
				next.push([x, y]);
			}
		}
		return {
			seen,
			size: next.length
		};
	};
	const all = land([]).size;
	const exits = [
		...Array.from({ length: 12 }, (_, k) => [1 + k * 3, 21]),
		...[
			8,
			11,
			14,
			17,
			20
		].map((y) => [34, y]),
		...[
			7,
			17,
			20
		].map((y) => [0, y])
	];
	const byOld = [old.x + 4, old.y + 7];
	const tries = [];
	exits.forEach((to, n) => {
		for (let k = 0; k < 2; k++) {
			const path = route(seed + k * 131 + 17, MOUTH$1, to, stone, /* @__PURE__ */ new Set());
			if (!path) continue;
			const { seen, size } = land([path]);
			if (!seen[at(...byOld)] || size < all * .55) continue;
			tries.push({
				path,
				score: Math.min(30, path.length) * 1.4 + noise(seed, "river", n, k) * 9 - Math.abs(size / all - .72) * 20
			});
		}
	});
	tries.sort((a, b) => b.score - a.score);
	const rivers = tries.length ? [tries[0].path] : [[
		MOUTH$1,
		[29, 4],
		[30, 4],
		[31, 4],
		[32, 4],
		[33, 4],
		[34, 4]
	]];
	for (const t of tries.slice(1)) {
		if (rivers.length >= 3) break;
		const same = t.path.filter(([x, y]) => rivers.some((r) => r.some(([a, b]) => a === x && b === y))).length / t.path.length;
		const { seen, size } = land([...rivers, t.path]);
		if (same < .6 && size > all * .56 && seen[at(...byOld)]) rivers.push(t.path);
	}
	const town = land(rivers).seen;
	let far = null;
	for (const to of [...exits].sort((a, b) => noise(seed, "far", ...b) - noise(seed, "far", ...a))) {
		const p = route(seed + 77, MOUTH$1, to, (x, y) => stone(x, y) || [
			-1,
			0,
			1
		].some((b) => [
			-1,
			0,
			1
		].some((a) => inside(x + a, y + b) && town[at(x + a, y + b)] === 1)), /* @__PURE__ */ new Set());
		if (p && p.length > 7 && p.filter(([x, y]) => rivers[0].some(([a, b]) => a === x && b === y)).length < p.length * .45) {
			far = p;
			break;
		}
	}
	const it = new Town(seed, (x, y) => town[at(x, y)] === 1 && ring(site, x, y) > 1 && ring(old, x, y) > 1);
	const { free, take, used, plots, paths, trodden, walls: houses } = it;
	const springs = [];
	const pools = [];
	for (let y = 5; y < 20; y++) for (let x = 0; x < 33; x++) {
		let ok = true;
		for (let b = -1; b <= 2 && ok; b++) for (let a = -1; a <= 3 && ok; a++) if (a >= 0 && a < 3 && b >= 0 && b < 2 ? !free(x + a, y + b) || golden[at(x + a, y + b)] < .75 : inside(x + a, y + b) && ring(site, x + a, y + b) === 0) ok = false;
		if (ok) pools.push({
			x,
			y
		});
	}
	while (springs.length < 5) {
		const left = pools.filter((p) => springs.every((s) => span(s[0] - p.x, (s[1] - p.y) * 1.3) > 6.5));
		if (!left.length) break;
		const cost = (p) => (springs.length ? span(p.x - springs[0][0], p.y - springs[0][1]) * .35 : Math.abs(ring(old, p.x + 1, p.y) - 3) * 1.5) + noise(seed, "spring", p.x, p.y) * 4;
		const best = left.reduce((a, b) => cost(b) < cost(a) ? b : a);
		springs.push([best.x, best.y]);
		for (let b = 0; b < 2; b++) for (let a = 0; a < 3; a++) take(best.x + a, best.y + b);
	}
	const fields = [];
	const watered = [];
	for (let round = 0; round < 3; round++) springs.forEach(([sx, sy], n) => {
		if (fields.length >= 9) return;
		const ways = [];
		for (const [w, h] of [
			[3, 2],
			[2, 3],
			[3, 1]
		]) for (let y = sy - h; y <= sy + 2; y++) for (let x = sx - w; x <= sx + 3; x++) {
			if (!(x + w === sx || x === sx + 3 ? y < sy + 2 && y + h > sy : (y + h === sy || y === sy + 2) && x < sx + 3 && x + w > sx)) continue;
			let ok = true;
			for (let b = 0; b < h && ok; b++) for (let a = 0; a < w && ok; a++) if (!free(x + a, y + b) || golden[at(x + a, y + b)] < .55) ok = false;
			if (ok) ways.push({
				x,
				y,
				w,
				h
			});
		}
		if (!ways.length) return;
		const good = (p) => p.w * p.h + noise(seed, "field", p.x, p.y, p.w);
		const p = ways.reduce((a, b) => good(b) > good(a) ? b : a);
		const cells = block(p.x, p.y, p.w, p.h);
		for (const c of cells) take(...c);
		fields.push({
			cells,
			canal: -1,
			reach: 0
		});
		watered.push(n);
	});
	const order = fields.map((_, n) => n).sort((a, b) => watered[a] - watered[b] || a - b);
	const cuts = [];
	for (let x = 1; x < 34; x++) if (town[at(x, 4)] && ring(old, x, 4) > 1 && ring(site, x, 4) > 1 && !used[at(x, 4)]) cuts.push([x, 4]);
	const gate = [
		[site.x - 1, site.y + 5],
		[site.x + 9, site.y + 5],
		[site.x + 3, site.y + 6],
		[site.x + 5, site.y + 6]
	];
	let road = [];
	for (const c of cuts.sort((a, b) => Math.abs(span(a[0] - site.x - 4, a[1] - site.y) - 9) + noise(seed, "cut", a[0]) * 5 - Math.abs(span(b[0] - site.x - 4, b[1] - site.y) - 9) - noise(seed, "cut", b[0]) * 5)) {
		const r = route(seed, c, closest([gate[2], ...gate.filter(([x, y]) => inside(x, y) && town[at(x, y)])], c), (x, y) => !town[at(x, y)] || used[at(x, y)] === 1 || ring(site, x, y) === 0 || ring(old, x, y) === 0, /* @__PURE__ */ new Set());
		if (r) {
			road = r;
			break;
		}
	}
	if (!road.length) road = [[site.x + 3, site.y + 6]];
	it.tread(road);
	let pot = [front[0], front[1]];
	let store = {
		x: front[0] - 3,
		y: front[1],
		w: 2,
		h: 2
	};
	const wall = (x, y) => !town[at(x, y)] || houses.has(at(x, y)) || ring(site, x, y) === 0 || ring(old, x, y) === 0 || springs.some(([a, b]) => x >= a && x < a + 3 && y >= b && y < b + 2) || fields.some((f) => f.cells.some((c) => c[0] === x && c[1] === y));
	const fits = (x, y) => HOUSE$1.every(([a, b]) => free(x + a, y + b)) && [0, 1].every((a) => inside(x + a, y + 2) && town[at(x + a, y + 2)] === 1 && !houses.has(at(x + a, y + 2)) && (!used[at(x + a, y + 2)] || trodden.has(at(x + a, y + 2))) && ring(site, x + a, y + 2) > 0 && ring(old, x + a, y + 2) > 0);
	const settle = (c) => it.settle(c, [], wall);
	const places = () => lots((x, y) => fits(x, y) && roomy(plots, x, y, 3));
	const s0 = springs[0] ?? front;
	function first([x, y]) {
		return Math.abs(ring(old, x, y) - 4) + span(x - s0[0], y - s0[1]) * .8 + (y > 16 ? 3 : 0) + (y < 7 ? 2 : 0) + noise(seed, "first", x, y) * 2;
	}
	places().sort((a, b) => first(a) - first(b)).some(settle);
	if (plots.length) {
		const [hx, hy] = [plots[0].x, plots[0].y + 2];
		const open = (x, y) => free(x, y) || trodden.has(at(x, y)) && !(x === hx && y === hy) && !houses.has(at(x, y));
		let top = 99;
		for (let y = 5; y < 22; y++) for (let x = 0; x < 35; x++) if (free(x, y)) {
			const c = span(x - hx - 1, y - hy - 1);
			if (c < top) {
				top = c;
				pot = [x, y];
			}
		}
		take(...pot);
		top = 99;
		for (let y = 5; y < 20; y++) for (let x = 0; x < 34; x++) if (HOUSE$1.every(([a, b]) => free(x + a, y + b)) && open(x, y + 2)) {
			const c = span(x + .5 - pot[0], y - pot[1]) + (ring(old, x, y) < 4 ? 3 : 0);
			if (c < top) {
				top = c;
				store = {
					x,
					y,
					w: 2,
					h: 2
				};
			}
		}
		it.build(store.x, store.y);
	}
	while (plots.length && plots.length < 20) {
		const home = plots[0];
		const cost = ([x, y]) => Math.min(...plots.map((o) => span(o.x - x, o.y - y))) + span(home.x - x, (home.y - y) * 1.2) * .3 + noise(seed, "next", x, y) * 3.4 + (plots.some((o) => o.y === y && Math.abs(o.x - x) < 7 || o.x === x && Math.abs(o.y - y) < 7) ? 1.6 : 0);
		if (!attempt(places(), cost, 40, settle)) break;
	}
	const open = [];
	for (let y = 5; y < 21; y++) for (let x = 0; x < 35; x++) if (free(x, y) && golden[at(x, y)] > .6) open.push([x, y]);
	const home = plots.length ? [plots[0].x, plots[0].y] : front;
	const graves = it.graves(open, 14, (c, thick) => thick - Math.abs(span(c[0] - home[0], c[1] - home[1]) - 9) * .6, front);
	const buried = new Set(graves.slice(0, 9).map((c) => at(...c)));
	it.yards(GOODS$1, .34, (x, y) => buried.has(at(x, y)));
	const cx = site.x + 4.5;
	const cy = site.y + 5.4;
	const homes = [];
	const solid = (x, y) => ring(site, x, y) === 0 || springs.some(([a, b]) => x > a - 2 && x < a + 3 && y > b - 2 && y < b + 2) || fields.some((f) => f.cells.some(([a, b]) => a > x - 1 && a < x + 2 && b > y - 1 && b < y + 2)) || graves.slice(0, 9).some(([a, b]) => a > x - 1 && a < x + 2 && b > y - 1 && b < y + 2);
	const stands = ([x, y]) => x >= .05 && x + 2 <= 34.95 && y >= 4.1 && y + 2.6 <= 22 && !solid(x, y) && !solid(x + 1, y + 1) && !solid(x + 1, y) && !solid(x, y + 1) && !solid(x, y + 2) && canals.every((c) => [
		[0, .7],
		[1, .4],
		[2, .7],
		[0, 2.1],
		[1, 2.2],
		[2, 2.1],
		[1, 1.2]
	].every(([a, b]) => away(c.line, x + a, y + b) > c.half + .45)) && homes.every((h) => Math.abs(h[0] - x) > 2.9 || Math.abs(h[1] - y) > 2.6);
	const wants = [
		[-5.1, 5.7],
		[-10.3, 2.1],
		[-10.8, -5.8],
		[-12.1, -1.8],
		[-17.3, 2.6],
		[-16.3, -7.8],
		[-19.5, -3],
		[-12.6, 6.6],
		[-8.6, 4.6],
		[-21.5, 1.4],
		[-19.8, 6.4],
		[-9.4, -2.4],
		[-14.6, 1.6],
		[-7.2, 7.4],
		[-24.4, -5],
		[-24.8, 3.6]
	];
	for (const pass of [
		0,
		1,
		2
	]) for (const [dx, dy] of wants) {
		if (homes.length >= 14) break;
		const [a, b] = [[cx + dx, cy + dy], [cx - dx - 2, cy + dy]];
		if (pass === 0) {
			if (stands(a) && stands(b)) homes.push(a, b);
		} else for (const s of pass === 1 ? [a, b] : [
			[a[0] + .9, a[1] + .7],
			[b[0] - .9, b[1] + .7],
			[a[0] - .9, a[1] - .7],
			[b[0] + .9, b[1] - .7]
		]) if (homes.length < 12 && stands(s)) homes.push(s);
	}
	for (let y = 19.35; y > 4 && homes.length < 10; y -= .45) for (let x = .2; x < 33 && homes.length < 10; x += .6) if (stands([x, y]) && homes.every((h) => span(h[0] - x, (h[1] - y) * 1.2) > 4.4)) homes.push([x, y]);
	const bridges = [];
	const lava = new Set(canals.flatMap((c) => c.cells).map((c) => at(...c)));
	const ground = (x, y) => inside(x, y) && !lava.has(at(x, y)) && ring(site, x, y) > 0 && !springs.some(([a, b]) => x >= a && x < a + 3 && y >= b && y < b + 2) && !homes.some(([a, b]) => x + .5 > a && x + .5 < a + 2 && y + .5 > b + .2 && y + .5 < b + 2);
	const over = (n, share) => {
		let best = -1;
		let flat = true;
		let top = .16;
		canals[n].cells.forEach(([x, y], k) => {
			const far = Math.abs(canals[n].along[k] - share);
			if (far >= top) return;
			for (const f of [true, false]) if (f ? ground(x - 1, y) && ground(x + 1, y) : ground(x, y - 1) && ground(x, y + 1)) {
				best = k;
				flat = f;
				top = far;
				break;
			}
		});
		if (best >= 0) bridges.push({
			canal: n,
			cells: [best],
			flat
		});
	};
	over(3, .52);
	over(4, .52);
	over(2, .42);
	for (const n of [5, 6]) {
		over(n, .3);
		over(n, .66);
	}
	const caps = [];
	const shows = [];
	for (let y = 4; y < 22; y++) for (let x = 0; x < 35; x++) {
		const i = at(x, y);
		const luck = noise(seed, "cap", i);
		const px = x + .25 + noise(seed, "cx", i) * .5;
		const py = y + .75 + noise(seed, "cy", i) * .25;
		if (ring(site, x, y) === 0 || springs.some(([a, b]) => x >= a && x < a + 3 && y >= b && y < b + 2)) continue;
		let near = 99;
		let turn = 0;
		let by = 0;
		springs.forEach(([a, b], n) => {
			const d = span(px - a - 1.5, (py - b - 1) * 1.25);
			if (d < near) {
				near = d;
				turn = d;
				by = n;
			}
		});
		if (luck < (near < 2.6 ? .5 : near < 4.5 ? .2 : near < 9 ? .075 : .03) && golden[i] > .35) caps.push({
			x: px,
			y: py,
			size: 14 + hash(seed, "size", i) % 5 * 2 + (near < 4 ? 3 : 0),
			big: noise(seed, "big", i) < .45,
			tint: hash(seed, "tint", i) % 3,
			turn: turn + noise(seed, "turn", i) * 2.5,
			by
		});
	}
	const seen = /* @__PURE__ */ new Set();
	for (let k = 0; k < 330; k++) {
		const a = noise(seed, "gx", k) * 17.5;
		const y = 4.9 + noise(seed, "gy", k) * 17;
		const d = Math.min(...canals.map((c) => away(c.line, cx - a, y) - c.half));
		if (d < .75 || d > 2.5 || a < 1.1 || a < 5 && y > site.y - .2 && y < site.y + 6.6) continue;
		const both = [[cx - a, y], [cx + a, y]];
		for (const [x, b] of both) {
			const [u, v] = [Math.floor(x), Math.floor(b)];
			if (!inside(u, v) || seen.has(at(u, v)) || springs.some(([p, q]) => x > p - .2 && x < p + 3.2 && b > q && b < q + 2.7) || fields.some((f) => f.cells.some(([p, q]) => p === u && (q === v || q === v - 1))) || homes.some(([p, q]) => x > p - .35 && x < p + 2.35 && b > q && b < q + 2.7) || graves.some(([p, q]) => p === u && q === v) || shows.some((s) => span(s.x - x, (s.y - b) * 1.4) < 1.25)) continue;
			seen.add(at(u, v));
			shows.push({
				x,
				y: b,
				size: [
					26,
					20,
					24,
					18,
					28,
					16
				][k % 6],
				big: k % 3 !== 2,
				tint: k % 3,
				turn: 2 + d + noise(seed, "later", k) * 3,
				by: -1
			});
		}
	}
	return {
		site,
		standing: [old],
		plots,
		paths,
		fields: order.map((n) => fields[n]),
		watered: order.map((n) => watered[n]),
		canals: [],
		roads: [road],
		lanes: [],
		graves,
		sphinx: null,
		pot,
		store,
		springs,
		rivers,
		far,
		quarry: [road[0]],
		homes,
		bridges,
		caps,
		shows,
		ducts: canals
	};
}
// src/city/bubble.ts
/**
* How far out a point is from the middle of one part: under 1 is inside.
* Going around by multiplying needs no sines, which browsers may round differently.
*/
function edge$1(b, l, x, y) {
	const [u, v] = [(x - l.x) / l.rx, (y - l.y) / l.ry];
	const far = span(u, v);
	if (!b.dents.length || far < 1e-6) return far;
	const [c, s] = [u / far, v / far];
	let out = 1;
	let [p, q] = [1, 0];
	let n = 0;
	for (const [many, deep, [a, w]] of b.dents) {
		for (; n < many; n++) [p, q] = [p * c - q * s, p * s + q * c];
		out += deep * (p * a + q * w);
	}
	return far / out;
}
/** The same for the whole bubble, wherever its parts have grown together. */
function rim(b, x, y, lobes = b.lobes) {
	let best = 99;
	for (const l of lobes) best = Math.min(best, edge$1(b, l, x, y));
	return best;
}
var PATTERNS = [
	"tri",
	"hex",
	"ribs",
	"swirl"
];
var direction = (...id) => {
	const [a, b] = [noise(...id, "a") - .5, noise(...id, "b") - .5];
	const far = span(a, b) || 1;
	return [a / far, b / far];
};
/** A new way to build one every time: how the panes are cut, and whether it's perfectly round, dented, or a little crooked. */
function cut(seed) {
	const pattern = PATTERNS[Math.floor(noise(seed, "panes") * PATTERNS.length)];
	const shape = noise(seed, "shape");
	return {
		pattern,
		dents: shape < .25 ? [] : shape < .6 ? [[
			2,
			.05,
			direction(seed, "d2")
		], [
			3,
			.05,
			direction(seed, "d3")
		]] : [
			[
				2,
				.05,
				direction(seed, "d2")
			],
			[
				3,
				.04,
				direction(seed, "d3")
			],
			[
				5,
				.035,
				direction(seed, "d5")
			]
		],
		rows: 6 + (noise(seed, "rows") < .5 ? 1 : 0),
		cols: {
			tri: 18,
			hex: 24,
			ribs: 20,
			swirl: 14
		}[pattern] + 2 * Math.floor(noise(seed, "cols") * 3)
	};
}
var DIES = 17;
/** How many people it takes to look after one. */
var HANDS = 6;
/** Days before they try again where one was lost. */
var FALLOW = 6;
var newPatches = (v) => planOf$3(v).sites.map((s) => ({
	life: 1,
	reach: s.size,
	planted: null,
	lost: null,
	out: false
}));
/** Is this one being looked after? */
var kept$1 = (p) => p.out && p.life > 0;
/** How far into a patch a point is, in tiles, or below 0 if it's outside all of them. */
function greened(v, x, y, wave = 0) {
	let best = -9;
	const { sites } = planOf$3(v);
	v.polluted.patches?.forEach((p, k) => {
		if (p.out && p.reach > 0) best = Math.max(best, p.reach - span(x - sites[k].x, (y - sites[k].y) * 1.35) - wave);
	});
	return best;
}
var able = (v) => living(v).filter((o) => {
	const y = years(v, o);
	return y !== "baby" && y !== "child" && !isSick(v, o);
}).length;
function send(v, from) {
	const p = v.polluted;
	const grown = from.filter((o) => years(v, o) === "grown");
	if (!p.stray && grown.length) p.stray = {
		id: grown[Math.floor(roll(v, "stray") * grown.length)].id,
		from: v.hour
	};
}
/** One hour of keeping the grass alive. */
function tend$1(v) {
	const p = v.polluted;
	const plan = planOf$3(v);
	const all = p.patches ??= newPatches(v);
	const early = v.phase === "grow" || v.phase === "build";
	const held = all.filter(kept$1).length;
	const hands = able(v);
	const care = !early || v.empty !== null ? 0 : Math.min(1, hands / Math.max(1, HANDS * held)) * (famished(v) ? .3 : 1);
	all.forEach((o, k) => {
		const s = plan.sites[k];
		const homes = v.houses.filter((h) => s.plots.includes(h.plot));
		if (!o.out) {
			if (since(v, v.hour, plan.front(s.x, s.y)) < -s.size / 2) return;
			o.out = true;
			if (!homes.some((h) => !h.worn)) {
				o.life = o.reach = 0;
				o.lost = v.hour - 120;
				return;
			}
			once(v, "patch", "They keep the grass around their homes alive", "good", `water:${k}`);
		}
		if (o.life > 0) {
			const young = o.planted !== null && v.hour < o.planted + 56;
			const luck = .75 + noise(v.seed, "soil", k, Math.floor(v.hour / 120)) * .5;
			if (!young) o.life = Math.min(1, o.life + care * .02 * luck - .011 - (raining(v) ? .034 : 0) - choking(v) * .013 - (p.wave ? .006 : 0));
			if (o.life <= 0) {
				o.life = 0;
				o.lost = v.hour;
				o.planted = null;
				if (early && v.empty === null) say(v, homes.length ? "A green patch is lost" : "The seedlings die", "sad", `lost:${k}`);
				const safe = sound(v).filter((h) => !homes.includes(h));
				const people = living(v).filter((q) => homes.some((h) => h.plot === q.home));
				if (safe.length) {
					for (const h of homes) h.worn = 1;
					people.forEach((q, n) => {
						q.home = safe[n % safe.length].plot;
					});
				}
				if (early && living(v).length > 9 && roll(v, "left") < .6) send(v, people);
			} else if (o.planted !== null && o.life > .6) {
				o.planted = null;
				say(v, "The new grass has taken root", "good", `rooted:${k}`);
			}
		} else if (early && v.empty === null && held < all.length && all.every((q) => q.planted === null) && v.hour > (o.lost ?? 0) + FALLOW * 24 && hands >= 5 * (held + 1) && progress(v) < .75 && !raining(v) && choking(v) < .1 && !p.wave && v.hour % 24 === 8) {
			o.planted = v.hour;
			o.life = .3;
			say(v, "They plant a patch of grass", "good", `plant:${k}`);
		}
		const goal = o.life <= 0 || o.planted !== null && v.hour < o.planted + 56 ? 0 : s.size * Math.min(1, .25 + o.life * 1.2);
		o.reach += Math.max(-.11, Math.min(.07, goal - o.reach));
	});
	if (early && v.hour % 24 === 9 && v.hour - v.founded > 384 && living(v).length > 12 && !p.smog && roll(v, "far") < .03) send(v, living(v));
	if (p.stray) {
		const { id, from } = p.stray;
		const who = living(v).find((q) => q.id === id);
		if (!who || !early) p.stray = null;
		else if (v.hour === from + 10) say(v, "Someone falls in the poison", "sad", "fallen");
		else if (v.hour >= from + DIES) {
			p.stray = null;
			die(v, who);
		}
	}
}
/** Can anyone live in this house: is it under the bubble, or on grass that's still green? */
function livable(v, plot) {
	const k = planOf$3(v).sites.findIndex((s) => s.plots.includes(plot));
	const o = v.polluted.patches?.[k];
	return under(v, { plot }) || k >= 0 && (!o || !o.out || o.life > .5 && o.reach > planOf$3(v).sites[k].size * .8);
}
// src/city/polluted-plan.ts
var GOODS = [
	"T4,28",
	"=crate",
	"T8,28",
	"=sack",
	"T4,28",
	"T8,28"
];
var same = (a, b) => a[0] === b[0] && a[1] === b[1];
/** Smooth noise from the same exact arithmetic as everything else here. */
function swell(id, x, y, z) {
	const [a, b] = [Math.floor(x / z), Math.floor(y / z)];
	let [u, v] = [x / z - a, y / z - b];
	u = u * u * (3 - 2 * u);
	v = v * v * (3 - 2 * v);
	return (noise(id, a, b) * (1 - u) + noise(id, a + 1, b) * u) * (1 - v) + (noise(id, a, b + 1) * (1 - u) + noise(id, a + 1, b + 1) * u) * v;
}
var layPolluted = remembered$1((seed, old) => `${seed}:${old.x},${old.y}`, planPolluted, (p) => (p.rooms.length < 2 ? -6 : 0) + (p.sites.filter((s) => s.plots.length > 1).length < 2 ? -5 : 0) + Math.min(12, p.plots.length) + Math.min(5, p.fields.length) + Math.min(4, p.rooms.length) * 3 - (p.roads[0].length < 3 ? 6 : 0), 24, 10);
var fits$1 = (l) => l.x - l.rx > .35 && l.x + l.rx < 34.65 && l.y - l.ry > 4.7 && l.y + l.ry < 21.55;
/** The first bubble stands clear of the furnace, on whichever side has room. Now and then it has two parts. */
function layMain(seed, old) {
	const how = cut(seed);
	let best = null;
	for (let k = 0; k < 260; k++) {
		const r = (id) => noise(seed, "main", id, k);
		const rx = 5.8 + r("rx") * 2.5;
		const l = {
			x: 6 + r("x") * 23,
			y: 13 + r("y") * 2.2,
			rx,
			ry: 4.2 + r("ry") * .8,
			h: rx * (.78 + noise(seed, "tall") * .12)
		};
		const lobes = [l];
		if (noise(seed, "twin") < .3) {
			const way = r("way") < .5 ? -1 : 1;
			const s = .6 + r("small") * .15;
			lobes.push({
				x: l.x + way * rx * .95,
				y: l.y + (r("dy") - .3) * 1.6,
				rx: rx * s,
				ry: l.ry * s,
				h: l.h * s
			});
		}
		if (!lobes.every(fits$1)) continue;
		const b = {
			...how,
			lobes
		};
		let clear = true;
		let size = 0;
		const far = (x, y) => lobes.every((o) => Math.abs(x + .5 - o.x) > o.rx * 1.7 || Math.abs(y + .5 - o.y) > o.ry * 1.7);
		for (let y = 4; y < 22 && clear; y++) for (let x = 0; x < 35; x++) {
			if (far(x, y)) continue;
			const q = rim(b, x + .5, y + .5);
			if (q < 1.1 && ring(old, x, y) <= 1) {
				clear = false;
				break;
			}
			if (q < .92) size++;
		}
		if (!clear) continue;
		const score = Math.min(size, 86) * .12 + r("luck") * 5 - Math.abs(l.x - 17.5) * .12;
		if (!best || score > best.score) best = {
			b,
			score
		};
	}
	if (best) return best.b;
	const left = old.x + 4.5 > 17.5;
	return {
		...how,
		dents: [],
		lobes: [{
			x: left ? 6.8 : 28.2,
			y: 14.2,
			rx: 6,
			ry: 4.6,
			h: 4.8
		}]
	};
}
/** Geysers come up all around it, somewhere different every time, and each gets a bubble that just overlaps the first. */
function layRooms(seed, b, shut) {
	const main = b.lobes;
	const all = [];
	for (let k = 0; k < 900; k++) {
		const r = (id) => noise(seed, "room", id, k);
		const rx = 3 + r("rx") * 2;
		const l = {
			x: 3.9 + r("x") * 27.2,
			y: 7 + r("y") * 12.5,
			rx,
			ry: rx * (.56 + r("ry") * .08),
			h: rx * (.72 + r("h") * .12)
		};
		if (!fits$1(l)) continue;
		const near = rim(b, l.x, l.y, main);
		if (near < 1.28 || near > 1.85) continue;
		let [over, apart, clear] = [
			0,
			0,
			true
		];
		for (let y = Math.floor(l.y - l.ry); y <= l.y + l.ry && clear; y++) for (let x = Math.floor(l.x - l.rx); x <= l.x + l.rx; x++) {
			if (!inside(x, y) || edge$1(b, l, x + .5, y + .5) >= 1.08) continue;
			if (shut(x, y)) {
				clear = false;
				break;
			}
			if (rim(b, x + .5, y + .5, main) < .95) over++;
			else apart++;
		}
		if (!clear || over < 2 || over > apart * .5 || apart < 11) continue;
		all.push({
			l,
			score: r("luck") * 3 + apart * .05
		});
	}
	const out = [];
	const most = 4 + Math.floor(noise(seed, "rooms") * 3);
	for (const { l } of all.sort((p, q) => q.score - p.score)) {
		if (out.length >= most) break;
		if (out.every((o) => span((o.x - l.x) / (o.rx + l.rx), (o.y - l.y) / (o.ry + l.ry)) > .8)) out.push(l);
	}
	return out;
}
/** Works something out once for every tile. */
function each(f) {
	const known = (/* @__PURE__ */ new Float64Array(770)).fill(-1);
	return (x, y) => {
		if (x < 0 || x >= 35 || y < 0 || y >= 22) return f(x, y);
		const i = at(x, y);
		return known[i] < 0 ? known[i] = f(x, y) : known[i];
	};
}
function planPolluted(seed, old) {
	const bubble = layMain(seed, old);
	const first = bubble.lobes.slice();
	const main = each((x, y) => rim(bubble, x + .5, y + .5, first));
	const home = first[0];
	const mouth = [old.x + 4, old.y + 6];
	const river = [
		...Array.from({ length: 12 }, (_, k) => [1 + k * 3, 21]),
		[0, 10],
		[0, 16],
		[34, 10],
		[34, 16]
	].flatMap((to) => {
		if (main(...to) < 1.3) return [];
		const path = route(seed + 5, mouth, to, (x, y) => !inside(x, y) || ring(old, x, y) === 0 || main(x, y) < 1.3, /* @__PURE__ */ new Set());
		return path && path.length < 26 ? [{
			path,
			score: noise(seed, "river", ...to) * 14 - path.length
		}] : [];
	}).sort((a, b) => b.score - a.score)[0]?.path ?? [mouth];
	const oozy = (x, y, far = 1) => river.some(([a, b]) => Math.abs(a - x) <= far && Math.abs(b - y) <= far);
	const door = Math.floor(home.x);
	let low = Math.floor(home.y);
	while (low < 20 && main(door, low + 1) < 1) low++;
	const gate = [[door, low], [door, low + 1]];
	bubble.lobes.push(...layRooms(seed, bubble, (x, y) => oozy(x, y) || y > low - 1 && Math.abs(x - door) < 3));
	const part = (n) => bubble.lobes[first.length + n];
	const whole = each((x, y) => rim(bubble, x + .5, y + .5));
	const it = new Town(seed);
	const { free, take, plots, paths, walls } = it;
	/** Every corner of a tile this far inside the first bubble. */
	const deep = (x, y, far = .93) => rim(bubble, x + .15, y + .15, first) < far && rim(bubble, x + .85, y + .15, first) < far && rim(bubble, x + .15, y + .9, first) < far && rim(bubble, x + .85, y + .9, first) < far;
	for (const [x, y] of river) for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) take(x + a, y + b);
	for (let y = 4; y < 22; y++) for (let x = 0; x < 35; x++) if (ring(old, x, y) === 0) take(x, y);
	for (const c of gate) take(...c);
	take(gate[0][0], gate[0][1] - 1);
	take(gate[1][0], gate[1][1] + 1);
	const spring = [Math.round(home.x - 1 + noise(seed, "sx") * 2), Math.round(home.y - 1.5 + noise(seed, "sy") * 1.4)];
	const pond = [spring];
	const size = 6 + Math.floor(noise(seed, "pond") * 4);
	for (let n = 0; n < 200 && pond.length < size; n++) {
		const [x, y] = pond[Math.floor(noise(seed, "from", n) * pond.length)];
		const [dx, dy] = SIDES[Math.floor(noise(seed, "way", n) * 4)];
		const c = [x + dx, y + dy];
		if (free(...c) && deep(...c, .62) && !pond.some((o) => same(o, c)) && Math.abs(c[1] - spring[1]) < 3) pond.push(c);
	}
	for (const c of pond) take(...c);
	const wet = new Set(pond.map((c) => at(...c)));
	const runs = bubble.lobes.slice(first.length).map((l, n) => {
		const to = [Math.floor(l.x + (noise(seed, "gx", n) - .5) * l.rx * .5), Math.floor(l.y + (noise(seed, "gy", n) - .3) * l.ry * .5)];
		const from = closest([...wet].map(cellOf), to);
		const own = (x, y) => rim(bubble, x + .5, y + .5, [...first, l]);
		const path = route(seed + n * 31 + 3, from, to, (x, y) => !inside(x, y) || own(x, y) > .86 || gate.some((g) => span(g[0] - x, g[1] - y) < 2.3), wet);
		if (!path) return null;
		const run = path.slice(1).filter((c) => !wet.has(at(...c)));
		for (const c of run) {
			wet.add(at(...c));
			take(...c);
		}
		return {
			spring: to,
			run
		};
	});
	for (let n = runs.length - 1; n >= 0; n--) if (!runs[n]) {
		runs.splice(n, 1);
		bubble.lobes.splice(first.length + n, 1);
	}
	const fields = [];
	const beside = (x, y) => SIDES.some(([a, b]) => pond.some((c) => c[0] === x + a && c[1] === y + b)) || runs.some((r) => r.run.some((c) => main(...c) < .9 && SIDES.some(([a, b]) => c[0] === x + a && c[1] === y + b)));
	const bed = (ok, w, h, good) => {
		let best = null;
		for (let y = 5; y <= 22 - h; y++) for (let x = 0; x <= 35 - w; x++) {
			if (!block(x, y, w, h).every((c) => free(...c) && ok(...c))) continue;
			const score = good(x, y) + noise(seed, "bed", x, y, fields.length);
			if (!best || score > best.score) best = {
				x,
				y,
				score
			};
		}
		if (!best) return;
		const { x, y } = best;
		const cells = block(x, y, w, h);
		for (const c of cells) take(...c);
		fields.push({
			cells,
			canal: -1,
			reach: 0
		});
	};
	const open = (x, y) => whole(x, y) > 1.12 && ring(old, x, y) > 1;
	for (let n = 0; n < 3; n++) bed((x, y) => deep(x, y), 3, 1, (x, y) => ([
		0,
		1,
		2
	].filter((a) => beside(x + a, y)).length ? 6 : 0) - span(x + 1 - home.x, y - home.y) * .1);
	const sites = [];
	const on = (s, x, y) => HOUSE$1.every(([a, b]) => span(x + a - s.x, (y + b - s.y) * 1.35) < s.size - .35);
	const tries = [];
	for (let k = 0; k < 260; k++) {
		const r = (id) => noise(seed, "site", id, k);
		const s = {
			x: 2.6 + r("x") * 29.8,
			y: 6.8 + r("y") * 12.6,
			size: 4.2 + r("size") * 1.2,
			plots: [],
			bed: []
		};
		let room = 0;
		for (let y = Math.max(4, Math.floor(s.y - 4)); y < Math.min(22, s.y + 4); y++) for (let x = Math.max(0, Math.floor(s.x - 6)); x < Math.min(35, s.x + 6); x++) if (free(x, y) && on(s, x, y) && open(x, y)) room++;
		if (room >= 16) tries.push({
			s,
			score: room * .4 + r("luck") * 5 - Math.max(0, span(s.x - home.x, s.y - home.y) - 11) * .3
		});
	}
	for (const { s } of tries.sort((a, b) => b.score - a.score)) if (sites.length < 3 && sites.every((o) => span(o.x - s.x, (o.y - s.y) * 1.35) > o.size + s.size + .3)) sites.push(s);
	for (const s of sites) {
		const n = fields.length;
		for (const [w, h] of [[3, 2], [3, 1]]) if (fields.length === n) bed((x, y) => open(x, y) && on(s, x, y), w, h, (x, y) => span(x + 1.5 - s.x, y + 1 - s.y) * .7);
	}
	const cuts = [];
	for (let x = 1; x < 34; x++) if (free(x, 4) && free(x, 5) && ring(old, x, 4) > 1 && whole(x, 4) > 1.15) cuts.push([x, 4]);
	let road = [];
	for (const c of cuts.sort((a, b) => noise(seed, "cut", a[0]) * 6 + Math.abs(a[0] - home.x) * .4 - noise(seed, "cut", b[0]) * 6 - Math.abs(b[0] - home.x) * .4)) {
		const r = route(seed, c, gate[1], (x, y) => !inside(x, y) || whole(x, y) < 1.06 && !same([x, y], gate[1]) || oozy(x, y, 0) || ring(old, x, y) <= 0 || fields.some((f) => f.cells.some((o) => same(o, [x, y]))), /* @__PURE__ */ new Set());
		if (r) {
			road = r;
			break;
		}
	}
	if (!road.length) road = [gate[1]];
	it.tread(road);
	const pit = road[0];
	const kiln = road.slice(Math.floor(road.length * .55)).flatMap(([x, y]) => SIDES.map(([a, b]) => [x + a, y + b])).find((c) => free(...c) && open(...c)) ?? [gate[1][0] + 1, gate[1][1]];
	take(...kiln);
	const water = new Set(wet);
	const blocked = (x, y) => !inside(x, y) || walls.has(at(x, y)) || water.has(at(x, y)) || ring(old, x, y) === 0 || oozy(x, y, 0) || fields.some((f) => f.cells.some((c) => c[0] === x && c[1] === y)) || same([x, y], kiln);
	/** The wall can only be passed at the door, from the day the first path is trodden. */
	const divide = (x, y) => {
		const q = main(x, y);
		return q > .95 && q < 1.12 && !same([x, y], gate[0]) && !same([x, y], gate[1]);
	};
	const settle = (c) => it.settle(c, plots.length ? [] : [gate[1]], (a, b) => blocked(a, b) && !(water.has(at(a, b)) && !pond.some((o) => same(o, [a, b]))) || divide(a, b));
	const places = (ok, gap) => lots((x, y) => HOUSE$1.every(([a, b]) => free(x + a, y + b) && ok(x + a, y + b)) && !walls.has(at(x, y + 2)) && !walls.has(at(x + 1, y + 2)) && !blocked(x, y + 2) && ok(x, y + 2) && roomy(plots, x, y, gap, gap > 2));
	const build = (most, ok, gap, cost) => {
		while (plots.length < most && attempt(places(ok, gap), (c) => cost(...c), 30, settle));
	};
	const luck = (x, y) => noise(seed, "next", x, y, plots.length) * 3.4;
	for (const s of sites) {
		const had = plots.length;
		build(had + 4, (x, y) => open(x, y) && on(s, x, y), 2, (x, y) => span(x - gate[1][0], y - gate[1][1]) * .3 + luck(x, y));
		for (let n = had; n < plots.length; n++) s.plots.push(n);
	}
	if (!plots.length) build(5, open, 3, (x, y) => (plots.length ? Math.min(...plots.map((o) => span(o.x - x, o.y - y))) : Math.abs(main(x, y) - 1.5) * 9) + span(x - home.x, (y - home.y) * 1.2) * .3 + luck(x, y) + (y > 17 ? 2 : 0));
	const outside = plots.length;
	build(outside + 9, (x, y) => deep(x, y, .95), 2, (x, y) => span(x - home.x, (y - home.y) * 1.4) * .35 + luck(x, y) * .6);
	if (!plots.length) build(1, () => true, 3, luck);
	let pot = gate[0];
	let store = {
		x: gate[0][0],
		y: gate[0][1] - 2,
		w: 2,
		h: 2
	};
	const spots = [];
	for (let y = 4; y < 22; y++) for (let x = 0; x < 35; x++) if (free(x, y) && deep(x, y)) spots.push([x, y]);
	const middle = [gate[0][0], gate[0][1] - 2];
	const yards = spots.filter(([x, y]) => HOUSE$1.every(([a, b]) => free(x + a, y + b) && deep(x + a, y + b)) && !walls.has(at(x, y + 2)) && inside(x, y + 2) && !water.has(at(x, y + 2)));
	if (yards.length) {
		const [x, y] = closest(yards, middle);
		store = {
			x,
			y,
			w: 2,
			h: 2
		};
	}
	it.build(store.x, store.y);
	const rest = spots.filter((c) => free(...c));
	if (rest.length) pot = closest(rest, [store.x, store.y + 2]);
	take(...pot);
	const lawn = [];
	for (let y = 5; y < 21; y++) for (let x = 0; x < 35; x++) if (free(x, y) && open(x, y)) lawn.push([x, y]);
	const village = plots.length ? [plots[0].x, plots[0].y] : gate[1];
	const graves = it.graves(lawn, 14, (c, thick) => thick - Math.abs(span(c[0] - village[0], c[1] - village[1]) - 6) * .6, gate[1]);
	for (const c of graves.slice(0, 9)) take(...c);
	const rooms = runs.map((r, n) => {
		const l = part(n);
		const { spring: s, run } = r;
		const mine = (x, y) => [
			[.15, .1],
			[.85, .1],
			[.15, .9],
			[.85, .9]
		].every(([a, b]) => edge$1(bubble, l, x + a, y + b) < .93) && main(x, y) > .98 && !water.has(at(x, y));
		const taken = /* @__PURE__ */ new Set();
		const homes = [];
		const order = TILES.filter(([x, y]) => HOUSE$1.every(([a, b]) => mine(x + a, y + b)) && !water.has(at(x, y + 2)) && edge$1(bubble, l, x + .5, y + 2.4) < .97).sort((a, b) => noise(seed, "home", n, ...a) - noise(seed, "home", n, ...b));
		for (const [x, y] of order) if (homes.length < 2 && homes.every((h) => Math.abs(h[0] - x) > 2 || Math.abs(h[1] - y) > 2)) {
			homes.push([x, y]);
			for (let b = 0; b < 3; b++) for (let a = 0; a < 2; a++) taken.add(at(x + a, y + b));
		}
		const beds = TILES.filter(([x, y]) => [0, 1].every((a) => mine(x + a, y) && !taken.has(at(x + a, y)))).sort((a, b) => span(a[0] - s[0], a[1] - s[1]) - span(b[0] - s[0], b[1] - s[1]) || a[0] - b[0]);
		return {
			spring: s,
			run,
			homes,
			bed: beds.length ? [beds[0], [beds[0][0] + 1, beds[0][1]]] : []
		};
	});
	for (const s of sites) s.bed = TILES.filter(([x, y]) => free(x, y) && on(s, x, y)).sort((a, b) => span(a[0] + .5 - s.x, a[1] + .5 - s.y) - span(b[0] + .5 - s.x, b[1] + .5 - s.y)).slice(0, 5);
	it.yards(GOODS, .22, divide);
	const growth = [];
	for (let y = 4; y < 22; y++) for (let x = 0; x < 35; x++) {
		if (!free(x, y) || ring(old, x, y) <= 0) continue;
		const [px, py] = [x + .3 + noise(seed, "px", x, y) * .4, y + .8 + noise(seed, "py", x, y) * .2];
		const q = main(x, y);
		if (Math.abs(q - 1) < .1) continue;
		const wild = q > 1;
		const chance = wild ? swell(`wood${seed}`, x, y, 3.6) > .56 ? .66 : .1 : .24;
		if (noise(seed, "tree", x, y) > chance || growth.some((t) => span(t.x - px, (t.y - py) * 1.4) < 1.25)) continue;
		const luck = noise(seed, "big", x, y);
		growth.push({
			x: px,
			y: py,
			size: wild ? luck > .9 ? 34 : 20 + Math.floor(luck * 4) * 2 : 20,
			look: hash(seed, "look", x, y) % 4,
			bush: noise(seed, "bush", x, y) < (wild ? .3 : .4)
		});
	}
	const [fx, fy] = [old.x + 4.5, old.y + 4];
	const front = (x, y) => 60 + Math.max(0, span(x - fx, (y - fy) * 1.25) - 4) * 22 + (swell("front", x, y, 3.2) - .5) * 40;
	const arrives = (x, y) => rim(bubble, x, y, first) < 1.02 ? 1e400 : front(x, y);
	const lake = (x, y) => span((x - home.x) / 1.95, y - home.y) - 4.9 + (swell(`lake${seed}`, x, y * 1.2, 3.7) - .5) * 4.6 + (swell("shore", x, y, 2) - .5) * .9;
	return {
		site: {
			kind: "bubble",
			x: Math.max(0, Math.min(27, Math.round(home.x - 4))),
			y: Math.round(home.y - 5)
		},
		standing: [old],
		plots,
		paths,
		fields,
		canals: [],
		roads: [road],
		lanes: [],
		graves,
		sphinx: null,
		bubble,
		rooms,
		pot,
		store,
		spring,
		pond,
		gate,
		pit,
		kiln,
		river,
		outside,
		growth,
		sites,
		arrives,
		front,
		lake
	};
}
// src/city/polluted.ts
var planOf$3 = (v) => layPolluted(v.seed, v.old);
/** How many come back when the ash has blown away. */
var COME$1 = 4;
/** How many wait on their rafts when the water doesn't stop rising. */
var AFLOAT = 14;
/** Days from the last geyser to the end: long enough to watch a lake go down, or a sea come up. */
var SETTLES = {
	green: 15,
	water: 5
};
/** The age begins in a green valley, with the old furnace still smoking in it. */
function newPolluted(from) {
	const old = { ...from.site };
	const hour = 24 + from.hour % 24;
	const v = blank(from.seed, layPolluted(from.seed, old), hour);
	v.born = from.born;
	v.old = old;
	v.standing = [old];
	v.fallen = .08;
	v.founded = hour;
	v.polluted = {
		rain: null,
		nextRain: hour + 216,
		roofs: [],
		smog: null,
		storm: null,
		wave: null,
		flows: [],
		gush: [],
		hole: null,
		wakes: [],
		jet: 0,
		washed: 0,
		sunk: 9,
		drains: null,
		left: []
	};
	v.polluted.patches = newPatches(v);
	for (let n = 0; n < COME$1; n++) arrive(v);
	v.nextEvent = hour + Math.round((6 + noise(v.seed, "early") * 1.4) * 24);
	say(v, "Four people come to the green valley", "good", "shelter");
	return v;
}
/** How far the green around a clean geyser reaches at any time, in tiles, and how far gone it is, from 0 to 1. */
function green$1(g, hour) {
	const age = hour - g.from;
	const stays = Math.max(12, 34 + g.size * 6 - (g.rained ?? 0) * 3);
	if (age < 0 || age > stays + 70) return {
		reach: 0,
		wilt: 0
	};
	return {
		reach: g.size * Math.min(1, age / 12) * (age < stays ? 1 : 1 - (age - stays) / 70),
		wilt: Math.max(0, Math.min(1, (age - stays * .5) / (stays * .5 + 45)))
	};
}
/** How many tiles ago the front of it went by, or if it's below 0, how many it still has to go. */
var since = (v, hour, front) => (hour + (v.polluted.eaten ?? 0) - v.founded - front) / 22;
/** Has the poison got to this point, in tiles? Over 0 it has, and the number is about how far inside the edge of it this is. */
function poison(v, x, y, hour = v.hour, arrives = planOf$3(v).arrives(x, y)) {
	const p = v.polluted;
	let far = Math.min(9, since(v, hour, arrives));
	if (far <= 0) return far;
	const plan = planOf$3(v);
	if (!p.gush.length && !p.wakes.length && !p.washed && !p.patches?.some((o) => o.out && o.reach > 0)) return far;
	const wave = (swell("lap", x, y, .8) - .5) * 1.1;
	far = Math.min(far, -greened(v, x, y, wave));
	for (const g of p.gush) {
		const { reach } = green$1(g, hour);
		if (reach > 0) far = Math.min(far, span(x - g.x - .5, (y - g.y - .5) * 1.35) - reach + wave);
	}
	p.wakes.forEach((w, k) => {
		if (v.phase !== "gold" || v.rings > w + .12) far = Math.min(far, (edge$1(plan.bubble, plan.bubble.lobes[plan.bubble.lobes.length - p.wakes.length + k], x, y) - 1.12) * 4 + wave);
	});
	if (p.washed) {
		const [l] = plan.bubble.lobes;
		far = Math.min(far, span(x - l.x, (y - l.y) * 1.5) - p.washed + wave * 2);
	}
	return far;
}
var foul = (v, [x, y]) => poison(v, x + .5, y + .5) > 0;
/** Can this field be planted? Only where all of it is green. */
var fertile = (v, n) => !v.farms[n].cells.some((c) => foul(v, c));
/** Is this house where the bubble is? */
var under = (v, h) => h.plot >= planOf$3(v).outside && rim(planOf$3(v).bubble, v.plots[h.plot].x + 1, v.plots[h.plot].y + 1) < 1;
/** Is the bubble closed? */
var sealed = (v) => progress(v) >= 1;
/** How thick the smog is outside, from 0 to 1. */
var smoggy = (v) => strength(v, v.polluted?.smog);
/** The same, for whoever has to breathe it. The finished bubble keeps it out. */
var choking = (v) => v.polluted && !sealed(v) ? smoggy(v) : 0;
var raining = (v) => !!v.polluted?.rain && v.hour >= v.polluted.rain.from && v.hour < v.polluted.rain.to;
/** Is anything going on out there that shouldn't be made worse? */
/** Hours a broken pane lets the poison in. */
var DRAFT = 30;
var foulPlay = (v) => {
	const p = v.polluted;
	return !!p && (!!p.smog || !!p.storm || !!p.wave || !!p.hole && v.hour < p.hole.hour + DRAFT || p.flows.some((f) => f.stop === null));
};
/** Open ground outside, with nobody and nothing on it. */
function wild$1(v, far) {
	const plan = planOf$3(v);
	const shut = /* @__PURE__ */ new Set([
		...v.houses.flatMap((h) => [...HOUSE$1.map(([a, b]) => at(v.plots[h.plot].x + a, v.plots[h.plot].y + b))]),
		...(v.trails ?? []).flatMap((t) => t.cells.map((c) => at(...c))),
		...v.roads.flat().map((c) => at(...c)),
		...plan.river.map((c) => at(...c)),
		...v.graves.slice(0, v.yard.length).map((c) => at(...c)),
		at(...plan.kiln),
		at(...plan.pit)
	]);
	return ([x, y]) => x >= 1 && x < 34 && y > 4 && y < 21 && !shut.has(at(x, y)) && rim(plan.bubble, x + .5, y + .5) > far && !v.standing.some((o) => ring(o, x, y) <= 1) && !v.farms.some((f) => f.cells.some((c) => c[0] === x && c[1] === y));
}
var anywhere = (v, id, k) => [Math.floor(roll(v, id, "x", k) * 35), 4 + Math.floor(roll(v, id, "y", k) * 18)];
function find(v, id, ok) {
	for (let k = 0; k < 160; k++) {
		const c = anywhere(v, id, k);
		if (ok(c)) return c;
	}
	return null;
}
/** Clean water bursts out: a little on most days, more every few days, and once or twice in an age a great deal. */
function gush(v, size) {
	const ok = wild$1(v, 1.3);
	const c = find(v, "gush", (o) => ok(o) && foul(v, o) && v.polluted.gush.every((g) => span(g.x - o[0], g.y - o[1]) > (g.size + size) * .6));
	if (!c) return false;
	v.polluted.gush.push({
		x: c[0],
		y: c[1],
		size,
		from: v.hour
	});
	if (size > 6) say(v, "A great geyser washes the land!", "good", "gush");
	else if (size > 4.2) say(v, "A clean geyser erupts", "good", "gush");
	return true;
}
/** Everything that's going on out there stops at once. */
function hush(p) {
	p.rain = p.smog = p.storm = p.wave = p.hole = null;
}
/** A pane that's about to break. Any part of the bubble will do, once it has all grown together. */
function brittle(v) {
	const { bubble, rooms } = planOf$3(v);
	const first = bubble.lobes.length - rooms.length;
	const parts = [0, ...v.phase === "gold" ? v.polluted.wakes.flatMap((w, k) => v.rings > w + 2 ? [k + 1] : []) : []];
	const part = parts[Math.floor(roll(v, "part") * parts.length)];
	const l = bubble.lobes[part ? first + part - 1 : 0];
	const side = roll(v, "side") < .5 ? -1 : 1;
	return {
		x: l.x + side * l.rx * (.28 + roll(v, "hx") * .3),
		y: l.y - l.h * (.2 + roll(v, "hy") * .25),
		low: l.y,
		part
	};
}
function shatter(v, pane) {
	v.polluted.hole = {
		...pane,
		hour: v.hour
	};
	say(v, "A pane has broken", "bad", "hole");
	const far = (h) => span(v.plots[h.plot].x - pane.x, v.plots[h.plot].y - pane.low);
	const near = sound(v).filter((h) => under(v, h) && h.sick === void 0).sort((a, b) => far(a) - far(b));
	if (near.length) near[0].sick = v.hour + 40;
}
var FOUL = {
	rain(v) {
		v.polluted.rain = {
			from: v.hour,
			peak: v.hour + 2,
			to: v.hour + 7 + Math.floor(roll(v, "wet") * 5),
			deadly: false
		};
		say(v, "Acid rain", "bad", "rain");
	},
	smog(v) {
		const deadly = living(v).length < 14 && !v.again && noise(v.seed, "choke") < .33;
		v.polluted.smog = {
			from: v.hour,
			peak: v.hour + 22,
			to: v.hour + 22 + 44,
			deadly
		};
		say(v, "Smog rolls in", "bad", "smog");
	},
	thunder(v) {
		const ok = wild$1(v, 1.15);
		const bolts = [];
		for (let k = 0; k < 4; k++) {
			const c = find(v, `bolt${k}`, ok);
			if (c) bolts.push({
				i: at(...c),
				hour: v.hour + 5 + k * 3
			});
		}
		const homes = sound(v).filter((h) => h.burning === void 0 && !(sealed(v) && under(v, h)));
		if (v.phase !== "gold" && homes.length > 4 && bolts.length > 2 && roll(v, "roof") < .45) {
			const h = homes[Math.floor(roll(v, "which") * homes.length)];
			bolts[2] = {
				...bolts[2],
				plot: h.plot,
				i: at(v.plots[h.plot].x, v.plots[h.plot].y)
			};
		}
		if (v.phase === "gold" && bolts.length > 2) {
			const pane = brittle(v);
			bolts[2] = {
				...bolts[2],
				pane,
				i: at(Math.floor(pane.x), Math.floor(pane.low))
			};
		}
		v.polluted.storm = {
			from: v.hour,
			to: v.hour + 19,
			bolts
		};
		say(v, "A thunderstorm", "bad", "dark");
	},
	wave(v) {
		v.polluted.wave = {
			from: v.hour,
			to: v.hour + 34,
			way: roll(v, "side") < .5 ? 1 : -1
		};
		say(v, "A wave of poison!", "bad", "wave");
	},
	lava(v) {
		const ok = wild$1(v, 1.25);
		const from = find(v, "vent", (c) => ok(c) && c[1] < 10);
		const to = from && [
			[0, 20],
			[34, 20],
			[Math.floor(roll(v, "out") * 35), 21],
			[0, 12],
			[34, 12]
		].map((c) => route(v.seed + v.hour, from, c, (x, y) => !ok([Math.max(1, Math.min(33, x)), Math.max(5, Math.min(20, y))]), /* @__PURE__ */ new Set())).find((c) => c && c.length > 5);
		if (!to) {
			FOUL.thunder(v);
			return;
		}
		pour(v.polluted.flows, v.hour, "burst", to.slice(0, 20), 2.5);
		say(v, "Magma breaks through", "bad", "lava");
	},
	pane(v) {
		shatter(v, brittle(v));
	}
};
/** One hour out there. It goes on in golden times too, but then there's glass between it and everyone. */
function weather(v) {
	const p = v.polluted;
	const age = v.hour - v.founded;
	const here = v.empty === null;
	if (age === 62) once(v, "spill", "Poison leaks from the old furnace", "bad", "poison");
	tend$1(v);
	v.farms.forEach((f, n) => {
		if (f.opened !== null && !f.weeds && !fertile(v, n)) {
			f.weeds = true;
			if (here) once(v, "spoiled", "Poison gets into the fields", "sad");
		}
	});
	if (age === 408 && here) say(v, "A deer with two heads", "bad", "deer");
	if (!p.rain && v.hour >= p.nextRain && !v.cold && !p.storm && !p.wave && !p.smog) FOUL.rain(v);
	const wet = raining(v);
	p.burnt = Math.max(0, Math.min(1, (p.burnt ?? 0) + (wet ? .2 : -.04)));
	if (wet) {
		p.eaten = (p.eaten ?? 0) + 2.5;
		for (const g of p.gush) g.rained = (g.rained ?? 0) + 1;
	}
	if (p.burnt > .5 && !sealed(v)) once(v, "burnt", "The rain burns the grass brown", "bad", "burnt");
	if (age === 528 && here) say(v, "They scrub the poison off", "good", "scrub");
	if (p.rain && v.hour >= p.rain.to) {
		p.nextRain = v.hour + 40 + Math.floor(roll(v, "dry") * 34);
		p.rain = null;
		const homes = sound(v).filter((h) => h.burning === void 0 && !(sealed(v) && under(v, h)));
		if (homes.length > 1 && roll(v, "eats") < .3 && v.phase !== "gold") {
			const h = homes[Math.floor(roll(v, "roof") * homes.length)];
			p.roofs = [...p.roofs.filter((o) => v.hour - o.hour < 72), {
				plot: h.plot,
				hour: v.hour
			}];
			say(v, "The rain eats through a roof", "bad", `roof:${h.plot}`);
		}
	}
	if (v.hour % 24 === 9 && age > 336) {
		const luck = noise(v.seed, "today", Math.floor(age / 24));
		if (luck < .45) gush(v, 1.9 + luck * 1.6);
		else if (luck < .6) gush(v, 3.4 + (luck - .45) * 11);
		else if (luck > .984) gush(v, 7.2 + (luck - .984) * 90);
	}
	p.gush = p.gush.filter((g) => green$1(g, v.hour).reach > 0 || v.hour - g.from < 5);
	if (p.smog && v.hour >= p.smog.to) {
		if (here) say(v, "The smog blows away", "good");
		p.smog = null;
	}
	if (p.storm) {
		for (const o of p.storm.bolts) if (o.hour === v.hour) {
			once(v, `bolt${p.storm.from}`, "Lightning strikes", "bad", "bolt");
			if (o.pane) shatter(v, o.pane);
			const h = o.plot === void 0 ? void 0 : v.houses.find((q) => q.plot === o.plot && q.burning === void 0);
			if (h && here) {
				kindle(v, h);
				say(v, "A house is on fire!", "bad");
			}
		}
		if (v.hour >= p.storm.to) p.storm = null;
	}
	if (p.wave) {
		if (v.hour === p.wave.from + 14 && v.phase !== "gold") {
			const { way } = p.wave;
			const h = sound(v).filter((h) => h.plot && !under(v, h) && h.burning === void 0).sort((a, b) => way * (v.plots[a.plot].x - v.plots[b.plot].x))[0];
			if (h && v.houses.length > 6 && roll(v, "takes") < .6) {
				carryOff(v, h);
				say(v, "The wave takes a house", "sad");
			}
		}
		if (v.hour >= p.wave.to) {
			if (here) say(v, "The wave drains away", "good");
			p.wave = null;
		}
	}
	for (const f of p.flows) if (f.stop === null && v.hour >= f.from + f.cells.length * f.pace + 30) {
		f.stop = v.hour;
		if (here) say(v, "The magma turns to stone", "good");
	}
	p.flows = p.flows.filter((f) => !spent(v, f));
	if (p.hole && here && v.hour === p.hole.hour + DRAFT) say(v, "They seal it with new glass", "good", `mended:${p.hole.hour}`);
}
/** Everyone moves in under the glass, and it's decided when each geyser is opened. */
function moveIn(v) {
	const p = v.polluted;
	hush(p);
	p.nextRain = v.hour + 30;
	for (const f of p.flows) f.stop ??= v.hour;
	const inside = v.houses.filter((h) => under(v, h));
	if (inside.length) {
		for (const h of v.houses) if (!inside.includes(h)) h.worn = 1;
		living(v).forEach((o, k) => {
			if (!inside.some((h) => h.plot === o.home)) o.home = inside[k % inside.length].plot;
		});
	}
	const { rooms } = planOf$3(v);
	p.wakes = rooms.map((_, k) => .35 + k * Math.min(2.4, 6.9 / Math.max(1, rooms.length)));
}
/** One hour of it. */
function flourish(v, part) {
	const p = v.polluted;
	v.rings = part;
	weather(v);
	if (part > .12) once(v, "inside", "Clean air at last", "gold", "inside");
	const [first, second] = p.wakes;
	if (part > first) once(v, "wake", "They open a geyser", "gold", "open:0");
	if (part > first + .4) once(v, "around", "They build a bubble around it", "gold", "wall:0");
	if (part > first + 1) once(v, "join", "Two bubbles become one", "gold", "joined:0");
	if (part > (second ?? 2.6)) once(v, "again", second === void 0 ? "A stream runs to the new spring" : "Another geyser opens", "gold", second === void 0 ? "joined:0" : "open:1");
	if (part > 8.8) once(v, "golden", "Paradise under glass", "gold", "joined:all");
	if (part > 9.4) once(v, "lamps", "Lanterns in the garden", "gold", "lamps");
	if (part > 13.3) once(v, "rumble", "The ground trembles", "bad");
	for (const h of v.houses) if (h.worn === 1 && part > 3 + noise(v.seed, "rots", h.plot) * 5) h.worn = 2;
}
/** It's decided as the glass breaks whether the water will drain away, and how far. */
function burst(v) {
	const p = v.polluted;
	hush(p);
	p.gush = [];
	for (const f of p.flows) f.stop ??= v.hour;
	p.drains = noise(v.seed, "drowns") < 1 / 3 ? null : 1.3 + noise(v.seed, "drains") * 3.2;
}
/** One hour of the geyser, `f` of the way through. */
function erupt(v, f) {
	const p = v.polluted;
	p.jet = f < .1 ? 0 : f < .72 ? 1 : 1 - (f - .72) / .28 * .7;
	p.washed = Math.max(0, (f - .14) / .6) * 36;
	p.burnt = 0;
	p.sunk = f < .4 ? 9 : 5.5 * (1 - (f - .4) / .6);
	if (f > .1) once(v, "burst", "A giant geyser breaks the glass!", "water", "burst");
	if (f > .42) once(v, "washes", "It washes the poison away", "good");
	if (f > .7) once(v, "greener", "The land is green again", "good", "washed");
}
/** The lake goes down as far as it's going to, or it doesn't. */
function settle$1(v, days) {
	const p = v.polluted;
	p.jet = Math.max(p.drains === null ? .3 : 0, .3 - days * .05);
	p.washed = 99;
	if (p.drains === null) {
		const q = Math.max(0, days - .8) / 3.6;
		p.sunk = -q * q * 17;
		if (days > .4) once(v, "rises", "The water keeps rising", "water");
		if (days > 1) once(v, "rafts", "They lash rafts together", "good", "raft");
		if (days > .8) once(v, "leave", "Many leave for the hills", "sad", "leave");
		setOut(v, p, days, AFLOAT);
		return;
	}
	const q = Math.max(0, Math.min(1, (days - .8) / 9));
	p.sunk = p.drains * q * q * (3 - 2 * q);
	if (days > 2) once(v, "sinks", "The lake is sinking", "water");
	if (days > 6 && v.farms.length > planOf$3(v).fields.length) once(v, "rich", "Rich ground where the lake was", "good", "rich");
	if (days > SETTLES.green - 3.9) {
		once(v, "leave", "They set out for new valleys", "good", "leave");
		setOut(v, p, days - SETTLES.green + 4, 0);
	}
}
/** Three tiles side by side where the lake was, for somebody to plant. */
function newBed(v) {
	const plan = planOf$3(v);
	const taken = new Set([
		...v.farms.flatMap((f) => f.cells),
		...v.houses.flatMap((h) => {
			const { x, y } = v.plots[h.plot];
			return [
				...HOUSE$1,
				[0, 2],
				[1, 2]
			].map(([a, b]) => [x + a, y + b]);
		}),
		...plan.gate,
		plan.pot,
		...HOUSE$1.map(([a, b]) => [plan.store.x + a, plan.store.y + b])
	].map((c) => at(...c)));
	const good = ([x, y]) => x >= 0 && x < 35 && y > 4 && y < 21 && !taken.has(at(x, y)) && plan.lake(x + .5, y + .5) < -.3 && plan.lake(x + .5, y + .5) + v.polluted.sunk > .5 && Math.abs(rim(plan.bubble, x + .5, y + .5) - 1) > .12;
	for (let k = 0; k < 120; k++) {
		const [x, y] = anywhere(v, "bed", k);
		const cells = [
			[x, y],
			[x + 1, y],
			[x + 2, y]
		];
		if (cells.every(good)) return cells;
	}
	return null;
}
// src/city/hearth.ts
/** Ground nobody has plans for. */
function spare$1(v, yards = true) {
	const used = /* @__PURE__ */ new Uint8Array(770);
	const take = (x, y) => {
		if (inside(x, y)) used[at(x, y)] = 1;
	};
	for (const p of v.plots) {
		if (p === v.plots[v.green ?? -1]) continue;
		for (const [a, b] of HOUSE$1) take(p.x + a, p.y + b);
		if (yards) for (const o of p.yard) take(o.x, o.y);
	}
	for (const c of [
		...v.farms.flatMap((f) => f.cells),
		...v.canals.flat(),
		...v.roads.flat(),
		...v.lanes,
		...v.graves
	]) take(...c);
	for (let i = 0; i < 770; i++) {
		const [x, y] = [i % 35, Math.floor(i / 35)];
		if (!inside(x, y) || inLake(x, y) || ring(v.site, x, y) === 0 || v.standing.some((o) => ring(o, x, y) === 0)) used[i] = 1;
	}
	return used;
}
/**
* On the first map, the pot and the store are fitted in around the houses that
* will come. It's decided once, when the valley begins. Every other age has
* them in its plan.
*/
function layHearth(v) {
	const [x0, y0] = door(v.plots[0]);
	const want = [Math.min(32, x0 + 1), Math.min(19, y0 + 1)];
	const used = spare$1(v, false);
	let pot = want;
	let top = 1e400;
	for (let y = 5; y < 20; y++) for (let x = 0; x < 33; x++) {
		if (block(x, y - 1, 2, 2).some((c) => used[at(...c)])) continue;
		const far = span(x - want[0], y - want[1]);
		if (far < top) {
			top = far;
			pot = [x, y];
		}
	}
	const [px, py] = pot;
	for (const c of [
		...block(px, py - 1, 2, 2),
		...v.paths[0],
		...v.paths[1] ?? [],
		[x0, y0]
	]) used[at(...c)] = 1;
	if (v.wood?.pile) for (const a of [0, 1]) used[at(...v.wood.pile) + a] = 1;
	const danger = new Set((v.standing[0] ? rubbleOf(v.standing[0], v.way, v.site) : v.rubble).map((c) => at(...c)));
	let store = {
		x: Math.min(33, px + 2),
		y: py,
		w: 2,
		h: 1
	};
	top = 1e400;
	for (const [w, h, cost] of [
		[
			3,
			2,
			0
		],
		[
			2,
			2,
			1.2
		],
		[
			3,
			1,
			1.8
		],
		[
			2,
			1,
			3
		]
	]) for (let y = 4; y < 22 - h; y++) for (let x = 0; x <= 35 - w; x++) {
		const cells = block(x, y, w, h).map((c) => at(...c));
		if (cells.some((i) => used[i])) continue;
		const far = cost + span(x + w / 2 - .5 - px, y + h / 2 - .5 - py) + (cells.some((i) => danger.has(i)) ? 40 : 0) + (ring(v.site, x + 1, y) < 3 ? 2 : 0);
		if (far < top) {
			top = far;
			store = {
				x,
				y,
				w,
				h
			};
		}
	}
	return {
		pot,
		store
	};
}
var HOUSE = [
	[0, 0],
	[1, 0],
	[0, 1],
	[1, 1],
	[0, 2],
	[1, 2]
];
/** Woods in the first age: in clumps, and on nobody's plans. Only some of them outlast the sand. */
var clump = (v, i) => noise(v.seed, "wood", i % 35 >> 2, Math.floor(i / 35) >> 1) < .6 && noise("tree", i) < .5;
var hardy = (i) => noise("tree", i) < .4;
function plant(v) {
	const shut = /* @__PURE__ */ new Uint8Array(770);
	const take = (x, y) => {
		if (inside(x, y)) shut[at(x, y)] = 1;
	};
	for (const p of v.plots) {
		for (const [a, b] of HOUSE) take(p.x + a, p.y + b);
		for (const o of p.yard) take(o.x, o.y);
	}
	for (const c of [
		...v.farms.flatMap((f) => f.cells),
		...v.canals.flat(),
		...v.roads.flat(),
		...v.lanes,
		...v.graves,
		...v.paths.flat()
	]) take(...c);
	const plan = v.sea ? null : planFor(v);
	if (plan) {
		take(...plan.pot);
		for (const [a, b] of HOUSE) take(plan.store.x + a, plan.store.y + b);
	}
	if (v.sphinx) take(...v.sphinx);
	if (v.magma) for (const [x, y] of planOf$2(v).springs) for (let b = -1; b < 3; b++) for (let a = -1; a < 4; a++) take(x + a, y + b);
	if (v.polluted) {
		const o = planOf$3(v);
		for (const c of [
			...o.pond,
			o.pit,
			o.kiln,
			...o.gate,
			...o.river
		]) take(...c);
	}
	const free = (i) => {
		const [x, y] = [i % 35, Math.floor(i / 35)];
		return i >= 140 && !shut[i] && !inLake(x, y) && (v.polluted || ring(v.site, x, y) > 0) && !v.standing.some((o) => ring(o, x, y) === 0);
	};
	const trees = [];
	if (v.polluted || v.wild) for (const g of (v.polluted ? planOf$3(v) : planOf(v)).growth) {
		const i = at(Math.floor(g.x), Math.min(21, Math.floor(g.y)));
		if (!g.bush && free(i)) trees.push(i);
	}
	else if (v.magma) {
		for (let i = 140; i < 770; i++) if (free(i) && noise(v.seed, "grove", i % 35 >> 2, Math.floor(i / 35) >> 1) < .62 && noise(v.seed, "stalk", i) < .62 && !trees.some((j) => j === i - 1 || j === i - 35)) trees.push(i);
	} else if (!v.sea) {
		for (let i = 140; i < 770; i++) if (free(i) && clump(v, i) && shore(i % 35, Math.floor(i / 35)) > 1.25) trees.push(i);
	}
	const near = plan ? plan.pot : door(v.plots[v.green ?? 0]);
	let pile = null;
	let top = 1e400;
	for (let i = 140; i < 735; i++) {
		const [x, y] = [i % 35, Math.floor(i / 35)];
		if (v.sea || x > 33 || !free(i) || !free(i + 1) || Math.abs(x - near[0]) < 2 && Math.abs(y - near[1]) < 2) continue;
		const far = span(x + .5 - near[0], (y - near[1]) * 1.2) + (v.polluted && poison(v, x, y) > -1.5 ? 9 : 0) + (v.standing.some((o) => ring(o, x, y) < 5) ? 6 : 0);
		if (far < top) {
			top = far;
			pile = [x, y];
		}
	}
	if (v.sea) {
		const { start, decks, pot, store } = planOf$1(v);
		const own = new Set(v.plots.flatMap((p) => HOUSE.map(([a, b]) => at(p.x + a, p.y + b))).concat(HOUSE.map(([a, b]) => at(store.x + a, store.y + b)), at(...pot)));
		const deck = new Set([
			...start,
			...decks.flat(),
			...v.paths.flat()
		].map((c) => at(...c)).filter((i) => !own.has(i) && !(v.old && struck(v.old, i % 35, Math.floor(i / 35)))));
		for (const i of deck) {
			const far = span(i % 35 + .5 - pot[0], Math.floor(i / 35) - pot[1]);
			if (deck.has(i + 1) && i % 35 < 34 && far < top) {
				top = far;
				pile = [i % 35, Math.floor(i / 35)];
			}
		}
	}
	return {
		trees: trees.filter((i) => !pile || i !== at(...pile) && i !== at(...pile) + 1).map((i) => ({
			i,
			cut: null
		})),
		pile,
		felled: 0
	};
}
/** How much of this tree there is, from 0 for a stump to 1 for one that's worth cutting. */
function treeAt(v, t, hour = v.hour) {
	if (t.cut === null) return 1;
	const days = (hour - t.cut) / 24;
	return days >= 11 ? 1 : days < 4 ? 0 : .1 + (days - 4) / 7 * .89;
}
/** In the first age the sand is on its way from the start, and buries most of what isn't cut. */
var sandy$1 = (v) => !v.magma && !v.polluted && !v.wild && !v.sea;
/** This one comes down now, if it's still standing. */
function fell(v, i, lost = false) {
	const t = v.wood?.trees.find((o) => o.i === i);
	if (!t || treeAt(v, t) < .5) return;
	if (sandy$1(v) && !hardy(i)) lost = true;
	t.cut = v.hour;
	if (lost) t.lost = true;
	else {
		delete t.lost;
		v.wood.felled++;
	}
}
/** One hour of it. */
function timber(v) {
	const w = v.wood ??= plant(v);
	if (!planFor(v)) v.hearth = layHearth(v);
	if (!w.trees.length) return;
	if (sandy$1(v) && (v.arid || v.hour > 144) && w.trees.some((t) => !hardy(t.i))) w.trees = w.trees.filter((t) => hardy(t.i));
	if (v.blaze) for (const i of flames(v)) fell(v, i, true);
	if (v.magma && v.hour % 3 === 0) {
		const { hot } = lava(v);
		for (const t of w.trees) if ([
			0,
			1,
			-1,
			35,
			-35
		].some((d) => hot[t.i + d] >= 0)) {
			t.cut = v.hour;
			t.lost = true;
		}
	}
	const hour = v.hour % 24;
	const n = living(v).length;
	if (hour < 7 || hour > 17 || v.hour % 2 || !n || raging(v) || famished(v) || harsh(v) > .4 || snow(v) > .8 || atWar(v)) return;
	const sand = sandy$1(v);
	const need = 2 + Math.floor(v.houses.length * 1.3) + Math.floor((v.hour - (v.founded ?? v.hour)) / 24 * Math.min(1.2, .35 + n / 80) * (sand ? .4 : 1));
	if (w.felled >= need) return;
	let best = -1;
	let top = 1e400;
	for (const t of w.trees) {
		if (treeAt(v, t) < 1 || sand && !hardy(t.i)) continue;
		const [x, y] = [t.i % 35, Math.floor(t.i / 35)];
		const homes = v.houses.length ? v.houses.map((h) => v.plots[h.plot]) : [v.plots[0]];
		const far = Math.min(...homes.map((p) => span(p.x + .5 - x, p.y + 1 - y))) + noise(v.hour, "next", t.i) * 2.5 + (v.polluted && poison(v, x + .5, y + .5) > 0 ? 6 : 0);
		if (far < top) {
			top = far;
			best = t.i;
		}
	}
	if (best >= 0) fell(v, best);
}
// src/city/trails.ts
/** Every tile there's a path on, or a road. With `joined`, only the roads that have been led to the rest. */
function network(v, joined) {
	const out = new Set((v.trails ?? []).flatMap((t) => t.cells.map((c) => at(...c))));
	if (v.phase !== "grow") v.roads.forEach((r, n) => {
		if (!joined || joined.has(`r${n}`)) for (const c of r) out.add(at(...c));
	});
	return out;
}
/** How hard it would be to lead a path over each tile, or 0 where none can go. */
function going(v) {
	const out = /* @__PURE__ */ new Float64Array(770);
	const shut = fireproof(v);
	for (let i = 140; i < 770; i++) out[i] = shut[i] ? 0 : 1 + noise(v.seed, "way", i);
	const set = (c, cost) => {
		if (inside(...c) && out[at(...c)]) out[at(...c)] += cost;
	};
	for (const p of v.paths) for (const c of p) if (inside(...c) && out[at(...c)]) out[at(...c)] = .55;
	for (const c of v.canals) for (const [x, y] of c) if (!inLake(x, y)) out[at(x, y)] = 16;
	for (const f of v.farms) for (const c of f.cells) set(c, 12);
	for (const c of v.graves) set(c, 9);
	for (const p of v.plots) for (const o of p.yard) set([o.x, o.y], 3);
	for (const t of v.wood?.trees ?? []) if (treeAt(v, t) === 1) set([t.i % 35, Math.floor(t.i / 35)], 4);
	const o = planFor(v);
	if (o) {
		set(o.pot, 14);
		for (const c of block(o.store.x, o.store.y, o.store.w, o.store.h)) set(c, 14);
	}
	if (v.magma) for (const d of planOf$2(v).ducts) for (const c of d.cells) set(c, 6);
	if (v.polluted) {
		for (const c of planOf$3(v).river) set(c, 5);
		for (const r of planOf$3(v).rooms) {
			out[at(...r.spring)] = 0;
			for (const c of r.run) set(c, 8);
		}
	}
	for (const p of v.plots) for (const [a, b] of HOUSE$1) set([p.x + a, p.y + b], 20);
	for (const h of v.houses) for (const [a, b] of HOUSE$1) if (inside(v.plots[h.plot].x + a, v.plots[h.plot].y + b)) out[at(v.plots[h.plot].x + a, v.plots[h.plot].y + b)] = 0;
	if (!v.polluted) {
		for (let i = 140; i < 770; i++) if (ring(v.site, i % 35, Math.floor(i / 35)) === 0) out[i] = 0;
	}
	return out;
}
/** The easiest way from any of these tiles to one that's in `goal`, both ends included. */
function lead(cost, from, goal) {
	const far = (/* @__PURE__ */ new Float64Array(770)).fill(1e400);
	const back = (/* @__PURE__ */ new Int16Array(770)).fill(-1);
	const open = /* @__PURE__ */ new Set();
	for (const c of from) {
		far[at(...c)] = 0;
		open.add(at(...c));
	}
	while (open.size) {
		let i = -1;
		for (const j of open) if (i < 0 || far[j] < far[i]) i = j;
		open.delete(i);
		if (goal.has(i)) {
			const out = [];
			for (let j = i; j >= 0; j = back[j]) out.push([j % 35, Math.floor(j / 35)]);
			return out.reverse();
		}
		for (const [a, b] of SIDES) {
			const [x, y] = [i % 35 + a, Math.floor(i / 35) + b];
			if (!inside(x, y)) continue;
			const j = at(x, y);
			const step = cost[j] || (goal.has(j) ? 1 : 0);
			if (step && far[i] + step < far[j]) {
				far[j] = far[i] + step;
				back[j] = i;
				open.add(j);
			}
		}
	}
	return null;
}
/** Everything that ought to have a path to it by now, and the tiles it can start from. */
function* wanted(v, cost) {
	const beside = (cells) => {
		const own = new Set(cells.map((c) => at(...c)));
		return cells.flatMap(([x, y]) => SIDES.map(([a, b]) => [x + a, y + b])).filter((c) => inside(...c) && !own.has(at(...c)) && cost()[at(...c)] > 0);
	};
	for (const h of v.houses) yield [`h${h.plot}`, () => [door(v.plots[h.plot])]];
	for (const [n, f] of v.farms.entries()) if (f.opened !== null && !f.weeds) yield [`f${n}`, () => beside(f.cells)];
	const [o, pile] = [planFor(v), v.wood?.pile];
	if (o) yield ["store", () => beside([o.pot, ...block(o.store.x, o.store.y, o.store.w, o.store.h)])];
	if (pile) yield ["wood", () => beside([pile, [pile[0] + 1, pile[1]]])];
	if (v.yard.length) yield ["graves", () => beside(v.graves.slice(0, v.yard.length))];
	if (v.phase === "build") {
		if (v.polluted) yield ["pit", () => beside([planOf$3(v).pit])];
		for (const [n, r] of v.roads.entries()) yield [`r${n}`, () => r];
	}
	if (v.magma) {
		for (const [n, [x, y]] of planOf$2(v).springs.entries()) if (v.magma.open[n] !== null && n < 2) yield [`s${n}`, () => beside([
			[x, y + 1],
			[x + 1, y + 1],
			[x + 2, y + 1]
		])];
	}
}
/** One hour of it: at most one new path. */
function tread(v) {
	if (v.sea || !v.houses.length) return;
	v.trails ??= [];
	if (v.hour % 24 === 9) v.trails = v.trails.filter((t) => !t.shut);
	const has = new Set(v.trails.map((t) => t.to));
	let cost = null;
	for (const [to, start] of wanted(v, () => cost ??= going(v))) {
		if (has.has(to)) continue;
		const from = start();
		const goal = network(v, has);
		const cells = goal.size ? from.some((c) => goal.has(at(...c))) ? [] : lead(cost ??= going(v), from, goal) : v.paths[Number(to.slice(1))] ?? from;
		v.trails.push({
			to,
			cells: cells ?? [],
			since: v.hour,
			...cells ? {} : { shut: true }
		});
		for (const c of cells ?? []) fell(v, at(...c));
		return;
	}
}
// src/city/fort.ts
var within = (f, i) => {
	const [x, y] = [i % 35, Math.floor(i / 35)];
	return x >= f.x0 && x <= f.x1 && y >= f.y0 && y <= f.y1;
};
var forts = /* @__PURE__ */ new WeakMap();
/** The big fort, and the small one inside it to fall back to, if there's room for one. */
function fortsOf(plan) {
	let out = forts.get(plan);
	if (!out) {
		const big = lay$1(plan, [8, 19], [8, 20], null);
		out = [big, big && lay$1(plan, [7, 12], [6, 11], big)].filter((f) => !!f);
		connect(plan, out);
		out.forEach((f, k) => watchtowers(f, k ? 6.5 : 5.5));
		forts.set(plan, out);
	}
	return out;
}
function lay$1(plan, [w0, w1], [h0, h1], around) {
	const { site, heart, plots, store, pot, garden } = plan;
	const [sw, sh] = SIZE[site.kind];
	const solid = /* @__PURE__ */ new Uint8Array(770);
	const wet = /* @__PURE__ */ new Uint8Array(770);
	const inner = /* @__PURE__ */ new Uint8Array(770);
	const block = (x, y) => {
		for (const [a, b] of HOUSE$1) if (y + b < 22) solid[at(x + a, y + b)] = 1;
	};
	for (const p of plots) {
		block(p.x, p.y);
		if (p.y + 2 < 22) inner[at(p.x, p.y + 2)] = 1;
	}
	block(store.x, store.y);
	solid[at(...pot)] = 1;
	for (let y = 4; y < 22; y++) for (let x = 0; x < 35; x++) if (plan.lake(x + .5, y + .5) < 0) wet[at(x, y)] = 1;
	if (around) for (const [a, b] of [
		[0, 0],
		[1, 0],
		[-1, 0],
		[0, 1],
		[0, -1]
	]) {
		const [x, y] = [around.gate[0] + a, around.gate[1] + b];
		if (x >= 0 && x < 35 && y >= 4 && y < 22) solid[at(x, y)] = 1;
	}
	const near = Float64Array.from({ length: 770 }, (_, i) => i < 140 ? 0 : plan.reach(i % 35 + .5, Math.floor(i / 35) + .5));
	const could = [];
	/** How much of what's inside hangs together. The lake can cut a town in two. */
	const whole = ([x0, y0, x1, y1]) => {
		const left = /* @__PURE__ */ new Set();
		for (let y = Math.max(4, y0 + 1); y < Math.min(22, y1); y++) for (let x = Math.max(0, x0 + 1); x < Math.min(35, x1); x++) if (!wet[at(x, y)] && !solid[at(x, y)]) left.add(at(x, y));
		const all = left.size;
		let most = 0;
		for (const i of left) {
			const open = [i];
			left.delete(i);
			for (const k of open) for (const n of [
				k % 35 ? k - 1 : -1,
				k % 35 < 34 ? k + 1 : -1,
				k - 35,
				k + 35
			]) if (left.delete(n)) open.push(n);
			most = Math.max(most, open.length);
		}
		return all ? most / all : 0;
	};
	const inside = (x, y) => x >= 0 && x < 35 && y >= 4 && y < 22;
	const lap = (x0, y0, x1, y1, visit) => {
		for (let x = x0; x <= x1; x++) if (!visit(x, y0) || !visit(x, y1)) return false;
		for (let y = y0 + 1; y < y1; y++) if (!visit(x0, y) || !visit(x1, y)) return false;
		return true;
	};
	const [ax, ay, bx, by] = around ? [
		around.x0,
		around.y0,
		around.x1,
		around.y1
	] : [
		-1,
		3,
		35,
		22
	];
	for (let h = h0; h <= h1; h++) for (let w = w0; w <= w1; w++) for (let y0 = ay; y0 + h - 1 <= by; y0++) for (let x0 = ax; x0 + w - 1 <= bx; x0++) {
		const [x1, y1] = [x0 + w - 1, y0 + h - 1];
		if (around && w >= around.x1 - around.x0 && h >= around.y1 - around.y0) continue;
		if (x0 <= site.x + sw && x1 >= site.x - 1 && y0 <= site.y + sh && y1 >= site.y - 1) continue;
		let water = 0;
		let edge = 0;
		let logs = 0;
		let close = 99;
		if (!lap(x0, y0, x1, y1, (x, y) => {
			if (!inside(x, y)) return true;
			const i = at(x, y);
			if (solid[i]) return false;
			logs++;
			water += wet[i];
			edge += inner[i];
			close = Math.min(close, near[i]);
			return true;
		})) continue;
		const holds = (x, y) => x > x0 && x + 1 < x1 && y > y0 && y + 2 < y1;
		const homes = plots.filter((p) => holds(p.x, p.y)).length;
		if (homes < 2) continue;
		let lake = 0;
		for (let y = Math.max(4, y0); y <= Math.min(21, y1); y++) for (let x = Math.max(0, x0); x <= Math.min(34, x1); x++) lake += wet[at(x, y)];
		const score = homes * 3.4 + (holds(store.x, store.y) ? 8 : 0) + (pot[0] > x0 && pot[0] < x1 && pot[1] > y0 && pot[1] < y1 ? 8 : 0) - water * .35 - edge * 1.5 - lake * .12 - logs * (around ? .3 : .12) + Math.min(9, close) * .8;
		could.push({
			score,
			box: [
				x0,
				y0,
				x1,
				y1
			]
		});
	}
	if (!could.length) return null;
	const [x0, y0, x1, y1] = could.sort((a, b) => b.score - a.score).slice(0, 60).map((o) => ({
		...o,
		score: o.score + whole(o.box) * 26
	})).reduce((a, b) => b.score > a.score ? b : a).box;
	const ringed = [];
	for (let x = x0; x <= x1; x++) ringed.push([x, y0]);
	for (let y = y0 + 1; y <= y1; y++) ringed.push([x1, y]);
	for (let x = x1 - 1; x >= x0; x--) ringed.push([x, y1]);
	for (let y = y1 - 1; y > y0; y--) ringed.push([x0, y]);
	const dry = (x, y) => x >= 0 && x < 35 && y >= 4 && y < 22 && !wet[at(x, y)] && !solid[at(x, y)] && garden[at(x, y)] !== "O";
	const roads = new Set([...plan.paths.flat(), ...plan.roads.flat()].map((c) => at(...c)));
	const gates = ringed.filter(([x, y]) => {
		const side = x === x0 || x === x1;
		return side !== (y === y0 || y === y1) && inside(x, y) && dry(x, y) && (side ? dry(x - 1, y) && dry(x + 1, y) : dry(x, y - 1) && dry(x, y + 1));
	});
	if (!gates.length) return null;
	/** How many tiles can be walked to from here without crossing the wall. */
	const walk = (start) => {
		const seen = /* @__PURE__ */ new Set();
		if (!start) return seen;
		const open = [start];
		seen.add(at(...start));
		for (const [x, y] of open) for (const [a, b] of SIDES) {
			const [p, q] = [x + a, y + b];
			if (!dry(p, q) || seen.has(at(p, q)) || p === x0 || p === x1 || q === y0 || q === y1) continue;
			if ((p > x0 && p < x1 && q > y0 && q < y1) !== (x > x0 && x < x1 && y > y0 && y < y1)) continue;
			seen.add(at(p, q));
			open.push([p, q]);
		}
		return seen;
	};
	const sides = ([x, y]) => {
		const n = x === x0 ? [1, 0] : x === x1 ? [-1, 0] : y === y0 ? [0, 1] : [0, -1];
		return [[x + n[0], y + n[1]], [x - n[0], y - n[1]]];
	};
	const from1 = around && walk(SIDES.map(([a, b]) => [around.gate[0] + a, around.gate[1] + b]).find(([x, y]) => x > around.x0 && x < around.x1 && y > around.y0 && y < around.y1));
	const cost = (c) => {
		const [i, o] = sides(c);
		return span(c[0] - heart[0], c[1] - heart[1]) - (roads.has(at(...c)) ? 3 : 0) - walk(i).size * .6 + (from1 && !from1.has(at(...o)) ? 60 : 0);
	};
	const [gate] = gates.map((c) => [c, cost(c)]).reduce((a, b) => b[1] < a[1] ? b : a);
	const from = ringed.indexOf(gate);
	const n = ringed.length;
	const wall = [];
	for (let k = 1; k <= n >> 1; k++) for (const s of k * 2 === n ? [1] : [1, -1]) {
		const c = ringed[(from + s * k + n) % n];
		if (inside(...c) && !wet[at(...c)]) wall.push(c);
	}
	return {
		x0,
		y0,
		x1,
		y1,
		wall,
		gate,
		towers: []
	};
}
/** Ground that the walls would cut off, across a corner of the lake or between the two, gets a gap of its own. */
function connect(plan, all) {
	if (!all.length) return;
	const shut = (/* @__PURE__ */ new Uint8Array(770)).fill(1);
	for (let y = 4; y < 22; y++) for (let x = 0; x < 35; x++) if (plan.lake(x + .5, y + .5) >= 0) shut[at(x, y)] = 0;
	for (const [x, y] of [...plan.plots.map((p) => [p.x, p.y]), [plan.store.x, plan.store.y]]) for (const [a, b] of HOUSE$1) shut[at(x + a, y + b)] = 1;
	for (const f of all) for (const c of f.wall) shut[at(...c)] = 1;
	const next = (i) => [
		i % 35 ? i - 1 : -1,
		i % 35 < 34 ? i + 1 : -1,
		i - 35,
		i + 35
	].filter((n) => n >= 140 && n < 770);
	const seen = /* @__PURE__ */ new Set();
	const flood = (from) => {
		const open = [from];
		seen.add(from);
		for (const i of open) for (const n of next(i)) if (!shut[n] && !seen.has(n)) {
			seen.add(n);
			open.push(n);
		}
		return open;
	};
	flood(at(...all[0].gate));
	for (let again = true; again;) {
		again = false;
		for (const f of all) for (const c of f.wall) {
			const i = at(...c);
			if (again || !next(i).some((n) => seen.has(n))) continue;
			const other = next(i).find((n) => !shut[n] && !seen.has(n));
			if (other === void 0) continue;
			const was = new Set(seen);
			const part = flood(other);
			if (part.length < 6) {
				seen.clear();
				for (const n of was) seen.add(n);
				for (const n of part) shut[n] = 1;
				continue;
			}
			f.wall = f.wall.filter((o) => o !== c);
			shut[i] = 0;
			flood(i);
			again = true;
		}
	}
}
function watchtowers(f, gap) {
	const corner = ([x, y]) => (x === f.x0 || x === f.x1) && (y === f.y0 || y === f.y1);
	f.wall.forEach((c, k) => {
		if (k < 2 || corner(c) || f.towers.every((t) => span(f.wall[t][0] - c[0], f.wall[t][1] - c[1]) > gap)) f.towers.push(k);
	});
}
// src/city/winter.ts
/** How far from a bonfire the ground stays bare, in tiles. */
var WARM = 2.6;
/** It has to be this white before anyone lights a fire. */
var COLD = .3;
/** How long a snowfall takes to cover the ground, and how long it lies. In the sand it's gone within a day. */
var LIES$1 = {
	sand: [9, 11],
	town: [14, 34]
};
/** How much of the ground is white, from 0 to 1, whatever brought the snow. */
var cover = (v, hour = v.hour) => Math.max(snow(v, hour), frost(v, hour));
/** How warm the bonfires keep this place: above 0, no snow stays there. */
function warmth(v, x, y) {
	let best = -9;
	for (const f of v.winter?.fires ?? []) if (v.hour > f.from) best = Math.max(best, WARM - span(f.i % 35 - x, Math.floor(f.i / 35) - y));
	return best;
}
var thawed = (v, i) => warmth(v, i % 35, Math.floor(i / 35)) > 0;
/** Was this tile of a field killed by the frost since it was last sown? */
var bitten = (v, i, sown) => !!v.nipped?.some((s) => s[0] === i && s[1] >= sown);
/** Snow that comes with the year, in the ages that have no other. The green age has its own. */
function season(v) {
	if (v.cold || v.founded === null || v.empty !== null || !(v.sea || v.magma || v.polluted)) return;
	const days = (v.hour - v.founded) / 24;
	const year = Math.floor(days / 8);
	const day = days - year * 8;
	if (days < 5 || day < 5.4 || day > 6.4 || noise(v.seed, "white", year) > .85 || troubled(v) || v.groaned !== null && v.fell === null) return;
	if (v.winter && v.hour - v.winter.from < 120) return;
	flurry(v, true);
}
var begins$1 = (v) => say(v, "It begins to snow", v.cold.gentle ? "good" : "sad");
/** It snows. `gentle` is a winter to be out in, and otherwise it's a blizzard. */
function flurry(v, gentle, deadly = false, wait = false) {
	const sand = !(v.sea || v.magma || v.polluted || v.wild);
	const [rise, long] = sand ? LIES$1.sand : LIES$1.town;
	const from = sand && wait ? v.hour + (45 - v.hour % 24) % 24 : v.hour;
	const peak = from + (deadly ? 20 : rise);
	v.cold = {
		from,
		peak,
		to: peak + (deadly ? 34 : long + Math.floor(noise(v.seed, v.hour, "lies") * long * .4)),
		deadly,
		...gentle ? { gentle } : {}
	};
	if (from === v.hour) begins$1(v);
}
/** Tiles somebody has plans for, or that nothing can stand on. */
function taken(v) {
	const out = fireproof(v);
	if (v.phase === "gold" && ageOf(v) === "land") {
		for (let i = 140; i < 770; i++) if ((paved(v, i) ?? "lawn") !== "lawn") out[i] = 1;
	}
	const take = (x, y) => {
		if (x >= 0 && x < 35 && y >= 4 && y < 22) out[at(x, y)] = 1;
	};
	const block = (x, y) => {
		for (let b = 0; b < 3; b++) for (let a = 0; a < 2; a++) take(x + a, y + b);
	};
	for (const h of v.houses) {
		const p = v.plots[h.plot];
		block(p.x, p.y);
		for (const o of p.yard) take(o.x, o.y);
	}
	for (const c of (v.trails ?? []).flatMap((t) => t.cells)) take(...c);
	for (const t of v.wood?.trees ?? []) take(t.i % 35, Math.floor(t.i / 35));
	if (v.wood?.pile) for (const a of [0, 1]) take(v.wood.pile[0] + a, v.wood.pile[1]);
	for (const c of [
		...v.farms.flatMap((f) => f.cells),
		...v.canals.flat(),
		...v.roads.flat(),
		...v.lanes,
		...v.graves,
		...v.rubble
	]) take(...c);
	const plan = planFor(v);
	if (plan) {
		const { x, y, w, h } = plan.store;
		for (let b = 0; b <= h; b++) for (let a = 0; a < w; a++) take(x + a, y + b);
		take(...plan.pot);
	}
	if (v.wild) for (const f of fortsOf(planOf(v))) for (const c of f.wall) take(...c);
	for (let y = 4; y < 22; y++) {
		take(0, y);
		take(34, y);
	}
	return out;
}
var toHouse = (v, x, y) => Math.min(99, ...v.houses.map((h) => {
	const p = v.plots[h.plot];
	return span(p.x + .5 - x, p.y + .5 - y);
}));
/** Where this winter's bonfires go: one beside each field, two beside the big ones, as many as there are people to feed them. */
function kindlings(v) {
	const shut = taken(v);
	const most = Math.min(v.sea || v.magma || v.polluted || v.wild ? 7 : 2, 1 + Math.floor(living(v).length / 9));
	const out = [];
	for (const f of v.farms) {
		if (f.opened === null || f.weeds || v.hour - f.opened < 24) continue;
		for (let n = 0; n < (f.cells.length > 6 ? 2 : 1) && out.length < most; n++) {
			let best = null;
			let top = 1e400;
			for (const [cx, cy] of f.cells) for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) {
				const [x, y] = [cx + a, cy + b];
				if (x < 0 || x >= 35 || y < 4 || y >= 22 || shut[at(x, y)] || out.some((o) => span(o[0] - x, o[1] - y) < 3)) continue;
				const score = f.cells.reduce((m, c) => m + span(c[0] - x, c[1] - y), 0) / f.cells.length + Math.max(0, 2.6 - toHouse(v, x, y)) * 2 + noise(v.hour, "pyre", x, y) * .5;
				if (score < top) {
					top = score;
					best = [x, y];
				}
			}
			if (best) out.push(best);
		}
	}
	return out.map((c) => at(...c));
}
/** Open ground near the middle of town, for the tree. */
function green(v, fires) {
	if (v.houses.length < 3 || noise(v.seed, v.hour, "tree") > .85) return null;
	const shut = taken(v);
	const fort = v.wild?.fort ? fortsOf(planOf(v))[v.wild.fort.ring] : null;
	if (v.wild && v.wild.war !== null && !fort) return null;
	let best = null;
	let top = 1e400;
	for (let i = 210; i < 770; i++) {
		const [x, y] = [i % 35, Math.floor(i / 35)];
		if (fort && !within(fort, i) || shut[i] || shut[i - 35] || shut[i + 1] || shut[i - 1] || fires.some((f) => span(f % 35 - x, Math.floor(f / 35) - y) < 3.4)) continue;
		const far = v.houses.map((h) => span(v.plots[h.plot].x + .5 - x, v.plots[h.plot].y + .5 - y)).sort((a, b) => a - b);
		const score = far.slice(0, 5).reduce((a, b) => a + b, 0) / Math.min(5, far.length) + noise(v.hour, "spot", i) * 2;
		if (score < top) {
			top = score;
			best = i;
		}
	}
	return best;
}
/** One hour of it. */
function winter(v) {
	if (v.nipped?.length) v.nipped = v.nipped.filter(([, hour]) => v.hour - hour < 480);
	const deep = cover(v);
	const o = v.winter;
	if (deep < COLD) {
		if (!o) return;
		if (o.bitten) {
			for (const f of v.farms) if (f.opened !== null && !f.weeds && f.cells.some((c) => bitten(v, at(...c), f.sown))) sow(f, v.hour + 1);
		}
		v.winter = null;
		return;
	}
	if (!o) {
		if (v.empty !== null || !v.houses.length) return;
		const fires = v.cold && !v.cold.gentle && v.cold.deadly ? [] : kindlings(v);
		const brief = v.hour + (v.cold ? (v.cold.to - v.hour) * .55 : 40);
		const first = v.hour + 9 + Math.floor(noise(v.seed, v.hour, "gust") * Math.max(3, brief - v.hour - 9));
		const sparks = !fires.length || living(v).length < 20 || v.houses.length < 5 ? [] : [...noise(v.seed, v.hour, "gets away") < .8 ? [first] : [], ...noise(v.seed, v.hour, "again") < .4 ? [first + 20] : []];
		v.winter = {
			from: v.hour,
			fires: fires.map((i, k) => ({
				i,
				from: v.hour + 1 + k * 2
			})),
			tree: green(v, fires),
			sparks,
			bitten: false
		};
		if (fires.length) once(v, `pyres${v.hour}`, "Bonfires hold back the snow", "good", "bonfire");
		return;
	}
	if (v.empty !== null) {
		o.fires = [];
		o.tree = null;
		return;
	}
	if (deep > .7 && !o.bitten) {
		o.bitten = true;
		const all = v.farms.filter((f) => f.opened !== null && !f.weeds).flatMap((f) => f.cells.filter((_, k) => typeof crop(v, f, k) === "number"));
		const lost = all.filter((c) => !thawed(v, at(...c)));
		if (lost.length) {
			v.nipped = [...v.nipped ?? [], ...lost.map((c) => [at(...c), v.hour])];
			v.food = Math.max(Math.min(v.food, 2.2), v.food - lost.length / all.length * .7);
		}
	}
	const walls = !!v.wild && v.wild.war !== null && (!v.wild.fort || v.hour < v.wild.fort.since[v.wild.fort.ring] + 34 + 12);
	const quiet = v.phase === "gold" && v.hour - v.since < 192;
	if (o.sparks.includes(v.hour) && !v.blaze && o.fires.length && !walls && !quiet) {
		const near = [...o.fires].sort((a, b) => toHouse(v, a.i % 35, Math.floor(a.i / 35)) - toHouse(v, b.i % 35, Math.floor(b.i / 35)));
		ignite(v, near[Math.floor(noise(v.seed, v.hour, "which") * noise(v.seed, v.hour, "one") * near.length)].i);
	}
}
// src/city/sand.ts
/** Blocks of two pixels: this many across, and down from the foot of the mountains. */
var COLS = 280;
var ROWS = 144;
var N = COLS * ROWS;
/** Grains on each block, on average, before this much of something is hidden. */
var DEEP = 3;
/** A canal runs until there's more than this in it. */
var CLOGGED = 6;
/** Grains in the valley for each block of it, when the wind brings as much as it takes. */
var PLENTY = 2;
/** Grains a storm lets go of each hour, if they all came down. */
var FALLS = 9e3;
/** How high it has to be against a fence before it blows over. */
var BRIM = 15;
/** Hours a house is dug at, days it stays under, and hours somebody can last. */
var SIEGE = 26;
var SWALLOWED = 8;
var RESCUE = 9;
/** Which way it blows in this valley: 1 is from the left. */
var windOf = (v) => noise(v.seed, "wind") < .5 ? 1 : -1;
var blockOf = (x, y) => (y - 4) * 8 * COLS + x * 8;
var depths = /* @__PURE__ */ new WeakMap();
/** How deep it lies on each tile, on average. Worked out once after every change. */
function depthsOf(v) {
	const s = v.sand;
	if (!s) return NOTHING;
	let of = depths.get(s);
	if (of) return of;
	of = /* @__PURE__ */ new Float32Array(770);
	for (let b = 0, k = 0; b < ROWS; b++) {
		const row = ((b >> 3) + 4) * 35;
		for (let a = 0; a < COLS; a++, k++) if (s.h[k]) of[row + (a >> 3)] += s.h[k] / 64;
	}
	depths.set(s, of);
	return of;
}
var NOTHING = /* @__PURE__ */ new Float32Array(770);
/** Is this tile under so much sand that there's no telling what it was? */
var buried = (v, i) => depthsOf(v)[i] > DEEP;
/** How bad a storm is, or how much of what they need is still under what it left. */
function drifts(v) {
	if (!v.sand || !v.storm || v.hour < v.storm.from) return 0;
	if (stormy(v)) return (v.hour - v.storm.from) / (v.storm.to - v.storm.from);
	const all = tended(v);
	return all.length ? Math.min(1, all.filter((o) => buried(v, o.i)).length / all.length * 1.6) : 0;
}
/** The first tile of each canal that's full of sand. Nothing past it gets any water. */
function clogged(v, n) {
	const deep = depthsOf(v);
	const k = v.canals[n].findIndex((c, k) => k < v.dug[n] && !inLake(...c) && deep[at(...c)] > CLOGGED);
	return k < 0 ? 999 : k;
}
var parched = (v, f) => f.canal >= 0 && clogged(v, f.canal) <= f.reach;
/** Nobody builds where a house is still under. */
var sunken = (v, plot) => !!v.sand?.lost.some((o) => o.plot === plot && v.hour - o.hour < SWALLOWED * 24);
/** Quick numbers from 0 to 1, the same on every machine. */
function dice(seed) {
	let s = seed | 0;
	return () => {
		s = s + 0x6d2b79f5 | 0;
		let t = Math.imul(s ^ s >>> 15, 1 | s);
		t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
		return ((t ^ t >>> 14) >>> 0) / 4294967296;
	};
}
/** Something that changes slowly along a line, from 0 to 1. */
function sway(seed, id, x, t) {
	const [a, b] = [Math.floor(x), Math.floor(t)];
	const [u, w] = [x - a, t - b];
	const mix = (k) => noise(seed, id, a, k) * (1 - u) + noise(seed, id, a + 1, k) * u;
	return mix(b) * (1 - w) + mix(b + 1) * w;
}
var wall = new Uint8Array(N);
var FENCE = 2;
/** Whatever stands in its way, and the water it sinks in. */
function survey(v) {
	const sea = Uint8Array.from({ length: 770 }, (_, i) => inLake(i % 35, Math.floor(i / 35)) || v.phase === "gold" && /moat|pool|bridge/.test(paved(v, i) ?? "") ? 1 : 0);
	for (let i = 0; i < N; i++) water[i] = sea[tileOf(i)];
	wall.fill(0);
	const box = (x, y, w, h, kind = 1) => {
		for (let b = Math.max(0, y); b < Math.min(ROWS, y + h); b++) for (let a = Math.max(0, x); a < Math.min(COLS, x + w); a++) wall[b * COLS + a] = kind;
	};
	for (const h of v.houses) {
		const p = v.plots[h.plot];
		box(p.x * 8 + 2, (p.y - 4) * 8 + 8, 12, 7);
	}
	for (const o of [...v.standing, ...v.stones > 0 ? [v.site] : []]) {
		const [w, h] = SIZE[o.kind];
		const tree = o.kind === "tree" ? 18 : 0;
		box(o.x * 8 + tree, (o.y + h - 2 - 4) * 8, w * 8 - tree * 2, 14);
	}
	for (const f of v.sand.fences) for (const [x, y] of f.cells) box(x * 8 + 3, (y - 4) * 8, 1, 8, FENCE);
}
/** The eight blocks around one: across, down, both together, and how much less a drop counts for being farther off. */
var DX = Int32Array.of(1, 1, 0, -1, -1, -1, 0, 1);
var DY = Int32Array.of(0, 1, 1, 1, 0, -1, -1, -1);
var DI = DX.map((x, k) => x + DY[k] * COLS);
var LESS = Float64Array.of(1, .71, 1, .71, 1, .71, 1, .71);
/** The grains while they're being moved. */
var h = new Int16Array(N);
var whose = null;
/** Moves some of the sand, and puts it back. Nothing else ever changes it. */
function stir$1(v, work) {
	const s = v.sand;
	survey(v);
	if (whose !== s) for (let i = 0; i < N; i++) h[i] = s.h[i];
	whose = s;
	if (v.phase === "gold") {
		for (let i = 0; i < N; i++) if (water[i]) h[i] = 0;
	}
	work();
	for (let i = 0; i < N; i++) s.h[i] = h[i];
	depths.delete(s);
}
/** A pile that's too steep slides, a grain at a time, until it's at rest. */
function slide(i, R) {
	for (let k = 0; k < 24; k++) {
		const own = h[i];
		if (own < 3) return;
		const x = i % COLS;
		const luck = R();
		const from = luck * 8 | 0;
		let to = -1;
		let best = luck * 8 - from < .5 ? 2 : 3;
		for (let m = 0; m < 8; m++) {
			const d = m + from & 7;
			const j = i + DI[d];
			if (j < 0 || j >= N) continue;
			const drop = (own - h[j]) * LESS[d];
			if (drop > best && !wall[j] && x + DX[d] >= 0 && x + DX[d] < COLS) {
				best = drop;
				to = j;
			}
		}
		if (to < 0) return;
		h[i]--;
		h[to]++;
		i = to;
	}
}
var tileOf = (i) => ((Math.floor(i / COLS) >> 3) + 4) * 35 + (i % COLS >> 3);
var water = new Uint8Array(N);
var settle = (i, R) => {
	if (!water[i] && !wall[i]) {
		h[i]++;
		slide(i, R);
	}
};
/** Every block with sand on it. */
var sandy = new Int32Array(N);
var rough$1 = new Float32Array(N);
var roughly = NaN;
/** One round of it. `gale` is a storm, which is strong everywhere at once and brings far more sand. */
function blow$1(v, gale) {
	const wind = windOf(v);
	const t = ++v.sand.rounds;
	const R = dice(v.seed * 7919 + t * 104729);
	if (roughly !== v.seed) {
		roughly = v.seed;
		for (let i = 0; i < N; i++) {
			const q = sway(v.seed, "rough", i % COLS / 22, Math.floor(i / COLS) / 15);
			rough$1[i] = .05 + q * q * .7;
		}
	}
	const gusts = Array.from({ length: ROWS }, (_, y) => gale ? .9 : Math.max(.06, sway(v.seed, "gust", y / 17, t / 21) * 1.7 - .4));
	const slant = (sway(v.seed, "slant", 0, t / 45) - .5) * 1.5;
	let all = 0;
	let many = 0;
	for (let i = 0; i < N; i++) if (h[i]) {
		all += h[i];
		sandy[many++] = i;
	}
	const want = Math.max(0, 1 - all / (N * PLENTY)) * 6;
	for (let y = 0; y < ROWS; y++) {
		const p = sway(v.seed, "feed", y / 11, t / 34);
		if (p > .52) for (let n = (p - .52) * 9 * want + R(); n >= 1; n--) settle(y * COLS + (wind > 0 ? 0 : COLS - 1) + wind * (R() * 12 | 0), R);
	}
	if (gale) for (let n = 0; n < FALLS; n++) {
		const far = R();
		const x = (wind > 0 ? far : 1 - far) * COLS | 0;
		const y = R() * ROWS | 0;
		if (R() * .75 < sway(v.seed + v.storm.from, "falls", x / 26 + y / 40, y / 15) - .2 - far * .15) settle(y * COLS + x, R);
	}
	/** Out of the wind, behind something higher? */
	const calm = (x, i) => {
		const own = h[i];
		for (let k = 1; k < 13; k++) {
			const a = x - wind * k;
			if (a < 0 || a >= COLS) return false;
			const j = i - wind * k;
			if (wall[j] ? k < 10 : h[j] - own > 1 + k * .9) return true;
		}
		return false;
	};
	for (let n = many * .7 | 0; n > 0; n--) {
		let i = sandy[R() * many | 0];
		if (!h[i]) continue;
		let x = i % COLS;
		let y = (i - x) / COLS;
		if (R() > gusts[y] || calm(x, i)) continue;
		const some = h[i] > 5 ? 2 : 1;
		h[i] -= some;
		for (const j of [
			i - wind,
			i + COLS,
			i - COLS
		]) if (j >= 0 && j < N && h[j] - h[i] > 2) slide(j, R);
		for (let hop = 0; hop < 16; hop++) {
			let stop = false;
			for (let s = 0; s < 4; s++) {
				const a = x + wind;
				if (a < 0 || a >= COLS) {
					x = -1;
					break;
				}
				const in_way = wall[y * COLS + a];
				if (in_way && !(in_way === FENCE && h[y * COLS + x] >= BRIM)) {
					stop = true;
					break;
				}
				x = a;
			}
			if (x < 0) break;
			const lean = R();
			const b = y + (lean < .05 ? 1 : lean < .1 ? -1 : lean < .1 + Math.abs(slant) * .45 ? slant > 0 ? 1 : -1 : 0);
			if (b >= 0 && b < ROWS && !wall[b * COLS + x]) y = b;
			i = y * COLS + x;
			if (stop || water[i] || calm(x, i) || R() < (h[i] > 2 ? .62 : h[i] ? rough$1[i] : rough$1[i] * .35)) {
				for (let k = 0; k < some; k++) settle(i, R);
				break;
			}
		}
	}
}
/** A desert to begin with, in patches, deeper toward the wind. `from` and `to` are the part of the way across it has just reached. */
function strew(v, from, to) {
	const wind = windOf(v);
	for (let i = 0; i < N; i++) {
		const x = i % COLS;
		const far = (wind > 0 ? x : COLS - 1 - x) / COLS;
		if (far < from || far >= to || wall[i] || water[i]) continue;
		const y = (i - x) / COLS;
		const q = sway(v.seed, "bed", x / 13, y / 9) * .6 + sway(v.seed, "bed2", x / 5, y / 4) * .4 + (.45 - far) * .3;
		if (q > .52) h[i] += Math.round((q - .52) * 60 * (.6 + noise(v.seed, "grain", i) * .8));
	}
}
/** Every tile somebody keeps clear. */
function tended(v) {
	const out = /* @__PURE__ */ new Map();
	const add = (c, order, most) => {
		if (inside(...c) && !inLake(...c) && !out.has(at(...c))) out.set(at(...c), {
			i: at(...c),
			order,
			most
		});
	};
	const s = v.sand;
	if (s.siege) for (const c of front$1(v, s.siege.plot)) add(c, 0, s.siege.lost ? 99 : 1.2);
	if (v.phase === "gold") for (let i = 140; i < 770; i++) {
		const what = ring(v.site, i % 35, Math.floor(i / 35)) ? paved(v, i) : null;
		if (what) add([i % 35, Math.floor(i / 35)], what === "avenue" || what === "plaza" ? 3 : 5, what === "avenue" || what === "plaza" ? .9 : 1.8);
	}
	v.canals.forEach((c, n) => c.slice(0, v.dug[n]).forEach((t) => add(t, 1, 1.4)));
	for (const h of v.houses) if (!h.worn) {
		const [x, y] = door(v.plots[h.plot]);
		add([x, y], 2, 1);
		add([x + 1, y], 2, 1.6);
	}
	for (const t of v.trails ?? []) for (const c of t.cells) add(c, 3, 1.3);
	if (v.phase === "build") for (const r of v.roads) for (const c of r) add(c, 3, 1.3);
	for (const f of v.farms) if (f.opened !== null && !f.weeds) {
		const far = Math.min(9, ...v.houses.map((h) => span(v.plots[h.plot].x - f.cells[0][0], v.plots[h.plot].y - f.cells[0][1])));
		for (const c of f.cells) add(c, 3.5 + far * .4, 1.1);
	}
	return [...out.values()];
}
/** The ground beside a house on the side the wind comes from. */
var front$1 = (v, plot) => {
	const p = v.plots[plot];
	const x = windOf(v) > 0 ? p.x - 1 : p.x + 2;
	return [[x, p.y], [x, p.y + 1]].filter(([a, b]) => inside(a, b));
};
/** Takes the sand off a tile. What isn't carried away is thrown to the side, and banks up there. */
function clear(v, i, kept, R) {
	const [x, y] = [i % 35, Math.floor(i / 35)];
	const beside = [
		[0, 1],
		[0, -1],
		[windOf(v), 0],
		[-windOf(v), 0]
	].map(([a, b]) => [x + a, y + b]).filter((c) => inside(...c) && !kept.has(at(...c)) && !inLake(...c));
	const from = blockOf(x, y);
	for (let b = 0; b < 8; b++) for (let a = 0; a < 8; a++) {
		const j = from + b * COLS + a;
		if (beside.length) {
			for (let n = h[j]; n > 0; n--) if (R() < .45) settle(blockOf(...beside[R() < .7 ? 0 : R() * beside.length | 0]) + (R() * 8 | 0) * COLS + (R() * 8 | 0), R);
		}
		h[j] = 0;
	}
}
/** As many hands as can be spared go out with shovels, to what matters most. */
function dig(v) {
	const s = v.sand;
	s.dug = s.dug.filter((o) => v.hour - o.hour < 120);
	const n = living(v).length;
	const hour = v.hour % 24;
	if (hour < 6 || hour > 19 || !n || stormy(v) || famished(v) || raging(v)) return;
	const deep = depthsOf(v);
	const care = tended(v);
	const kept = new Set(care.map((o) => o.i));
	const due = care.filter((o) => deep[o.i] > o.most).sort((a, b) => a.order - deep[a.i] * .08 - (b.order - deep[b.i] * .08));
	let left = 1 + Math.floor(n / 18);
	const R = dice(v.seed * 31 + v.hour * 977);
	const waiting = new Map(due.map((o) => [o.i, o]));
	for (const first of due) {
		if (!left) break;
		if (!waiting.delete(first.i)) continue;
		const run = [first.i];
		for (let more = true; more && run.length < 4;) {
			const last = run[run.length - 1];
			const next = [
				last + 1,
				last - 1,
				last + 35,
				last - 35
			].find((j) => waiting.has(j) && span(j % 35 - last % 35, 0) < 2);
			more = next !== void 0;
			if (more) {
				run.push(next);
				waiting.delete(next);
			}
		}
		s.dug.push({
			cells: run.map((i) => [i % 35, Math.floor(i / 35)]),
			hour: v.hour
		});
		left--;
	}
	for (const o of s.dug) if (o.hour === v.hour) for (const c of o.cells) clear(v, at(...c), kept, R);
}
/** Woven reeds, and palms behind them, out where the wind reaches the town first. */
function shelter(v) {
	const s = v.sand;
	if (v.houses.length < 5 || s.fences.length >= Math.min(3, Math.floor(v.houses.length / 5)) || s.fences.length && v.hour - s.fences[s.fences.length - 1].since < 216) return;
	const shut = taken(v);
	for (const o of [v.site, ...v.standing]) {
		const [w, h] = SIZE[o.kind];
		for (let y = o.y; y < o.y + h; y++) for (let x = o.x; x < o.x + w; x++) if (inside(x, y)) shut[at(x, y)] = 1;
	}
	for (const p of v.plots) for (const [a, b] of [
		[0, 0],
		[1, 0],
		[0, 1],
		[1, 1],
		[0, 2]
	]) if (inside(p.x + a, p.y + b)) shut[at(p.x + a, p.y + b)] = 1;
	const wind = windOf(v);
	const free = (x, y) => inside(x, y) && !inLake(x, y) && !shut[at(x, y)];
	let best = null;
	let top = 0;
	for (const h of v.houses) for (let d = 1; d < 6; d++) {
		const p = v.plots[h.plot];
		const x = wind > 0 ? p.x - d : p.x + 1 + d;
		if (s.fences.some((f) => span(f.cells[0][0] - x, f.cells[0][1] - p.y) < 6)) continue;
		const open = v.houses.filter((o) => (v.plots[o.plot].x - x) * wind < 0 && span(0, v.plots[o.plot].y - p.y) < 4).length;
		const run = [];
		for (let y = p.y - 1; y < p.y + 4; y++) if (free(x, y)) run.push([x, y]);
		else if (run.length < 3) run.length = 0;
		else break;
		const score = run.length - open * 1.5 - d * .2 + noise(v.seed, "reeds", x, p.y);
		if (run.length > 2 && score > top) {
			top = score;
			best = run;
		}
	}
	if (!best) return;
	s.fences.push({
		cells: best,
		palms: best.filter((_, k) => k % 2 === 0).map(([x, y]) => [x + wind, y]).filter((c) => free(...c)),
		since: v.hour
	});
	once(v, `reeds${s.fences.length}`, s.fences.length > 1 ? "Another fence against the sand" : "A fence to hold back the sand", "good", `fence:${s.fences.length - 1}`);
}
/** Now and then a dune leans on a house at the edge of town. They save it, or they have to leave. */
function besiege(v) {
	const s = v.sand;
	const o = s.siege;
	if (o) {
		const h = v.houses.find((q) => q.plot === o.plot);
		if (!h) {
			s.siege = null;
			return;
		}
		if (v.hour < o.hour + SIEGE) return;
		s.siege = null;
		if (!o.lost) {
			say(v, "They dig the house free", "good", `dug:${o.hour}`);
			return;
		}
		v.houses = v.houses.filter((q) => q !== h);
		rehome(v, [o.plot]);
		s.lost.push({
			plot: o.plot,
			hour: v.hour
		});
		say(v, "They leave a house to the sand", "sad");
		return;
	}
	if (v.hour % 24 !== 9 || v.houses.length < 7 || stormy(v)) return;
	const deep = depthsOf(v);
	const lone = (plot) => v.houses.filter((q) => span(v.plots[q.plot].x - v.plots[plot].x, v.plots[q.plot].y - v.plots[plot].y) < 5).length;
	const hit = v.houses.filter((h) => h.plot && !h.worn && h.burning === void 0 && lone(h.plot) < 4 && front$1(v, h.plot).some((c) => deep[at(...c)] > 7)).sort((a, b) => lone(a.plot) - lone(b.plot))[0];
	const last = s.lost[s.lost.length - 1];
	if (!hit || roll(v, "dune") > .45) return;
	s.siege = {
		plot: hit.plot,
		hour: v.hour,
		lost: v.phase !== "gold" && v.houses.length > 9 && (!last || v.hour - last.hour > 384) && roll(v, "leave") < .5
	};
	say(v, "A dune reaches a house", "bad");
}
/** A storm sometimes catches somebody outside. */
function search(v) {
	const s = v.sand;
	if (s.under) {
		const o = s.under;
		if (v.hour < o.hour + RESCUE) return;
		const p = living(v).find((q) => q.id === o.id);
		s.under = null;
		if (!p) return;
		if (o.saved) say(v, "They dig them out alive", "good", `freed:${o.hour}`);
		else {
			die(v, p);
			say(v, "They were too late", "sad", `freed:${o.hour}`);
		}
		return;
	}
	if (!v.storm || v.hour !== v.storm.to || living(v).length < 14 || roll(v, "caught") > .6) return;
	const who = living(v).filter((p) => years(v, p) === "grown" && v.hour - p.born > 252);
	const shut = taken(v);
	const home = door(v.plots[v.houses[Math.floor(roll(v, "near") * v.houses.length)].plot]);
	const open = Array.from({ length: 560 }, (_, k) => k + 175).filter((i) => !shut[i] && !inLake(i % 35, Math.floor(i / 35)) && [v.site, ...v.standing].every((q) => span(q.x + 4 - i % 35, q.y + 4 - Math.floor(i / 35)) > 6));
	if (!who.length || !open.length) return;
	const far = (i) => span(i % 35 - home[0], Math.floor(i / 35) - home[1]);
	const i = open.reduce((a, b) => far(b) < far(a) ? b : a);
	s.under = {
		id: who[Math.floor(roll(v, "who") * who.length)].id,
		i,
		hour: v.hour,
		saved: roll(v, "saved") < .75
	};
	const R = dice(v.hour);
	stir$1(v, () => {
		for (let n = 0; n < 1500; n++) settle(blockOf(i % 35, Math.floor(i / 35)) + (1 + (R() * 6 | 0)) * COLS + 1 + (R() * 6 | 0), R);
	});
	say(v, "Somebody is buried in the sand!", "bad", "buried");
}
/** What the sand does to the fields, and to whatever lies in the ground. */
function smother(v) {
	const s = v.sand;
	const deep = depthsOf(v);
	const spoil = (cells) => {
		v.nipped = [...v.nipped ?? [], ...cells.map((c) => [at(...c), v.hour])];
	};
	const dead = (f, c) => !!v.nipped?.some((o) => o[0] === at(...c) && o[1] >= f.sown);
	v.farms.forEach((f, n) => {
		if (f.opened === null || f.weeds) return;
		const lost = f.cells.filter((c) => deep[at(...c)] > DEEP && !dead(f, c));
		if (lost.length) spoil(lost);
		const dry = s.thirst.find((o) => o[0] === n);
		if (!parched(v, f)) {
			if (dry) s.thirst = s.thirst.filter((o) => o !== dry);
		} else if (!dry) s.thirst.push([n, 1]);
		else if (++dry[1] === 30) spoil(f.cells.filter((c) => !dead(f, c)));
		if (v.hour % 24 === 8 && !dry && !v.blight && f.cells.some((c) => dead(f, c)) && f.cells.every((c) => deep[at(...c)] <= DEEP)) sow(f, v.hour);
	});
	if (v.storm) {
		const shut = v.canals.some((_, n) => clogged(v, n) < 999);
		if (v.phase === "gold") {
			if (!stormy(v) && drifts(v) > .2) once(v, `streets${v.storm.from}`, "Sand buries the avenues", "bad");
		} else if (shut) once(v, `clog${v.storm.from}`, "Sand chokes the canal", "bad", "clogged");
		else if (v.told.includes(`clog${v.storm.from}`)) once(v, `runs${v.storm.from}`, "The canal runs again", "good", "runs");
	}
	for (const o of s.relics) if (o.state === "hidden" && deep[o.i] > 5) o.state = "covered";
	else if (o.state === "covered" && deep[o.i] < .8) {
		o.state = "found";
		say(v, noise(v.seed, "relic", o.i) < .5 ? "The wind uncovers old bones" : "The wind uncovers a statue", "gold");
	}
	for (const o of s.lost) if (!o.bare && v.hour - o.hour > 72 && deep[at(v.plots[o.plot].x, v.plots[o.plot].y + 1)] < 1.5) {
		o.bare = true;
		say(v, "The sand gives back a house", "good");
	}
	s.lost = s.lost.filter((o) => !v.houses.some((h) => h.plot === o.plot));
}
/** Where old things lie: far apart, out where nobody has any plans. */
function hide(v) {
	const shut = taken(v);
	const out = [];
	const far = (i, x, y) => span(i % 35 - x, Math.floor(i / 35) - y);
	const free = Array.from({ length: 595 }, (_, k) => k + 140).filter((i) => !shut[i] && !inLake(i % 35, Math.floor(i / 35)) && v.plots.every((p) => far(i, p.x + .5, p.y + .5) > 2) && [v.site, ...v.standing].every((o) => far(i, o.x + 4, o.y + 4) > 6));
	for (const i of free.sort((a, b) => noise(v.seed, "old", a) - noise(v.seed, "old", b))) if (out.length < 5 && out.every((j) => far(j, i % 35, Math.floor(i / 35)) > 6)) out.push(i);
	return out.map((i) => ({
		i,
		state: "hidden"
	}));
}
/** How many days the first sand takes to cross the valley. */
var ARRIVES = 3.6;
/** One hour of it. */
function sands(v) {
	const since = v.arid ? v.hour : v.hour - 48;
	const across = since / (ARRIVES * 24);
	if (since < 0) return;
	if (!v.sand) {
		v.sand = {
			h: Array(N).fill(0),
			rounds: 0,
			dug: [],
			fences: [],
			siege: null,
			lost: [],
			under: null,
			relics: hide(v),
			thirst: []
		};
		if (v.arid || across > 1) stir$1(v, () => {
			strew(v, 0, 2);
			for (let n = 0; n < 30; n++) blow$1(v, false);
		});
	}
	const gale = stormy(v);
	if (gale || v.hour % 3 === 0) stir$1(v, () => {
		if (!v.arid && across <= 1) strew(v, across - 3 / (ARRIVES * 24), across);
		if (v.empty === null) dig(v);
		blow$1(v, gale);
	});
	if (v.high && v.hour % 6 === 0) stir$1(v, () => {
		for (let i = 0; i < N; i++) if (h[i] && wet(v, tileOf(i))) h[i] = 0;
	});
	smother(v);
	if (v.empty !== null) {
		v.sand.siege = null;
		return;
	}
	if (v.hour % 24 === 11 && v.phase !== "gold") shelter(v);
	besiege(v);
	search(v);
}
/**
* How much slower the slow things go: lives, growing, the pyramid and the
* golden age. Weather, harvests and trouble keep their own pace, so there's
* something new to see every day, and still weeks in every age.
*/
var LONG = 1.75;
/** Hours when people are out at work. */
var working = (v) => v.hour % 24 >= 6 && v.hour % 24 < 19;
/** Stones in the finished pyramid. */
var STONES = 1e3;
var PHASES = [
	"grow",
	"build",
	"gold",
	"flood",
	"after"
];
/** Days each part lasts. Growing and building take as long as they take. */
var LASTS = {
	gold: 24,
	flood: 4,
	after: 4.5
};
/** Rings of the golden city that are laid in a slow day. */
var PAVES = 5.4;
var ageOf = (v) => v?.wild ? "green" : v?.polluted ? "polluted" : v?.magma ? "magma" : v?.sea ? "water" : "land";
/** The words for this valley. The sea can come over a broken bubble as well as over the pyramid. */
var wordsOf = (v) => v.sea?.drowned ? {
	...WORDS.water,
	ruin: "broken bubble",
	groans: "The broken bubble groans",
	falls: "The bubble goes under!"
} : v.magma && v.old?.kind === "tree" ? {
	...WORDS.magma,
	ruin: "burnt tree",
	groans: "The burnt tree groans",
	falls: "The burnt tree falls!"
} : WORDS[ageOf(v)];
var WORDS = {
	land: {
		ruin: "great tree",
		groans: "The great tree groans",
		falls: "The great tree falls!",
		worn: [.17, .24],
		kills: [.6, .3],
		field: "They plow the first field",
		hamlet: "Footpaths join the houses",
		picked: "The berries are gone",
		back: "There are berries again",
		cut: "They cut stone in the hills",
		done: "The pyramid is finished!",
		marks: [
			[
				.25,
				"25",
				"The base is done"
			],
			[
				.4,
				"40",
				"A sphinx to guard it"
			],
			[
				.5,
				"50",
				"Half the pyramid stands"
			],
			[
				.75,
				"75",
				"It can be seen for miles"
			]
		]
	},
	water: {
		ruin: "pyramid",
		groans: "The pyramid groans",
		falls: "The pyramid falls into the sea!",
		worn: [.04, .11],
		kills: [.22, .14],
		field: "They plant the first garden",
		hamlet: "Walkways join the houses",
		picked: "The kelp is dying",
		back: "The kelp grows back",
		cut: "They cut white stone",
		done: "The great ring is finished!",
		marks: [
			[
				.25,
				"25",
				"A wall rises from the sea"
			],
			[
				.55,
				"50",
				"The wall holds back the sea"
			],
			[
				.78,
				"75",
				"It can be seen for miles"
			]
		]
	},
	magma: {
		ruin: "ring",
		groans: "The old ring groans",
		falls: "The ground shakes. The ring falls!",
		worn: [.08, .15],
		kills: [.35, .14],
		field: "They plant beside the hot spring",
		hamlet: "A village on black rock",
		picked: "The mushrooms are gone",
		back: "The mushrooms grow back",
		cut: "They cut stone for a furnace",
		done: "The furnace opens its eyes!",
		marks: [
			[
				.27,
				"25",
				"The furnace has legs"
			],
			[
				.55,
				"50",
				"The furnace grows taller"
			],
			[
				.84,
				"75",
				"The furnace gets its face"
			]
		]
	},
	polluted: {
		ruin: "furnace",
		groans: "The old furnace groans",
		falls: "The old furnace falls!",
		worn: [.08, .15],
		kills: [.4, .16],
		field: "They plow the first field",
		hamlet: "Footpaths join the houses",
		picked: "The berries are gone",
		back: "There are berries again",
		cut: "They dig stone for a wall",
		done: "The last pane is in!",
		marks: [
			[
				.2,
				"25",
				"The wall is closed"
			],
			[
				.24,
				"30",
				"They melt sand into glass"
			],
			[
				.6,
				"50",
				"Half the bubble is glazed"
			],
			[
				.86,
				"75",
				"Only the top is open"
			]
		]
	},
	green: {
		ruin: "wall",
		groans: "",
		falls: "",
		worn: [0, 1],
		kills: [0, 0],
		field: "They plow the first field",
		hamlet: "Footpaths join the houses",
		picked: "The berries are gone",
		back: "There are berries again",
		cut: "",
		done: "They plant a great garden",
		marks: [
			[
				.25,
				"25",
				"The great tree towers over them"
			],
			[
				.5,
				"50",
				"Its roots are everywhere"
			],
			[
				.75,
				"75",
				"The great tree hides the sky"
			]
		]
	}
};
var far$1 = (v, k) => span(v.plots[k].x - v.plots[0].x, v.plots[k].y - v.plots[0].y);
/** Ground with nobody on it yet. */
function blank(seed, plan, hour) {
	const { site, standing, plots, paths, fields, canals, roads, lanes, graves, sphinx } = plan;
	return {
		site,
		standing,
		plots,
		paths,
		fields,
		canals,
		roads,
		lanes,
		graves,
		sphinx,
		seed,
		hour,
		phase: "grow",
		since: hour,
		people: [],
		houses: [],
		food: 6,
		farms: fields.map((f, n) => ({
			...f,
			opened: null,
			sown: 0,
			ripens: ROUND,
			turn: (n * .618 + noise(seed, "turn")) % 1,
			weeds: false
		})),
		dug: canals.map(() => 0),
		height: heights(site),
		stones: 0,
		water: 0,
		fallen: .17,
		falls: Math.round((23 + noise(seed, "falls") * 20) * LONG * 24),
		groaned: null,
		old: standing[0] ?? null,
		fell: null,
		way: noise(seed, "way") < .5 ? -1 : 1,
		rubble: [],
		heaps: [],
		crushed: [],
		flat: [],
		blaze: null,
		scorch: [],
		shells: [],
		winter: null,
		nipped: [],
		quarter: null,
		rings: 0,
		buried: 0,
		yard: [],
		washed: [],
		saved: [],
		lost: [],
		peak: 0,
		founded: null,
		empty: null,
		again: 0,
		cold: null,
		blight: null,
		fever: null,
		storm: null,
		high: null,
		reach: 1.05,
		news: [],
		nextEvent: 0,
		seen: [],
		told: [],
		born: 0
	};
}
/** `tree` is where the great tree stood, if there was one before. It has drunk the valley dry. */
function newValley(seed, tree) {
	const v = blank(seed, layGround(seed, tree), 6);
	if (tree) v.arid = true;
	if (v.plots.length > 14) v.green = v.plots.map((_, k) => k).slice(1).reduce((a, b) => far$1(v, b) < far$1(v, a) ? b : a);
	v.founded = v.hour;
	arrive(v);
	arrive(v);
	v.nextEvent = v.hour + Math.round((6 + noise(seed, "early") * 1.4) * 24);
	say(v, "Two people settle here", "good");
	return v;
}
/** What comes after an age. The polluted age ends in a green land or under water, and the green age in fire or in dust. After either there's a new round, and nothing is laid out as it was. */
function follow(v) {
	const next = after(v);
	next.last = v.wild ? v.wild.end : v.last;
	return next;
}
function after(v) {
	switch (ageOf(v)) {
		case "land": return newSea(v);
		case "water": return newMagma(v);
		case "magma": return newPolluted(v);
		case "polluted": return v.polluted.drains === null ? newSea({
			...v,
			seed: v.seed + 1
		}) : newGreen(v);
		case "green": return v.wild.end === "fire" ? newMagma({
			...v,
			seed: v.seed + 1
		}) : newValley(v.seed + 1, v.site);
	}
}
var living = (v) => v.people.filter((p) => p !== null);
var progress = (v) => v.stones / STONES;
var sound = (v) => v.houses.filter((h) => !h.worn && h.left === void 0);
/** The water, or the wind, takes a house. */
function carryOff(v, h, blown = false) {
	h.burning = v.hour;
	v.washed = [...v.washed.filter((o) => v.hour - o.hour < 72), blown ? {
		plot: h.plot,
		hour: v.hour,
		blown
	} : {
		plot: h.plot,
		hour: v.hour
	}];
}
/** Whoever lived in these houses moves in with the neighbors. */
function rehome(v, plots) {
	const rest = sound(v).filter((h) => h.burning === void 0 && !plots.includes(h.plot));
	const out = living(v).filter((p) => plots.includes(p.home));
	if (rest.length) out.forEach((p, k) => {
		p.home = rest[k % rest.length].plot;
	});
	return out;
}
function stage(v) {
	if (v.phase === "gold") return "golden";
	const n = v.houses.length;
	return n < 3 ? "camp" : n < 8 ? "hamlet" : v.stones || n >= 16 ? "city" : "village";
}
var between = (v, s) => !!s && v.hour >= s.from && v.hour < s.to;
/** How bad a spell is, from 0 to 1: slowly worse, then a while at its worst, then gone. */
function strength(v, s, hour = v.hour, fade = .35) {
	if (!s || hour < s.from || hour >= s.to) return 0;
	if (hour < s.peak) return (hour - s.from) / (s.peak - s.from);
	return Math.min(1, (s.to - hour) / Math.max(1, (s.to - s.peak) * fade));
}
var snow = (v, hour = v.hour) => strength(v, v.cold, hour);
/** Snow that keeps people indoors. */
var blizzard = (v) => v.cold?.gentle ? 0 : snow(v);
/** A blizzard, ash or smog, whichever is worst. */
var harsh = (v) => Math.max(blizzard(v), ashen(v), choking(v));
var stormy = (v) => between(v, v.storm);
/** High water spreads from the lake's own edge. The flood that ends the age goes by how high the ground is. */
function wet(v, i) {
	if (v.water > 0 && v.height[i] <= v.water) return true;
	const high = strength(v, v.high);
	if (!high || i < 140) return false;
	return edge(i) <= 1.05 + high * (v.reach - 1.05);
}
var EDGE = Float32Array.from({ length: 770 }, (_, i) => shore(i % 35, Math.floor(i / 35)) + noise("shore", i) * .22);
var edge = (i) => EDGE[i];
/** How deep a tile is under water, from 0 to 1 and more. Things sink as it rises. */
function depth(v, i) {
	const flood = v.water > 0 ? (v.water - v.height[i]) / .13 : 0;
	const high = strength(v, v.high);
	return Math.max(0, flood, high ? (1.05 + high * (v.reach - 1.05) - edge(i)) / .9 : 0);
}
var sickHome = (v, h) => !!h && h.sick !== void 0 && v.hour < h.sick;
function isSick(v, p) {
	return sickHome(v, v.houses.find((h) => h.plot === p.home));
}
/** From 0, plenty, to 1, starving. */
var hunger = (v) => v.empty !== null ? 0 : Math.max(0, Math.min(1, 1 - v.food / (v.blight && v.hour < v.blight.to + 48 ? 4.6 : 2.2)));
/** Too hungry to work. Tools are put down until there's food again. */
var famished = (v) => hunger(v) > .7;
/** The worst thing happening right now, and how bad it is. */
function threat(v) {
	if (v.empty !== null) return null;
	const n = Math.max(1, living(v).length);
	const ill = living(v).filter((p) => isSick(v, p)).length / n;
	const burning = v.houses.filter((h) => h.burning !== void 0).length;
	const levels = {
		cold: blizzard(v),
		hunger: hunger(v),
		sick: ill ? Math.min(1, .22 + ill * 1.5) : 0,
		storm: v.polluted?.storm || v.wild?.storm ? .5 : v.sea?.wave ? v.hour < v.sea.wave.hit - 6 ? .3 : .92 : v.sea?.spout ? .7 : blow(v) ? .25 + blow(v) * .65 : 0,
		fog: mist(v) * .5,
		flood: v.wild ? 0 : v.polluted ? v.polluted.wave ? .55 : 0 : v.sea || v.magma ? 0 : v.phase === "flood" ? Math.min(1, .1 + v.water * 1.2) : v.phase === "after" ? .9 : strength(v, v.high) * .6,
		sand: stormy(v) ? Math.min(1, .3 + drifts(v) * .7) : drifts(v) * .7,
		fire: v.blaze && !raging(v) ? .15 : v.blaze || burning && !v.magma ? Math.min(1, .55 + burning * .12) : 0,
		lava: bursting(v) ? .8 : v.polluted?.flows.some((f) => f.stop === null) ? .45 : 0,
		ash: v.magma ? v.phase === "flood" ? .1 + v.magma.gloom * .85 : ashen(v) * .75 : 0,
		smog: choking(v) * .75,
		war: atWar(v) ? embattled(v) ? .5 : .25 : 0,
		quake: v.magma?.crack && v.hour < v.magma.crack.hour + 14 ? .75 : v.magma?.rocks && v.hour < v.magma.rocks.from + 24 ? .6 : 0
	};
	const kind = Object.keys(levels).reduce((a, b) => levels[b] > levels[a] ? b : a);
	return levels[kind] > .08 ? {
		kind,
		level: levels[kind]
	} : null;
}
var apart = (v, a, b) => span(v.plots[a.plot].x - v.plots[b.plot].x, v.plots[a.plot].y - v.plots[b.plot].y);
var troubled = (v) => raging(v) || adrift(v) || foulPlay(v) || embattled(v) || [
	v.cold,
	v.blight,
	v.fever,
	v.storm,
	v.high
].some((s) => s && v.hour < s.to + 20) || !!v.magma && (!!bursting(v) || !!v.magma.ash && v.hour < v.magma.ash.to + 20 || !!v.magma.rocks && v.hour < v.magma.rocks.from + 40 || !!v.magma.crack && v.hour < v.magma.crack.hour + 40) || !!v.sea?.gale && v.hour < v.sea.gale.to + 20 || v.houses.some((h) => h.burning !== void 0);
/** From one harvest of a field to the next, how long gathering takes, and how long it rests. */
var ROUND = 132;
var GATHER = 26;
function sow(f, hour) {
	f.sown = hour;
	f.ripens = Math.round(f.turn * ROUND) - hour % ROUND;
	while (f.ripens < ROUND * .45) f.ripens += ROUND;
}
/** One tile of a field: null if it's wild, 'dead' in a blight, 'weeds' if left alone, or from 0 for bare soil to 1 for ripe. */
function crop(v, f, k) {
	if (f.opened === null || v.hour - f.opened < k * 3) return null;
	if (f.weeds) return "weeds";
	const [x, y] = f.cells[k];
	if (singed(v, at(x, y), f.sown) || spoilt(v, at(x, y), f.sown) || bitten(v, at(x, y), f.sown)) return "bare";
	const luck = noise(v.seed, "crop", x, y);
	if (v.blight && v.hour < v.blight.to) {
		const [cx, cy] = f.cells[f.turn < .5 ? 0 : f.cells.length - 1];
		const gone = v.hour - v.blight.from - f.turn * 9 - span(x - cx, y - cy) * 5 - luck * 5;
		if (gone > 40) return "bare";
		if (gone > 0) return "dead";
	}
	const age = v.hour - f.sown - luck * 9;
	if (age < 0) return 0;
	if (v.hour - f.sown - f.ripens > (k + luck) / f.cells.length * GATHER) return 0;
	return Math.min(1, age / (f.ripens - 9));
}
var say = (v, text, kind, waits) => v.news.push(waits ? {
	hour: v.hour,
	text,
	kind,
	waits
} : {
	hour: v.hour,
	text,
	kind
});
function once(v, id, text, kind, waits) {
	if (v.told.includes(id)) return;
	v.told.push(id);
	say(v, text, kind, waits);
}
var roll = (v, ...id) => noise(v.seed, v.hour, ...id);
function join$1(v, born = v.hour) {
	const homes = sound(v);
	const crowd = (h) => living(v).filter((p) => p.home === h.plot).length;
	const home = homes.length ? homes.reduce((a, b) => crowd(b) < crowd(a) ? b : a).plot : 0;
	const p = {
		id: v.born++,
		born,
		home
	};
	const gap = v.people.indexOf(null);
	if (gap >= 0) v.people[gap] = p;
	else v.people.push(p);
	v.peak = Math.max(v.peak, living(v).length);
	return p;
}
/** The first dead each get a grave. Later, one stands for a few. */
function bury(v) {
	v.buried++;
	if (v.yard.length < Math.min(v.graves.length, Math.ceil(v.buried <= 10 ? v.buried : 10 + (v.buried - 10) / 3))) v.yard.push(v.hour);
}
/** `grave` is false for someone nobody can bring home yet. */
function die(v, p, grave = true) {
	v.people[v.people.indexOf(p)] = null;
	if (grave) bury(v);
	v.lost = [...v.lost.filter((o) => v.hour - o.hour < 48), {
		id: p.id,
		hour: v.hour
	}];
	while (v.people.length && v.people[v.people.length - 1] === null) v.people.pop();
	if (!living(v).length) {
		v.empty = v.hour;
		v.people = [];
		for (const s of [
			"cold",
			"blight",
			"fever",
			"high"
		]) if (v[s] && v[s].to > v.hour + 12) v[s].to = v.hour + 12;
		say(v, "The houses stand empty", "sad");
	}
}
/** Someone dies if the odds say so. `odds` is how many people an hour, on average. */
function reap(v, from, odds, id) {
	const sure = Math.floor(odds + roll(v, id));
	for (let n = 0; n < sure && from.length; n++) die(v, from.splice(hash(v.seed, v.hour, id, n) % from.length, 1)[0]);
}
/** A big enough village always has somebody left. */
var spared = (v, s, share) => s.deadly ? 0 : Math.max(2, Math.ceil(v.peak * share));
function years(v, p) {
	const days = (v.hour - p.born) / 24 / LONG;
	return days < 2.2 ? "baby" : days < 5 ? "child" : days < 23 ? "grown" : "old";
}
var lifetime = (v, p) => (29 + noise(v.seed, "life", p.id) * 8) * LONG * 24;
/** Newcomers are young adults. */
var arrive = (v) => {
	join$1(v, v.hour - Math.round((6 + noise(v.seed, "age", v.born) * 8) * LONG * 24)).came = v.hour;
};
function families(v) {
	const due = v.hour % 4 ? [] : living(v).filter((p) => v.hour - p.born > lifetime(v, p));
	if (due.length && living(v).length > 3) die(v, due.reduce((a, b) => b.born < a.born ? b : a));
	const n = living(v).length;
	const t = threat(v);
	const fed = Math.max(0, 1 - hunger(v) / .35);
	const ease = (t ? Math.max(.15, 1 - t.level * .9) : 1) * fed;
	if (n < (v.phase === "gold" ? 156 : v.polluted || v.wild ? v.houses.length * 7 + 12 : v.houses.length * 5 + 6) && v.phase !== "flood") {
		const rate = (n < 9 ? .026 / 1.5 : .0124 * n / LONG) * ease * (v.phase === "gold" ? 1.3 : 1);
		if (roll(v, "birth") < rate % 1) {
			join$1(v);
			if (n < 9) say(v, "A baby is born", "good");
		}
	}
	if (v.again && n < Math.min(v.peak * .7, 60) && v.hour % 11 === 0 && !t) for (let k = 0; k < 2 + Math.floor(v.peak / 34); k++) arrive(v);
	for (const [at, text] of [
		[10, "Ten people live here"],
		[25, "It is a village now"],
		[50, "Fifty people live here"],
		[100, "A hundred people!"]
	]) if (n >= at) once(v, `n${at}`, text, "good");
}
function eat(v) {
	const n = living(v).length;
	const war = atWar(v);
	const open = v.farms.filter((f) => f.opened !== null && !f.weeds);
	const tiles = open.reduce((m, f) => m + f.cells.length, 0);
	const next = v.farms.find((f, n) => (f.opened === null || f.weeds) && (!v.magma || watery(v, n)) && (!v.polluted || fertile(v, n)));
	if (next && !war && n >= 5 && tiles < n * .95 && open.every((f) => v.hour - f.opened > 14) && !harsh(v) && !v.blight) {
		if (next.canal >= 0 && v.dug[next.canal] <= next.reach) v.dug[next.canal] += .5;
		else {
			next.opened = v.hour;
			next.weeds = false;
			sow(next, v.hour);
			once(v, "field", wordsOf(v).field, "good", `field:${v.farms.indexOf(next)}`);
		}
	}
	const failed = v.blight && between(v, v.blight);
	const grown = failed ? 0 : open.reduce((m, f) => m + (v.hour - f.opened > 30 ? f.cells.length : 0), 0);
	const wildfood = Math.min(n, 13) * (war ? .5 : harsh(v) > .5 ? .35 : failed ? .7 : mist(v) > .4 || rough(v) ? .6 : 1.12);
	const made = wildfood + (n > 11 ? Math.min((n - wildfood) * 1.3 + 1, grown * 7) : 0);
	v.food = Math.max(0, Math.min(6.5, v.food + (made / Math.max(1, n) - 1) / 24));
	for (const f of open) if (v.hour - f.sown - f.ripens > 36) sow(f, v.hour);
	if (v.blight && v.hour <= v.blight.from + 30 && v.food > 3.6) v.food -= (v.food - 3.6) / Math.max(1, v.blight.from + 31 - v.hour);
	if (v.food <= 0) {
		once(v, `starve${v.blight?.from ?? 0}`, "There is nothing to eat", "sad", "store");
		const people = living(v);
		const left = v.blight ? spared(v, v.blight, .62) : war ? 18 : 2;
		if (people.length > left) reap(v, people, people.length * .0042, "hunger");
	}
}
function homes(v) {
	const n = living(v).length;
	v.houses = v.houses.filter((h) => {
		if (h.burning === void 0 || v.hour < h.burning) return true;
		if (!v.washed.some((o) => o.plot === h.plot && v.hour - o.hour < 3)) v.shells = [...v.shells ?? [], {
			plot: h.plot,
			hour: v.hour
		}];
		rehome(v, [h.plot]);
		return false;
	});
	const golden = v.phase === "gold";
	const ruin = golden ? void 0 : v.houses.find((h) => h.worn && (!v.polluted || livable(v, h.plot)) && (!v.wild || homely(v, h.plot)));
	if (ruin && v.hour % 5 === 0) {
		ruin.worn = 0;
		if (v.polluted || v.wild) ruin.mended = v.hour;
		if (living(v).every((p) => p.home !== ruin.plot)) living(v).filter((_, k) => k % 4 === 0).slice(0, 4).forEach((p) => {
			p.home = ruin.plot;
		});
	}
	if (!ruin && v.hour % 4 === 2 && working(v) && !famished(v) && !raging(v) && v.houses.length < v.plots.length && !harsh(v) && !stormy(v) && !galing(v) && !rough(v) && (golden || v.houses.length === 0 || n > sound(v).length * 3.3 + .8)) {
		const covered = new Set(v.rubble.slice(cleared(v)).map((c) => at(...c)));
		const dry = v.magma ? buildable(v) : null;
		const open = (k) => {
			const p = v.plots[k];
			return (!v.polluted || livable(v, k)) && (!v.wild || homely(v, k)) && (!dry || HOUSE$1.every(([a, b]) => dry(p.x + a, p.y + b))) && k !== v.green && !sunken(v, k) && !v.houses.some((h) => h.plot === k) && !wet(v, at(p.x, p.y + 1)) && !HOUSE$1.some(([a, b]) => covered.has(at(p.x + a, p.y + b))) && !(v.sea && v.fell !== null && struck(v.old, p.x + .5, p.y + 1));
		};
		const order = v.plots.map((_, k) => k);
		const plot = golden ? nextLot(v) : [...v.quarter === null ? [] : order.slice(v.quarter), ...order].find(open) ?? -1;
		if (plot >= 0) {
			v.houses.push({
				plot,
				since: v.hour,
				worn: 0
			});
			if (v.sea && !golden) deck(v, plot);
			if (v.houses.length === 1) living(v).forEach((p) => {
				p.home = plot;
			});
			else living(v).filter((p) => crowded(v, p)).slice(0, golden ? Math.ceil(n / sound(v).length) : 4).forEach((p) => {
				p.home = plot;
			});
			if (!golden && v.quarter !== null && plot >= v.quarter) once(v, "quarter", "A new quarter where it stood", "good", `house:${plot}`);
			if (v.houses.length === 1) once(v, "cabin", "They build a cabin", "good", `house:${plot}`);
			if (v.houses.length === 4) once(v, "hamlet", wordsOf(v).hamlet, "good", v.sea ? `path:${plot}` : "joined");
		}
	}
}
var crowded = (v, p) => living(v).filter((o) => o.home === p.home).length > 3;
/** No boat gets through the ice. */
var iced = (v) => !!v.sea && snow(v) > .4;
/** How many it takes to begin the wonder. A small town builds slowly, and faster as it grows. */
var FOUNDERS = 14;
function haul(v) {
	const n = living(v).length;
	if (v.phase === "grow" && n >= FOUNDERS && v.houses.length >= (v.polluted ? 3 : 4) && !troubled(v)) {
		enter(v, "build");
		return;
	}
	if (!hauling(v) || v.hour - v.since < 34 || !working(v)) return;
	const t = threat(v);
	v.stones = Math.min(STONES, v.stones + Math.min(n, 90) * ((v.polluted ? .049 : .037) / LONG) * (24 / 13) * (v.fell !== null && cleared(v) < v.rubble.length ? .55 : 1) * (t ? Math.max(.12, 1 - t.level * 1.1) : 1));
	const p = progress(v);
	once(v, "first", "The first stone is laid", "gold");
	if (v.sea) trials(v, p);
	for (const [due, id, text] of wordsOf(v).marks) if (p > due && (id !== "40" || v.sphinx)) once(v, id, text, "gold", v.polluted ? `built:${due}` : void 0);
	if (p >= 1) enter(v, "gold");
}
var hauling = (v) => v.phase === "build" && !famished(v) && !stormy(v) && !galing(v) && !rough(v) && mist(v) < .5 && harsh(v) <= .4 && !iced(v) && living(v).length > 8 && (threat(v)?.level ?? 0) < .85;
/** What can come, given how big the valley has grown. The page's buttons use these too. */
var TROUBLE = {
	fall(v) {
		v.falls = v.hour;
		topple(v);
	},
	cold(v) {
		const n = living(v).length;
		const deadly = n < 9 && !v.again && noise(v.seed, "winter") < .37;
		flurry(v, n >= 9 && ageOf(v) === "land", deadly, n >= 9);
	},
	snow(v) {
		flurry(v, true);
	},
	hunger(v) {
		if (atWar(v)) {
			THORNY.shy(v);
			return;
		}
		v.blight = {
			from: v.hour,
			peak: v.hour + 30,
			to: v.hour + 148.8,
			deadly: false
		};
		if (v.farms.some((f) => f.opened !== null && !f.weeds)) say(v, "The crops are dying", "bad", "dying");
		else say(v, wordsOf(v).picked, "bad", "picked");
	},
	sick(v) {
		v.fever = {
			from: v.hour,
			peak: v.hour + 72,
			to: v.hour + 180,
			deadly: !v.again && v.phase !== "gold" && living(v).length > 30 && noise(v.seed, "plague") < .05
		};
		const lived = sound(v).filter((h) => living(v).some((p) => p.home === h.plot));
		const close = (h) => sound(v).filter((o) => apart(v, h, o) < 7).length + noise(v.seed, v.hour, h.plot) * 2;
		const h = lived.length ? lived.reduce((a, b) => close(b) > close(a) ? b : a) : null;
		if (h) h.sick = v.hour + 62;
		for (const o of v.houses) o.immune = void 0;
		say(v, "Someone has a fever", "sick");
	},
	sand(v) {
		v.storm = {
			from: v.hour,
			peak: v.hour + 20,
			to: v.hour + 30,
			deadly: false
		};
		v.food *= .8;
		say(v, "A sandstorm rolls in!", "bad");
	},
	flood(v) {
		v.high = {
			from: v.hour,
			peak: v.hour + 44,
			to: v.hour + 4.4 * 24,
			deadly: false
		};
		v.reach = 2.2 + noise(v.seed, v.hour, "reach") * .8;
		say(v, "The lake is rising", "water");
	},
	fire(v) {
		spark(v, roll(v, "spark"));
		say(v, "A house is on fire!", "bad");
	},
	gale(v) {
		gale(v);
	},
	fog(v) {
		PERIL.fog(v);
	},
	tide(v) {
		PERIL.tide(v);
	},
	spout(v) {
		PERIL.spout(v);
	},
	wave(v) {
		(v.polluted ? FOUL : PERIL).wave(v);
	},
	lava(v) {
		if (v.polluted) FOUL.lava(v);
		else if (!breakout(v)) quake(v);
	},
	ash(v) {
		ashfall(v);
	},
	quake(v) {
		quake(v);
	},
	rocks(v) {
		volley(v);
	},
	geyser(v) {
		if (!(v.polluted ? gush(v, 5) : geyser(v))) TROUBLE.feast(v);
	},
	rain(v) {
		FOUL.rain(v);
	},
	smog(v) {
		FOUL.smog(v);
	},
	thunder(v) {
		(v.wild ? THORNY : FOUL).thunder(v);
	},
	pane(v) {
		FOUL.pane(v);
	},
	pollen(v) {
		THORNY.pollen(v);
	},
	sprouts(v) {
		THORNY.sprouts(v);
	},
	seeds(v) {
		THORNY.seeds(v);
	},
	march(v) {
		THORNY.march(v);
	},
	vines(v) {
		THORNY.vines(v);
	},
	raid(v) {
		THORNY.raid(v);
	},
	families(v) {
		for (let n = 0; n < 5; n++) arrive(v);
		say(v, "Travelers decide to stay", "good");
	},
	feast(v) {
		v.food = 6.5;
		for (const f of v.farms) if (f.opened !== null && !f.weeds && f.turn > .3) f.sown = v.hour - f.ripens;
		say(v, "The best harvest in years", "good");
	}
};
/** What can take a good part of a golden city. */
var BIG = [
	"fire",
	"flood",
	"wave",
	"spout",
	"sand"
];
/** Days it takes for some of it to be over. */
var TAKES = {
	sick: 7.6,
	flood: 4.6,
	cold: 3.4,
	fog: 3.6
};
function choose(v) {
	const n = living(v).length;
	const seen = (id) => v.seen.filter((s) => s === id).length;
	const want = n < 9 ? {
		cold: seen("cold") ? .25 : 9,
		sick: .3,
		families: .6
	} : n < 30 ? {
		cold: v.sea ? .7 : 1.3,
		hunger: v.farms.some((f) => f.opened !== null) ? 1.6 : 0,
		fire: .8,
		sand: .8,
		flood: .8,
		sick: .4,
		families: .5
	} : {
		hunger: 1,
		fire: .9,
		sand: 1.3,
		flood: .7,
		sick: 1.8,
		cold: v.sea ? .3 : 1,
		feast: .4
	};
	if (v.sea) {
		want.sand = want.flood = 0;
		want.gale = n < 9 ? .4 : 1.3;
		want.fog = v.houses.length > 1 ? n < 9 ? .5 : 1 : 0;
		if (n >= 9) {
			want.spout = 1.2;
			want.tide = want.hunger;
			want.hunger *= .5;
		}
		if (n >= 30 && v.houses.length >= 8 && !seen("wave")) want.wave = 1.3;
	}
	if (v.magma) {
		want.sand = want.flood = want.cold = 0;
		want.ash = n < 9 ? seen("ash") ? .25 : 9 : .8;
		if (n >= 9) {
			want.lava = v.houses.length > 3 ? 1.6 : 0;
			want.quake = 1;
			want.rocks = 1;
			want.fire *= .5;
			want.geyser = v.magma.open.includes(null) ? .5 : 0;
		}
	}
	if (v.polluted) {
		want.sand = want.flood = want.cold = 0;
		want.smog = n < 9 ? seen("smog") ? .25 : 9 : 1;
		if (n >= 9) {
			want.thunder = 1.1;
			want.lava = 1;
			want.wave = v.houses.length > 4 ? 1.3 : 0;
			want.pane = progress(v) > .6 ? 1.5 : 0;
			want.sick *= 1.3;
			want.fire *= .4;
		}
	}
	if (v.wild) {
		want.sand = want.flood = 0;
		if (atWar(v)) {
			want.cold = want.feast = want.families = want.sick = 0;
			want.pollen = 1.3;
			want.seeds = 1.4;
			want.thunder = 1.1;
			want.sprouts = v.yard.length > 3 ? 1.2 : 0;
			want.march = .8;
			want.vines = .6;
			want.fire = .5;
			want.hunger = .9;
			if (asleep(v)) want.pollen = want.seeds = want.thunder = want.sprouts = want.march = want.vines = 0;
		} else want.thunder = n < 9 ? 0 : .8;
	}
	const golden = v.phase === "gold";
	if (golden) {
		for (const id of [
			"hunger",
			"tide",
			"geyser",
			"families",
			"feast"
		]) want[id] = 0;
		want.sick *= .6;
		for (const [id, days] of Object.entries(TAKES)) if (v.hour - v.since > (LASTS.gold - days) * 24) want[id] = 0;
		if (v.told.includes("blow")) {
			for (const id of BIG) if (want[id]) want[id] *= .08;
		}
	}
	let best = "";
	let top = -1;
	for (const [id, w] of Object.entries(want)) {
		const score = w / (1 + seen(id) * 2.2) * (.45 + roll(v, id)) * (v.seen[v.seen.length - 1] === id ? .2 : 1);
		if (score > top) {
			top = score;
			best = id;
		}
	}
	v.seen.push(best);
	if (golden && BIG.includes(best)) v.told.push("blow");
	TROUBLE[best](v);
	v.nextEvent = v.hour + Math.round(golden ? (v.hour - v.since < (LASTS.gold - 6) * 24 ? 3.6 + roll(v, "gap") * 1.4 : 1 + roll(v, "gap")) * 24 : (atWar(v) ? 2.2 : n < 9 ? 4.2 : n < 30 ? 8 : 7.5) * 24 + roll(v, "gap") * (atWar(v) ? 1.6 : 3) * 24);
}
function suffer(v) {
	const people = living(v);
	if (v.cold) {
		const { from, peak, to, deadly, gentle } = v.cold;
		if (v.hour === from) begins$1(v);
		if (v.hour === peak && !gentle) say(v, "A blizzard!", "sad");
		if (v.hour > peak && v.hour < to - 8 && !gentle) {
			if (deadly) {
				if (v.hour > peak + 2) reap(v, people, people.length * .2 + .08, "cold");
				const left = living(v);
				if (left.length && left.every((p) => v.hour - p.born < 378)) for (const p of left) die(v, p);
			} else if (people.length > Math.max(5, spared(v, v.cold, .9))) reap(v, people, people.length * .0016, "cold");
		}
		if (v.hour >= to) {
			if (people.length) say(v, "The snow melts", "good");
			v.cold = null;
		}
	}
	if (v.blight) {
		if (v.hour === v.blight.from + 40) {
			if (v.farms.some((f) => f.opened !== null && !f.weeds)) say(v, "The harvest has failed", "bad");
		}
		if (v.hour === v.blight.to) {
			say(v, v.farms.some((f) => f.opened !== null && !f.weeds) ? "The fields turn green" : wordsOf(v).back, "good", v.farms.some((f) => f.opened !== null && !f.weeds) ? "green" : "berries");
			v.food = Math.max(v.food, 2.4);
			v.farms.forEach((f) => {
				if (f.opened !== null && !f.weeds) sow(f, v.hour);
			});
		}
		if (v.hour > v.blight.to + 72) v.blight = null;
	}
	if (v.fever) {
		const { from, to, deadly } = v.fever;
		const ill = v.houses.filter((h) => sickHome(v, h));
		if (v.hour < to - 30) for (const h of v.houses) {
			if (h.worn || h.sick !== void 0) continue;
			const near = ill.reduce((m, o) => m + Math.max(0, 1 - apart(v, h, o) / 9), 0);
			if (roll(v, "catch", h.plot) < near * (deadly ? .06 : .021)) h.sick = v.hour + (deadly ? 90 : 62);
		}
		const caught = v.houses.filter((h) => h.sick !== void 0).length;
		if (caught && caught < Math.min(4, v.houses.length * .4) && v.hour > from + 20 && (v.hour - from) % 11 === 0) {
			const well = sound(v).filter((h) => h.sick === void 0);
			const source = v.houses.find((h) => h.sick !== void 0);
			if (well.length) well.reduce((a, b) => apart(v, source, b) < apart(v, source, a) ? b : a).sick = v.hour + 62;
		}
		if (ill.length > 2) once(v, `spread${from}`, stage(v) === "city" && ill.length > 3 ? "Fever grips the city" : "The fever is spreading", "sick");
		const abed = people.filter((p) => isSick(v, p));
		if (v.hour > from + 30 && (deadly || people.length > spared(v, v.fever, .7))) reap(v, abed, abed.length * (deadly ? .03 : .0055), "fever");
		if (v.hour > to || !ill.length && v.hour > from + 60) {
			if (deadly && people.length) reap(v, people, people.length, "last");
			else say(v, "The fever has passed", "good");
			for (const h of v.houses) h.sick = void 0;
			v.fever = null;
		}
	}
	const thick = v.magma?.ash ?? (v.polluted && !sealed(v) ? v.polluted.smog : null);
	if (thick) {
		const { peak, to, deadly } = thick;
		if (v.hour === peak) say(v, "The air is too thick to breathe", "sad");
		if (v.hour > peak && v.hour < to - 8) {
			if (deadly) {
				if (v.hour > peak + 12) reap(v, people, people.length * .16 + .06, "ash");
				const left = living(v);
				if (left.length && left.every((p) => v.hour - p.born < 378)) for (const p of left) die(v, p);
			} else if (people.length > Math.max(5, spared(v, thick, .9))) reap(v, people, people.length * .0016, "ash");
		}
		if (v.empty !== null) return;
	}
	if (v.sea) storm(v);
	if (v.storm) {
		if (v.hour > v.storm.to + 6 && drifts(v) < .08) once(v, `out${v.storm.from}`, "They have dug themselves out", "good");
		if (v.hour > v.storm.to + 120) v.storm = null;
	}
	if (v.high) {
		const { from, peak, to } = v.high;
		if (v.hour > from + 20 && v.hour <= peak + 6 && v.hour % 5 === 0) {
			const taken = v.washed.filter((o) => o.hour >= from).length;
			const deep = v.houses.filter((h) => h.burning === void 0 && depth(v, at(v.plots[h.plot].x, v.plots[h.plot].y + 1)) > .4);
			if (deep.length && v.houses.length > 1 && taken < Math.max(1, Math.floor((v.houses.length + taken) * .3))) {
				carryOff(v, deep.reduce((a, b) => depth(v, at(v.plots[b.plot].x, v.plots[b.plot].y + 1)) > depth(v, at(v.plots[a.plot].x, v.plots[a.plot].y + 1)) ? b : a));
				once(v, `washed${from}`, "A house is washed away", "water");
			}
		}
		if (v.hour === peak && v.phase === "gold") washOut(v);
		if (v.hour === peak) v.farms.forEach((f) => {
			if (f.opened !== null && f.cells.some((c) => wet(v, at(...c)))) sow(f, to);
		});
		if (v.hour >= to - (to - peak) * .3) once(v, `ebb${from}`, "The water goes down", "good");
		if (v.hour >= to) v.high = null;
	}
}
/** Nobody lives here now. The weather gets in, until someone else finds the place. */
function wait(v) {
	const gone = v.hour - v.empty;
	v.houses.forEach((h, n) => {
		h.sick = void 0;
		if (gone > 8 + n && !h.worn) h.worn = noise(v.seed, "roof", h.plot) < .4 && n ? 2 : 1;
	});
	if (gone > 24) for (const f of v.farms) f.weeds = f.opened !== null;
	if (gone < (2.1 + noise(v.seed, "found") * .7) * 24) return;
	v.empty = null;
	v.again++;
	v.food = 5;
	arrive(v);
	arrive(v);
	if (v.houses.length) {
		v.houses[0].worn = 0;
		living(v).forEach((p) => {
			p.home = v.houses[0].plot;
		});
	}
	v.nextEvent = v.hour + 144;
	say(v, "A new family moves in", "good");
}
var NUMBERS = [
	"Nobody",
	"One",
	"Two",
	"Three",
	"Four",
	"Five",
	"Six",
	"Seven",
	"Eight",
	"Nine",
	"Ten",
	"Eleven",
	"Twelve"
];
/** It's a ruin already. Pieces keep coming down, until one day all of it does. */
function ruin(v) {
	const { ruin: name, groans, worn: [from, told] } = wordsOf(v);
	if (v.fell === null) {
		const worn = from + Math.floor(Math.min(1, v.hour / v.falls) * 7) * .026;
		if (worn > v.fallen) {
			v.fallen = worn;
			if (worn > told) once(v, "pieces", `The ${name} is breaking apart`, "bad");
		}
		const due = v.falls + (v.phase === "build" ? 0 : 9 * LONG * 24);
		if (v.groaned === null && (v.hour >= due - 20 && (!troubled(v) || v.hour > due + 72) || progress(v) > .48)) {
			v.groaned = v.hour;
			if (v.empty === null) say(v, groans, "bad");
		}
		if (v.groaned !== null && v.hour >= v.groaned + 20 && v.hour % 24 > 8 && v.hour % 24 < 17) topple(v);
		return;
	}
	if (v.sea) return;
	const since = v.hour - v.fell;
	if (v.quarter === null && !v.magma && !v.polluted && cleared(v) >= v.rubble.length) {
		const q = newQuarter(v.seed, v, v.rubble, v.old, v.trails?.flatMap((t) => t.cells));
		v.quarter = v.plots.length;
		v.plots = [...v.plots, ...q.plots];
		v.paths = [...v.paths, ...q.paths];
		v.lanes = [...v.lanes, ...q.lanes];
	}
	if (since === 30 && v.empty === null) say(v, "They clear the rubble", "good", "clear");
}
/** How many tiles of rubble may have been cleared by now. It starts after a day of grief. */
var cleared = (v) => v.fell === null ? 0 : Math.min(v.rubble.length, Math.max(0, Math.floor((v.hour - v.fell - 26) / 216 * v.rubble.length)));
function topple(v) {
	const old = v.standing[0];
	if (!old || v.fell !== null) return;
	v.fell = v.hour;
	v.fallen = 1;
	v.heaps = v.sea ? [] : heaps(v.magma || v.polluted ? shards(v) : rubbleOf(old, v.way, v.site), old);
	v.rubble = v.heaps.flat();
	for (const c of v.rubble) fell(v, at(...c), true);
	v.standing = [];
	const { falls, kills: [deadly, share] } = wordsOf(v);
	say(v, falls, "bad");
	const under = v.sea ? new Set(Array.from({ length: 770 }, (_, i) => i).filter((i) => struck(old, i % 35, Math.floor(i / 35)))) : new Set(v.rubble.map((c) => at(...c)));
	const hit = v.houses.filter((h) => {
		const p = v.plots[h.plot];
		return HOUSE$1.filter(([a, b]) => under.has(at(p.x + a, p.y + b))).length >= 2;
	});
	const people = living(v);
	const most = Math.min(people.length - Math.min(4, people.length), Math.ceil(people.length * share));
	const home = people.filter((p) => hit.some((h) => h.plot === p.home) && roll(v, "under", p.id) < deadly);
	const near = people.filter((p) => !home.includes(p) && years(v, p) === "grown").sort((a, b) => roll(v, "near", a.id) - roll(v, "near", b.id)).slice(0, people.length > 14 ? 2 + Math.floor(roll(v, "passing") * 4) : people.length > 6 ? 1 : 0);
	const dead = [...home, ...near].slice(0, Math.max(0, most));
	v.crushed = dead.map((p) => p.id);
	v.flat = hit.map((h) => ({
		plot: h.plot,
		hour: v.hour
	}));
	v.houses = v.houses.filter((h) => !hit.includes(h));
	for (const p of dead) die(v, p);
	for (const p of rehome(v, hit.map((h) => h.plot))) p.soot = v.hour + 48;
	if (dead.length) say(v, `${NUMBERS[dead.length] ?? dead.length} ${dead.length === 1 ? "dies" : "die"} ${v.sea ? "when it falls" : "in the rubble"}`, "sad", "rubble");
	if (v.sea) wreck(v);
	v.nextEvent = Math.max(v.nextEvent, v.hour + 120);
}
function enter(v, phase) {
	v.phase = phase;
	v.since = v.hour;
	if (v.wild && phase !== "gold") {
		if (phase === "build") awaken(v);
		if (phase === "flood") finish(v);
		if (phase === "after") v.peak = living(v).length;
		return;
	}
	if (phase === "build") say(v, wordsOf(v).cut, "gold", "quarry");
	if (phase === "gold") {
		if (v.fever) v.fever.deadly = false;
		v.food = 6.5;
	}
	if (phase === "flood") {
		v.blight = v.fever = null;
		for (const h of v.houses) h.sick = void 0;
		calm(v);
		if (v.sand) v.sand.siege = v.sand.under = null;
	}
	if (phase === "gold") {
		say(v, wordsOf(v).done, "gold", v.polluted ? "built:1" : void 0);
		if (v.sea) regarden(v);
		if (v.magma) redraw(v);
		if (v.polluted) moveIn(v);
		markOut(v);
		v.nextEvent = v.hour + 192;
	}
	if (v.sea) {
		if (phase === "flood") say(v, "The sea is going out", "water", "bare");
		return;
	}
	if (v.polluted) {
		if (phase === "flood") burst(v);
		return;
	}
	if (v.magma) {
		if (phase === "flood") say(v, "The furnace burns too well", "bad");
		if (phase === "after") {
			v.cold = {
				from: v.hour,
				peak: v.hour + 72,
				to: v.hour + 2376,
				deadly: false
			};
			say(v, "The first snow falls", "sad");
		}
		return;
	}
	if (phase === "flood") {
		v.saved = living(v).filter((p) => {
			const y = years(v, p);
			return y === "grown" || y === "old";
		}).sort((a, b) => noise(v.seed, "saved", a.id) - noise(v.seed, "saved", b.id)).slice(0, 16).map((p) => p.id);
		say(v, "It has begun to rain", "water");
	}
	if (phase === "after") say(v, "The pyramid is an island", "water");
}
/** Paths to whatever is new, and wood for what comes next. */
function works(v) {
	tread(v);
	timber(v);
}
/** Moves the world on by one hour. */
function step(v) {
	v.hour++;
	const days = (v.hour - v.since) / 24;
	if (v.sea && v.phase === "grow" && !parting(v)) return;
	if (v.hour === 48 && ageOf(v) === "land" && !v.arid) say(v, "The jungle turns to dust", "sad", "sand");
	if (v.wild && (v.phase === "grow" || v.phase === "build")) {
		const next = wild(v);
		if (next) {
			enter(v, next);
			return;
		}
	}
	if (v.phase === "grow" || v.phase === "build") {
		if (!v.wild) ruin(v);
		winter(v);
		burn(v);
		if (v.sea) perils(v);
		if (v.magma) stir(v);
		if (v.polluted) weather(v);
		if (ageOf(v) === "land") sands(v);
		if (v.empty !== null) {
			wait(v);
			return;
		}
		families(v);
		eat(v);
		homes(v);
		works(v);
		suffer(v);
		season(v);
		if (v.empty !== null) return;
		if (v.hour >= v.nextEvent && !troubled(v) && progress(v) < .95 && !(v.sea && v.groaned !== null && v.fell === null)) choose(v);
		if (!v.wild) haul(v);
		else for (const [part, id, text] of wordsOf(v).marks) if (progress(v) > part) once(v, id, text, "bad");
		return;
	}
	if (v.phase === "gold") {
		families(v);
		v.food = Math.min(6.5, v.food + .03);
		if (v.magma || v.polluted || v.wild) works(v);
		if (v.stays === void 0) adopt(v);
		moveOut(v);
		homes(v);
		winter(v);
		burn(v);
		suffer(v);
		season(v);
		if (v.sea) perils(v);
		else if (v.magma) stir(v);
		else if (!v.polluted && !v.wild) sands(v);
		if (v.hour >= v.nextEvent && days < LASTS.gold - 1.5 && !troubled(v) && !battered(v)) choose(v);
		const part = days / LONG;
		const over = days >= LASTS.gold + (raging(v) || harsh(v) > .4 ? 1.5 : 0) && !(v.wild && v.blaze);
		if (v.sea) {
			bloom(v, part);
			if (over) enter(v, "flood");
			return;
		}
		if (v.wild) {
			tend(v, part);
			if (over) enter(v, "build");
			return;
		}
		if (v.polluted) {
			flourish(v, part);
			if (over) enter(v, "flood");
			return;
		}
		if (v.magma) {
			glow(v, part);
			if (over) enter(v, "flood");
			return;
		}
		v.rings = Math.max(0, part - .1) * PAVES;
		if (part > .6) once(v, "straight", "The streets are straightened", "gold", "ring:3");
		if (part > 1.8) once(v, "gardens", "Gardens open to everyone", "gold", "ring:5");
		if (part > 4.6) once(v, "golden", "The golden age", "gold", "ring:last");
		if (days > LASTS.gold - .8) once(v, "clouds", "Dark clouds in the west", "water");
		if (over) enter(v, "flood");
		return;
	}
	burn(v);
	winter(v);
	if (v.cold && v.hour >= v.cold.to) v.cold = null;
	if (v.wild) {
		if (v.phase === "flood") {
			const long = v.wild.end === "fire" ? 4 : 4.5;
			fall(v, days / long);
			if (days >= long) enter(v, "after");
		} else if (v.wild.end === "fire") {
			v.food = Math.max(v.food, 3);
			families(v);
			homes(v);
			works(v);
			rebuild(v, days);
		} else abandon(v, days);
		return;
	}
	if (v.polluted) {
		if (v.phase === "flood") {
			erupt(v, days / LASTS.flood);
			if (days >= LASTS.flood) enter(v, "after");
		} else {
			settle$1(v, days);
			replant(v, days);
		}
		return;
	}
	if (v.magma) {
		if (v.phase === "flood") {
			dim(v, days / LASTS.flood);
			if (days >= LASTS.flood) enter(v, "after");
		} else {
			v.magma.gloom = 1;
			wander(v, days);
		}
		return;
	}
	if (v.sea) {
		if (v.phase === "flood") {
			v.sea.dry = days / LASTS.flood;
			if (v.sea.dry > .55) once(v, "aground", "The boats lie on the sand", "sad", "aground");
			if (v.sea.dry > .8) once(v, "smoke", "The mountain is smoking", "bad");
		} else {
			v.sea.dry = 1;
			if (days > .45) once(v, "leave", "Most leave to find green land", "sad", "leave");
			leave(v, days);
			return;
		}
		if (days >= LASTS[v.phase]) enter(v, "after");
		return;
	}
	if (v.phase === "flood") {
		const f = days / LASTS.flood;
		v.water = Math.max(0, (f - .12) / .88);
		if (f > .5) once(v, "rain", "The rain will not stop", "water");
		if (f > .3) once(v, "flee", "They climb the pyramid", "sad", "climb");
		if (f > .8) once(v, "rafts", "They lash rafts together", "good", "raft");
		if (f > .4) {
			const people = living(v).filter((p) => !v.saved.includes(p.id));
			if (people.length) reap(v, people, f > .97 ? people.length : people.length * .034 + .2, "water");
		}
	}
	if (v.phase === "after") {
		if (days > 1.2) once(v, "next", "The age of water", "water");
		return;
	}
	if (days >= LASTS[v.phase]) enter(v, PHASES[PHASES.indexOf(v.phase) + 1]);
}
/** The golden age on the water: the town is taken up, and gardens are laid in its place. */
function bloom(v, part) {
	v.rings = Math.max(0, part - .1) * BRISK;
	if (part > .4) once(v, "planks", "The old planks come up", "gold", "lifted");
	if (part > 1) once(v, "isles", "They plant gardens on the sea", "gold", "isles:3");
	if (part > 4) once(v, "bridges", "Bridges join the gardens", "gold", "spans:4");
	if (part > 6) once(v, "golden", "A garden on the sea", "gold", "isles:all");
}
/** They plow the rich ground a lake leaves behind. */
function replant(v, days) {
	if (v.polluted.drains === null || days % 2 || days < 4 || days > 11) return;
	const cells = newBed(v);
	if (!cells) return;
	v.farms.push({
		cells,
		canal: -1,
		reach: 0,
		opened: v.hour,
		sown: v.hour,
		ripens: ROUND * .6,
		turn: noise(v.seed, "turn", days),
		weeds: false
	});
}
/** True once the next age is ready to take over. */
var over = (v) => v.phase === "after" && v.hour - v.since > (v.wild ? LONGEST(v) : v.polluted ? v.polluted.drains === null ? SETTLES.water : SETTLES.green : LASTS.after) * 24;
// src/city/magma.ts
var planOf$2 = (v) => layMagma(v.seed, v.old);
/** The age of magma begins on the dry sea bed, with whoever hasn't left. */
function newMagma(from) {
	const old = { ...from.site };
	const plan = layMagma(from.seed, old);
	const hour = 24 + from.hour % 24;
	const v = blank(from.seed, plan, hour);
	const shift = hour - from.hour;
	v.people = living(from).slice(0, 7).map((p) => ({
		id: p.id,
		born: p.born + shift,
		home: 0
	}));
	v.born = from.born;
	v.old = old;
	v.standing = [old];
	v.fallen = .08;
	v.peak = v.people.length;
	v.founded = hour;
	v.magma = {
		before: from.wild ? null : from.old ?? null,
		flows: [],
		way: 0,
		shift: hour + Math.round((12 + noise(v.seed, "shift") * 6) * 24),
		open: plan.springs.map((_, k) => k < 2 ? 0 : null),
		ash: null,
		crack: null,
		rocks: null,
		left: [],
		strip: [],
		digs: [],
		raises: [],
		gloom: 0
	};
	v.nextEvent = hour + Math.round((6 + noise(v.seed, "early") * 1.4) * 24);
	say(v, `${NUMBERS[v.people.length] ?? "They"} shelter${v.people.length === 1 ? "s" : ""} by the ${v.old?.kind === "tree" ? "burnt tree" : "ring"}`, "good", "shelter");
	return v;
}
/** When a tile of a flow is reached, and when it goes cold. */
var reached = (f, k) => f.from + k * f.pace;
var cooled = (f, k) => f.stop === null ? 1e400 : Math.max(reached(f, k), f.stop) + 6 + k * f.pace * .6;
/** The ground at any moment: hours since lava came to each tile, or -1 if there is none, and hours since it went cold. */
function lava(v, hour = v.hour) {
	const hot = (/* @__PURE__ */ new Float32Array(770)).fill(-1);
	const cold = (/* @__PURE__ */ new Float32Array(770)).fill(-1);
	for (const f of v.magma?.flows ?? v.polluted?.flows ?? []) f.cells.forEach((i, k) => {
		if (f.stop !== null && reached(f, k) > f.stop + 4) return;
		const since = hour - reached(f, k);
		if (since < 0) return;
		const past = hour - cooled(f, k);
		if (past < 0) hot[i] = Math.max(hot[i], since);
		else if (past < 216 && (cold[i] < 0 || past < cold[i])) cold[i] = past;
	});
	return {
		hot,
		cold
	};
}
/** Is there lava here, or has there been lately? */
var burnt = (v) => {
	const { hot, cold } = lava(v, v.hour + 8);
	return (i) => hot[i] >= 0 || cold[i] >= 0 && cold[i] < 120;
};
var bursting = (v) => v.magma?.flows.find((f) => f.kind === "burst" && (f.stop === null || v.hour < f.stop)) ?? null;
function pour(flows, hour, kind, cells, pace) {
	const f = {
		kind,
		cells: cells.map((c) => at(...c)),
		from: hour,
		pace,
		stop: null
	};
	flows.push(f);
	return f;
}
/** What the mountain does by itself: one river, now and then another, and never the same way for long. */
function rivers(v) {
	const m = v.magma;
	const plan = planOf$2(v);
	const age = v.hour - v.founded;
	if (age === 15) {
		pour(m.flows, v.hour, "river", plan.rivers[0], 2);
		once(v, "lava", "Lava comes down the mountain", "bad", "lava");
	}
	if (plan.far && age === 216) pour(m.flows, v.hour, "far", plan.far, 2.5);
	if (v.hour >= m.shift && !bursting(v) && v.empty === null) {
		m.shift = v.hour + Math.round((13 + roll(v, "shift") * 6) * 24);
		if (plan.rivers.length > 1) {
			for (const f of m.flows) if (f.kind === "river" && f.stop === null) f.stop = v.hour;
			m.way = (m.way + 1) % plan.rivers.length;
			pour(m.flows, v.hour, "river", plan.rivers[m.way], 2);
			say(v, "The lava finds a new path", "bad", "river");
		}
		const other = m.flows.find((f) => f.kind === "far" && f.stop === null);
		if (other) other.stop = v.hour;
		else if (plan.far) pour(m.flows, v.hour, "far", plan.far, 2.5);
	}
	m.flows = m.flows.filter((f) => !spent(v, f));
}
/** Has all of it gone cold, and worn away? */
var spent = (v, f) => f.stop !== null && v.hour >= cooled(f, f.cells.length - 1) + 216;
/** Lava breaks out of its bed and comes toward the houses. They pile stones in its way, and more often than not it takes a house all the same. */
function breakout(v) {
	const { hot } = lava(v);
	const plan = planOf$2(v);
	const from = canals(v);
	const led = new Set(from.map((c) => at(...c)));
	for (let i = 140; i < 770; i++) if (hot[i] > 2) from.push([i % 35, Math.floor(i / 35)]);
	if (!from.length) return false;
	const homes = sound(v).filter((h) => h.burning === void 0);
	const fields = new Set(v.farms.flatMap((f) => f.opened === null ? [] : f.cells).map((c) => at(...c)));
	const graves = new Set(v.graves.slice(0, v.yard.length).map((c) => at(...c)));
	const walls = new Set(v.houses.flatMap((h) => HOUSE$1.map(([a, b]) => at(v.plots[h.plot].x + a, v.plots[h.plot].y + b))));
	const { store, pot } = plan;
	const shut = (x, y) => y < 4 || led.has(at(x, y)) || ring(v.site, x, y) <= 1 || v.standing.some((o) => ring(o, x, y) === 0) || plan.springs.some(([a, b]) => x >= a && x < a + 3 && y >= b && y < b + 2) || fields.has(at(x, y)) || graves.has(at(x, y)) || x === pot[0] && y === pot[1] || x >= store.x && x < store.x + 2 && y >= store.y && y < store.y + 2;
	const near = homes.map((h) => {
		const p = v.plots[h.plot];
		const start = closest(from, [p.x, p.y]);
		return {
			h,
			start,
			far: span(start[0] - p.x, start[1] - p.y)
		};
	}).filter((o) => o.far < 15).sort((a, b) => a.far - b.far || a.h.plot - b.h.plot);
	for (const { h, start } of near.slice(0, 5)) {
		const p = v.plots[h.plot];
		const own = new Set(HOUSE$1.map(([a, b]) => at(p.x + a, p.y + b)));
		const goal = closest(HOUSE$1.map(([a, b]) => [p.x + a, p.y + b]), start);
		const whole = route(v.seed + v.hour, start, goal, (x, y) => shut(x, y) || walls.has(at(x, y)) && !own.has(at(x, y)), /* @__PURE__ */ new Set());
		if (!whole) continue;
		const path = whole.slice(1).filter((c) => !own.has(at(...c)) && !(hot[at(...c)] >= 0));
		if (path.length < 3 || path.length > 15) continue;
		const takes = living(v).length >= 9 && v.houses.length > 4 && roll(v, "takes") < .55;
		const cells = takes ? [...path, ...HOUSE$1.map(([a, b]) => [p.x + a, p.y + b]).sort((a, b) => span(a[0] - goal[0], a[1] - goal[1]) - span(b[0] - goal[0], b[1] - goal[1]))] : path.slice(0, Math.max(2, path.length - 2));
		const f = pour(v.magma.flows, v.hour, "burst", cells, 4);
		const tip = cells[takes ? path.length - 1 : cells.length - 1];
		const ahead = takes ? path[path.length - 1] : path[cells.length];
		const mine = new Set(f.cells);
		f.dikes = [ahead, ...SIDES.map(([a, b]) => [tip[0] + a, tip[1] + b])].filter(([x, y]) => x >= 0 && x < 35 && y < 22 && !shut(x, y) && !mine.has(at(x, y)) && !walls.has(at(x, y))).map((c) => at(...c)).filter((i, k, all) => all.indexOf(i) === k);
		if (takes) f.plot = h.plot;
		say(v, "The lava breaks out!", "bad", "burst");
		return true;
	}
	return false;
}
function bursts(v) {
	const f = bursting(v);
	if (!f) return;
	const road = f.cells.length - (f.plot === void 0 ? 0 : 4);
	if (f.plot !== void 0 && v.hour === f.from + road * f.pace) {
		const h = v.houses.find((o) => o.plot === f.plot && o.burning === void 0);
		if (h) {
			h.burning = v.hour + 4 * f.pace + 3;
			for (const p of living(v)) if (p.home === h.plot) p.soot = v.hour + 24;
			say(v, "The lava takes a house", "bad", `taken:${f.plot}`);
		}
	}
	if (v.hour >= f.from + f.cells.length * f.pace + 14) {
		f.stop = v.hour;
		if (f.plot === void 0) say(v, "The stones hold it back", "good", "dike");
		else say(v, "The lava turns to stone", "good", "cools");
	}
}
/** How thick the ash is falling, from 0 to 1. */
var ashen = (v) => strength(v, v.magma?.ash);
function ashfall(v) {
	const deadly = living(v).length < 14 && !v.again && noise(v.seed, "choke") < .33;
	v.magma.ash = {
		from: v.hour,
		peak: v.hour + 26,
		to: v.hour + 26 + 44,
		deadly
	};
	say(v, "Ash falls like snow", "sad", "ash");
}
/** The ground splits. Houses beside the crack fall in. */
function quake(v) {
	const m = v.magma;
	const plan = planOf$2(v);
	const homes = sound(v).filter((h) => h.burning === void 0);
	const seat = homes.length ? v.plots[homes[Math.floor(roll(v, "seat") * homes.length)].plot] : v.plots[0];
	const led = new Set(canals(v).map((c) => at(...c)));
	const no = (x, y) => y < 4 || led.has(at(x, y)) || ring(v.site, x, y) === 0 || v.standing.some((o) => ring(o, x, y) === 0) || plan.springs.some(([a, b]) => x >= a && x < a + 3 && y >= b && y < b + 2) || v.graves.some((g) => g[0] === x && g[1] === y);
	const way = roll(v, "lean") < .5 ? 1 : -1;
	const arms = [];
	for (const side of [-1, 1]) {
		let [x, y] = [seat.x + (way > 0 ? 2 : -1), seat.y + 1];
		const long = 6 + Math.floor(roll(v, "long", side) * 6);
		const arm = [];
		for (let k = 0; k < long; k++) {
			if (x < 0 || x >= 35 || y >= 22 || no(x, y)) break;
			if (k || side > 0) arm.push(at(x, y));
			if (roll(v, "jag", side, k) < .55) x += side * way;
			else y += side;
		}
		arms.push(arm);
	}
	m.crack = {
		hour: v.hour,
		cells: [...arms[0].reverse(), ...arms[1]]
	};
	const split = new Set(m.crack.cells);
	const beside = (h) => HOUSE$1.some(([a, b]) => {
		const [x, y] = [v.plots[h.plot].x + a, v.plots[h.plot].y + b];
		return [
			[0, 0],
			[1, 0],
			[-1, 0]
		].some(([c, d]) => split.has(at(x + c, y + d)));
	});
	const most = v.houses.length < 5 ? 0 : v.houses.length < 10 ? 1 : 2;
	const hit = homes.filter(beside).slice(0, most);
	v.flat = hit.map((h) => ({
		plot: h.plot,
		hour: v.hour
	}));
	v.houses = v.houses.filter((h) => !hit.includes(h));
	say(v, "The ground splits open!", "bad");
	const lived = living(v).filter((p) => hit.some((h) => h.plot === p.home));
	const dead = living(v).length > 20 ? lived.filter((p) => roll(v, "under", p.id) < .16).slice(0, 2) : [];
	for (const p of dead) die(v, p);
	for (const p of rehome(v, hit.map((h) => h.plot))) p.soot = v.hour + 24;
	if (hit.length) say(v, hit.length > 1 ? "Two houses fall in" : "A house falls in", "sad");
}
/** Burning stones out of the mountain. Most hit nothing. */
function volley(v) {
	const plan = planOf$2(v);
	const lands = [];
	const homes = sound(v).filter((h) => h.burning === void 0);
	const walls = new Set(v.houses.flatMap((h) => HOUSE$1.map(([a, b]) => at(v.plots[h.plot].x + a, v.plots[h.plot].y + b))));
	const c = v.plots[0];
	for (let k = 0; k < 40 && lands.length < 5; k++) {
		const [x, y] = [Math.floor(c.x + (roll(v, "rx", k) - .5) * 24), Math.floor(c.y + (roll(v, "ry", k) - .5) * 15)];
		if (x < 0 || x >= 35 || y < 5 || y >= 22 || walls.has(at(x, y)) || ring(v.site, x, y) === 0 || v.standing.some((o) => ring(o, x, y) === 0) || plan.springs.some(([a, b]) => x >= a && x < a + 3 && y >= b && y < b + 2) || lands.some((o) => span(o.i % 35 - x, Math.floor(o.i / 35) - y) < 3)) continue;
		lands.push({
			i: at(x, y),
			hour: v.hour + 4 + lands.length * 4
		});
	}
	if (homes.length > 3 && lands.length > 2 && roll(v, "roof") < .6) {
		const h = homes[Math.floor(roll(v, "which") * homes.length)];
		lands[2] = {
			...lands[2],
			plot: h.plot,
			i: at(v.plots[h.plot].x, v.plots[h.plot].y)
		};
	}
	v.magma.rocks = {
		from: v.hour,
		lands
	};
	say(v, "Burning stones fall from the sky", "bad", "rock");
}
/** Another spring opens, and with it ground that can be planted. */
function geyser(v) {
	const k = v.magma.open.indexOf(null);
	if (k < 0) return false;
	v.magma.open[k] = v.hour;
	say(v, "A hot spring bursts open", "good", `spring:${k}`);
	return true;
}
/** Can this field be watered yet? */
var watery = (v, n) => {
	const o = v.magma.open[planOf$2(v).watered[n]];
	return o !== null && o !== void 0 && v.hour > o + 10;
};
/** Is this ground free of lava, cracks and stones for long enough to build on? */
function buildable(v) {
	const hot = burnt(v);
	const shut = /* @__PURE__ */ new Set([
		...v.magma.crack?.cells ?? [],
		...v.magma.flows.flatMap((f) => f.dikes ?? []),
		...v.standing.flatMap((o) => {
			const [w, h] = SIZE[o.kind];
			return Array.from({ length: w * h }, (_, i) => at(o.x + i % w, o.y + Math.floor(i / w)));
		})
	]);
	return (x, y) => !hot(at(x, y)) && !shut.has(at(x, y));
}
/** One hour of the mountain's life. */
function stir(v) {
	const m = v.magma;
	const golden = v.phase === "gold";
	if (!golden) rivers(v);
	bursts(v);
	for (const o of m.rocks?.lands ?? []) if (o.hour === v.hour && o.plot !== void 0) {
		const h = v.houses.find((q) => q.plot === o.plot && q.burning === void 0);
		if (h && v.empty === null) {
			kindle(v, h);
			say(v, "A house is on fire!", "bad");
		}
	}
	if (m.rocks && v.hour > m.rocks.from + 144) m.rocks = null;
	if (m.crack && v.hour > m.crack.hour + 192) m.crack = null;
	if (m.ash) {
		if (v.hour === m.ash.to && v.empty === null) say(v, "They sweep up the ash", "good", "sweep");
		if (v.hour > m.ash.to + 120) m.ash = null;
	}
	if (!golden && v.empty === null && living(v).length > 10 && v.hour % 72 === 0 && v.farms.every((f, n) => f.opened !== null && !f.weeds || !watery(v, n))) geyser(v);
}
function shards(v) {
	const old = v.old;
	const springs = v.magma ? planOf$2(v).springs : [];
	const [w, h] = SIZE[old.kind];
	const out = [];
	for (let y = old.y - 1; y <= old.y + h; y++) for (let x = old.x - 3; x < old.x + w + 3; x++) {
		if (x < 0 || x >= 35 || y < 4 || y >= 22 || v.magma && ring(v.site, x, y) === 0 || springs.some(([a, b]) => x >= a && x < a + 3 && y >= b && y < b + 2)) continue;
		const r = ring(old, x, y);
		const side = v.way > 0 ? x >= old.x + w : x < old.x;
		if (r === 0 || r === 1 && noise("edge", x, y) < .7 || side && y >= old.y && y < old.y + h && r <= 3 - (noise("spill", x, y) < .5 ? 1 : 0)) out.push([x, y]);
	}
	return out;
}
/** When each part of the golden city is begun, in thirds of its days. */
var DIGS = [
	.15,
	.5,
	.9,
	1.5,
	1.7,
	2.6,
	2.8
];
/** Hours of golden time until lava is let into each canal. */
var LETS = [
	1.3,
	1.7,
	2.1,
	2.9,
	3.1,
	4.2,
	4.4
];
/** Every tile of the canals that lava runs in by now. */
var canals = (v) => v.phase === "gold" ? planOf$2(v).ducts.flatMap((d, n) => v.rings > LETS[n] + 1.2 ? d.cells : []) : [];
/** Everything is decided the day the furnace is finished: the old houses in the way of a canal or a new house come down first. */
function redraw(v) {
	const m = v.magma;
	const plan = planOf$2(v);
	for (const f of m.flows) if (f.stop === null) f.stop = v.hour;
	m.ash = m.rocks = m.crack = null;
	m.digs = DIGS;
	m.raises = plan.homes.map((_, k) => 1 + k * .32);
	m.strip = [...v.houses].reverse().map((h, n) => {
		const p = v.plots[h.plot];
		let step = 1.4 + n / Math.max(1, v.houses.length) * 2.6;
		plan.ducts.forEach((c, k) => {
			if (HOUSE$1.some(([a, b]) => away(c.line, p.x + a + .5, p.y + b + .5) < c.half + .9)) step = Math.min(step, Math.max(.05, DIGS[k] - .4));
		});
		plan.homes.forEach(([x, y], k) => {
			if (Math.abs(x - p.x) < 2.2 && Math.abs(y - p.y) < 2.4) step = Math.min(step, Math.max(.05, m.raises[k] - .4));
		});
		return {
			plot: h.plot,
			step
		};
	}).sort((a, b) => a.step - b.step || a.plot - b.plot);
}
/** One hour of the golden age of magma. */
function glow(v, part) {
	const m = v.magma;
	v.rings = part;
	m.flows = m.flows.filter((f) => !spent(v, f));
	if (part > .12) once(v, "still", "The river of lava goes still", "gold", "still");
	if (part > .4) once(v, "dig", "They dig canals for the lava", "gold", "dug:0");
	if (part > 1.35) once(v, "breathes", "The furnace breathes", "gold", "filled:0");
	if (part > 2.4) once(v, "pale", "Pale houses on black rock", "gold", "homes:3");
	if (part > 5.4) once(v, "lanterns", "The lantern festival", "gold", "lanterns");
	if (part > 7.5) once(v, "golden", "Mushrooms light the night", "gold", "shows");
}
/** The furnace burned too well. */
function dim(v, f) {
	v.magma.gloom = Math.max(0, Math.min(1, f));
	if (f > .4) once(v, "gray", "The mushrooms turn gray", "sad", "gray");
	if (f > .62) once(v, "sun", "Ash has covered the sun", "sad");
	if (f > .85) once(v, "dark", "The canals go dark", "sad", "dark");
}
/** They pack up and go, a few at a time. */
function wander(v, days) {
	if (days > .5) once(v, "leave", "They leave to find the sun", "sad", "leave");
	setOut(v, v.magma, days, 0);
}
/** People walk off by daylight, a few more every hour, until only this many are left after about four days. */
function setOut(v, from, days, few) {
	const people = living(v);
	from.left = from.left.filter((o) => v.hour - o.hour < 24);
	if (!people.length || (v.hour % 24 < 5 || v.hour % 24 > 20) && days < 3.7) return;
	const stay = days > 3.7 ? few : Math.max(few, Math.ceil(v.peak * (1 - Math.max(0, (days - .4) / 3))));
	if (people.length <= stay) return;
	for (const p of [...people].sort((a, b) => noise(v.seed, "goes", a.id) - noise(v.seed, "goes", b.id)).slice(0, people.length - stay)) {
		v.people[v.people.indexOf(p)] = null;
		from.left.push({
			id: p.id,
			hour: v.hour
		});
	}
	while (v.people.length && v.people[v.people.length - 1] === null) v.people.pop();
}
// src/city/golden.ts
/** The most of the houses that may be gone before anything else is allowed to happen. */
var ENOUGH = .2;
var cities = /* @__PURE__ */ new WeakMap();
/** The golden city beside the pyramid. It goes around the graves there were when it was planned. */
function cityOf(v) {
	let g = cities.get(v);
	if (!g) cities.set(v, g = golden(v.seed, v.site, v.standing, v.graves.slice(0, v.kept ?? Math.min(v.graves.length, v.yard.length + 5))));
	return g;
}
/** What the city has on this tile by now, if it has got that far. */
var paved = (v, i) => {
	const g = cityOf(v);
	return g.ring[i] <= v.rings ? g.tiles[i] : null;
};
var known = /* @__PURE__ */ new WeakMap();
function lotsOf(v) {
	let all = known.get(v);
	if (!all) known.set(v, all = plan(v));
	return all;
}
function plan(v) {
	const lot = (x, y, step, look) => ({
		x: Math.max(0, Math.min(33, Math.round(x))),
		y: Math.max(4, Math.min(20, Math.round(y))),
		spot: [x, y],
		step,
		look
	});
	if (v.sea) return planOf$1(v).isles.flatMap((o, n) => o.homes.map(([a, b], k) => lot(o.x + a, o.y + b, v.sea.turns[n] + 4, hash("house", n, k))));
	if (v.magma) return planOf$2(v).homes.map(([x, y], k) => lot(x, y, v.magma.raises[k], k));
	if (v.polluted) return planOf$3(v).rooms.flatMap((r, k) => r.homes.map(([x, y], n) => lot(x, y, v.polluted.wakes[k] + 1.8, k * 2 + n + 1)));
	if (v.wild) return [];
	return cityOf(v).things.filter((o) => o.what === "house").map((o) => lot(o.x, o.y, o.ring + .6, o.look));
}
/** The golden house this plot is for, if it's for one. */
var lotOf = (v, plot) => v.lots === void 0 || plot < v.lots ? void 0 : lotsOf(v)[plot - v.lots];
/** Marks all of it out, on the day the wonder is finished. */
function markOut(v) {
	v.kept = Math.min(v.graves.length, v.yard.length + 5);
	v.stays = v.wild || v.polluted ? sound(v).map((h) => h.plot) : [];
	cities.delete(v);
	known.delete(v);
	const all = lotsOf(v);
	if (!all.length) return;
	v.lots = v.plots.length;
	v.plots = [...v.plots, ...all.map(({ x, y }) => ({
		x,
		y,
		yard: []
	}))];
	v.paths = [...v.paths, ...all.map(() => [])];
}
/** For a world saved in the middle of a golden age, from before its houses had plots: they're all there already. */
function adopt(v) {
	markOut(v);
	for (const plot of due(v)) if (!v.houses.some((h) => h.plot === plot)) v.houses.push({
		plot,
		since: v.hour - 120,
		worn: 0
	});
	v.nextEvent = Math.max(v.nextEvent, v.hour + 48);
}
/** Is it time for this old house to come down? */
function makesWay(v, h) {
	if (v.lots === void 0 || h.plot >= v.lots) return false;
	const strip = (v.sea ?? v.magma)?.strip;
	if (strip) return strip.some((s) => s.plot === h.plot && s.step <= v.rings);
	const p = v.plots[h.plot];
	return !v.polluted && HOUSE$1.some(([a, b]) => paved(v, at(p.x + a, p.y + b)) !== null);
}
/** The old town empties, a house at a time. What's left of each is gone from the books once it has surely been taken down. */
function moveOut(v) {
	for (const h of v.houses) if (h.left === void 0 && makesWay(v, h)) {
		h.left = v.hour;
		rehome(v, [h.plot]);
	}
	v.houses = v.houses.filter((h) => h.left === void 0 || v.hour - h.left < 72);
}
/** Every plot that should have a house on it by now. */
var due = (v) => [...v.stays ?? [], ...v.lots === void 0 ? [] : lotsOf(v).map((_, k) => v.lots + k).filter((k) => lotOf(v, k).step <= v.rings)];
/** The next golden house to build, or to build again. */
function nextLot(v) {
	const good = v.magma ? buildable(v) : () => true;
	return due(v).find((k) => {
		const { x, y } = v.plots[k];
		return !v.houses.some((h) => h.plot === k || Math.abs(v.plots[h.plot].x - x) < 2 && Math.abs(v.plots[h.plot].y - y) < 2 && h.left !== void 0 && v.hour - h.left < 16) && !sunken(v, k) && (!!v.sea || !wet(v, at(x, y + 1))) && HOUSE$1.every(([a, b]) => good(x + a, y + b));
	}) ?? -1;
}
/** Has the golden city lost so much that they should be left in peace for a while? */
function battered(v) {
	const all = due(v);
	return all.filter((k) => !v.houses.some((h) => h.plot === k && !h.worn && h.burning === void 0)).length > all.length * ENOUGH;
}
/** Ground that somebody has to lay again. */
function tear(v, cells) {
	const old = (v.broken ?? []).filter(([, hour]) => v.hour - hour < 144);
	const had = new Set(old.map(([i]) => i));
	const more = cells.filter((i) => !had.has(i));
	v.broken = [...old, ...more.map((i) => [i, v.hour])];
	return more.length;
}
/** High water lifts the paving wherever it stands deep. */
function washOut(v) {
	if (tear(v, Array.from({ length: 630 }, (_, k) => k + 140).filter((i) => /avenue|plaza/.test(paved(v, i) ?? "") && depth(v, i) > .3 && noise(v.hour, "lifts", i % 35 >> 1, Math.floor(i / 35) >> 1) < .6)) > 2) {
		once(v, `streets${v.hour}`, "The water tears up the streets", "bad");
		once(v, `relay${v.hour}`, "They lay the streets again", "good", `relaid:${v.hour}`);
	}
}
// src/city/perils.ts
var SPOUT = 44;
var CROSS = 22;
var DRAW = 16;
var adrift = (v) => {
	const p = v.sea;
	return !!p && !!(p.fog || p.tide || p.spout || p.wave);
};
/** Too wild to be out on the water, or to build. */
var rough = (v) => !!v.sea && (!!v.sea.wave || !!v.sea.spout);
/** How thick the fog is, from 0 to 1. */
function mist(v, hour = v.hour) {
	const f = v.sea?.fog;
	if (!f || hour < f.from || hour >= f.to) return 0;
	return hour < f.peak ? (hour - f.from) / (f.peak - f.from) : Math.min(1, (f.to - hour) / 12);
}
/** Where the waterspout stands, in tiles. */
function spoutAt(v, hour) {
	const s = v.sea?.spout;
	if (!s || hour < s.from || hour > s.to) return null;
	const t = (hour - s.from) / (s.to - s.from);
	const edge = s.way > 0 ? -1.5 : 36.5;
	const out = s.way > 0 ? 36.5 : -1.5;
	const sway = (id) => {
		const k = Math.floor(t * 9);
		const f = t * 9 - k;
		const e = f * f * (3 - 2 * f);
		return (noise(s.from, id, k) * (1 - e) + noise(s.from, id, k + 1) * e - .5) * 2;
	};
	const [q, a, b, c, d] = t < .5 ? [
		t * 2,
		edge,
		s.x,
		s.y0,
		s.y
	] : [
		t * 2 - 1,
		s.x,
		out,
		s.y,
		s.y1
	];
	const e = q * q * (3 - 2 * q);
	const free = Math.min(1, Math.abs(t - .5) * 6);
	return [a + (b - a) * q + sway("sx") * 1.6 * free, Math.max(5, Math.min(21, c + (d - c) * e + sway("sy") * 2.6 * free))];
}
/** How far across the great wave has come, in tiles, or null if it isn't there. */
function front(v, hour) {
	const s = v.sea?.wave;
	if (!s || hour < s.hit || hour > s.hit + CROSS) return null;
	const t = (hour - s.hit) / CROSS * 40 - 2.5;
	return s.way > 0 ? t : 35 - t;
}
var spoilt = (v, i, sown) => !!v.sea?.spoiled?.some((s) => s[0] === i && s[1] >= sown);
var PERIL = {
	fog(v) {
		v.sea.fog = {
			from: v.hour,
			peak: v.hour + 14,
			to: v.hour + 56,
			lost: []
		};
		say(v, "Fog rolls in", "sad", "fogged");
	},
	tide(v) {
		const left = noise(v.seed, v.hour, "shore") < .5;
		v.sea.tide = {
			from: v.hour,
			to: v.hour + 5.6 * 24,
			x: left ? 0 : 34,
			y: 6 + noise(v.seed, v.hour, "where") * 13
		};
		v.blight = {
			from: v.hour + 14,
			peak: v.hour + 44,
			to: v.hour + 148.8,
			deadly: false
		};
		say(v, "The sea turns red", "bad", "red");
	},
	spout(v) {
		const homes = sound(v).filter((h) => h.burning === void 0);
		const h = homes[Math.floor(roll(v, "aim") * homes.length)];
		const p = h ? v.plots[h.plot] : planOf$1(v).store;
		v.sea.spout = {
			from: v.hour,
			to: v.hour + SPOUT,
			way: roll(v, "way") < .5 ? 1 : -1,
			x: p.x + 1,
			y: p.y + 1.6,
			y0: 6 + roll(v, "in") * 13,
			y1: 6 + roll(v, "out") * 13,
			homes: 0
		};
		v.sea.torn = [];
		say(v, "A waterspout!", "bad", "spout");
	},
	wave(v) {
		v.sea.wave = {
			from: v.hour,
			hit: v.hour + DRAW,
			to: v.hour + DRAW + CROSS + 4,
			way: roll(v, "way") < .5 ? 1 : -1,
			homes: 0,
			swept: []
		};
		v.sea.torn = [];
		say(v, "The sea draws back", "water", "drawn");
	}
};
/** Takes planks and gardens away. The store and the fire are lashed down too well. */
function rip(v, hit) {
	const { store, pot } = planOf$1(v);
	const kept = /* @__PURE__ */ new Set([at(...pot), ...HOUSE$1.map(([a, b]) => at(store.x + a, store.y + b))]);
	if (v.phase === "gold") return;
	const off = v.sea.planks.map((p) => p[0]).filter((i) => !kept.has(i) && hit(i % 35, Math.floor(i / 35)));
	if (off.length) {
		const gone = new Set(off);
		v.sea.torn = [.../* @__PURE__ */ new Set([...v.sea.torn, ...off])];
		v.sea.planks = v.sea.planks.filter(([i]) => !gone.has(i));
	}
	const lost = v.farms.flatMap((f) => f.opened === null ? [] : f.cells).filter((c) => hit(...c)).map((c) => at(...c)).filter((i) => !v.sea.spoiled?.some((s) => s[0] === i && v.hour - s[1] < 30));
	if (lost.length) {
		v.sea.spoiled = [...v.sea.spoiled ?? [], ...lost.map((i) => [i, v.hour])];
		v.food = Math.max(Math.min(v.food, 1.8), v.food - lost.length * .04);
	}
}
/** Tears pieces out of the floating gardens, but never from under a house that's still there, nor most of any of them. */
function shred(v, text, hit, only) {
	const kept = new Set(v.houses.filter((h) => h.burning === void 0).flatMap((h) => {
		const p = v.plots[h.plot];
		return [
			0,
			1,
			2
		].flatMap((b) => [0, 1].map((a) => at(p.x + a, p.y + b)));
	}));
	const ripe = new Set(gardens(v));
	const old = new Set(v.broken?.map(([i]) => i));
	for (const o of planOf$1(v).isles) {
		const mine = o.cells.map((c) => at(...c)).filter((i) => ripe.has(i) && (!only || only.has(i)));
		const most = Math.floor(o.cells.length * .4) - mine.filter((i) => old.has(i)).length;
		if (tear(v, mine.filter((i) => !kept.has(i) && !old.has(i) && hit(i % 35, Math.floor(i / 35))).slice(0, Math.max(0, most))) && !v.told.includes(`mend${v.since}:${v.seen.length}`)) {
			once(v, `torn${v.since}:${v.seen.length}`, text, "bad");
			once(v, `mend${v.since}:${v.seen.length}`, "They weave it whole again", "good", `relaid:${v.hour}`);
		}
	}
}
/** Whatever was torn up is to be laid again. */
function mend(v, from) {
	const { torn } = v.sea;
	if (!torn.length || v.phase === "gold") return;
	lay(v, torn.filter((i) => v.fell === null ? !tip(v.old, i % 35, Math.floor(i / 35)) || planOf$1(v).decks[0].some((c) => at(...c) === i) : !struck(v.old, i % 35, Math.floor(i / 35))).map((i) => [i % 35, Math.floor(i / 35)]));
	if (living(v).length) once(v, `mend${from}`, "They mend the walkways", "good", "mended");
}
/** All of it stops at once, for the golden age and for the buttons. */
function calm(v) {
	const s = v.sea;
	if (!s) return;
	if (s.spout || s.wave) mend(v, v.hour);
	s.fog = s.tide = s.spout = s.wave = null;
	s.gale = null;
}
/** One hour of whatever is going on out there. */
function perils(v) {
	const s = v.sea;
	const people = living(v);
	s.spoiled = s.spoiled?.filter(([, hour]) => v.hour - hour < 216);
	if (s.fog) {
		const f = s.fog;
		if (v.hour === f.peak && people.length > 4) {
			f.lost = people.filter((p) => v.hour - p.born > 9 * LONG * 24).sort((a, b) => roll(v, "lost", a.id) - roll(v, "lost", b.id)).slice(0, people.length < 12 ? 1 : 2 + Math.floor(roll(v, "many") * 2)).map((p, k) => ({
				id: p.id,
				back: k > 0 || people.length < 12 || roll(v, "back") > .4
			}));
			say(v, f.lost.length > 1 ? "Boats are lost in the fog" : "A boat is lost in the fog", "bad", "lost");
			once(v, `beacon${f.from}`, "They light beacons for them", "good", "beacon");
		}
		if (v.hour === f.to - 10) {
			for (const o of f.lost) if (!o.back) {
				const p = people.find((q) => q.id === o.id);
				if (p) die(v, p);
			}
		}
		if (v.hour === f.to) say(v, "The fog lifts", "good");
		if (v.hour === f.to + 6) {
			const home = f.lost.filter((o) => o.back).length;
			if (home) say(v, home > 1 ? "The lost boats come home" : "The lost boat comes home", "good", "found");
			if (f.lost.some((o) => !o.back) && living(v).length) say(v, "One boat never comes home", "sad", "strayed");
		}
		if (v.hour > f.to + 30) s.fog = null;
	}
	if (s.tide) {
		if (v.hour === s.tide.from + 30 && people.length) say(v, "Dead fish float up", "sad", "belly");
		if (v.hour === s.tide.to + 12 && people.length) say(v, "The sea runs clear again", "good");
		if (v.hour > s.tide.to + 2.4 * 24) s.tide = null;
	}
	if (s.spout) {
		for (const half of [.5, 0]) {
			const c = spoutAt(v, v.hour - half);
			if (!c) continue;
			const near = (x, y, r) => {
				const [a, b] = [x + .5 - c[0], y + .5 - c[1]];
				return a * a + b * b < r * r;
			};
			rip(v, (x, y) => near(x, y, 1.45));
			for (const h of sound(v)) {
				const p = v.plots[h.plot];
				if (h.burning === void 0 && near(p.x + .5, p.y + .5, 1.7) && s.spout.homes < Math.min(3, Math.floor(sound(v).length / 3))) {
					s.spout.homes++;
					carryOff(v, h, true);
				}
			}
			shred(v, "It tears a garden apart", (x, y) => near(x, y, 1.9));
		}
		if (s.torn.length > 1) once(v, `rip${s.spout.from}`, "It tears the walkways apart", "bad", "ripped");
		if (v.hour >= s.spout.to) {
			if (people.length) say(v, "The waterspout moves on", "good");
			mend(v, s.spout.from);
			s.spout = null;
		}
	}
	if (s.wave) {
		const w = s.wave;
		if (v.hour === w.hit) say(v, "A great wave is coming!", "bad", "crest");
		const [a, b] = [front(v, v.hour - 1), front(v, v.hour)];
		if (b !== null || a !== null) {
			const lo = Math.min(a ?? (w.way > 0 ? -5 : 40), b ?? (w.way > 0 ? 40 : -5));
			const hi = Math.max(a ?? (w.way > 0 ? -5 : 40), b ?? (w.way > 0 ? 40 : -5));
			const over = (x) => x + .5 >= lo && x + .5 < hi;
			rip(v, (x, y) => over(x) && noise(w.from, "smash", x >> 1, y >> 1) * .7 + noise(w.from, "splinter", x, y) * .3 < .46);
			for (const h of sound(v)) {
				const p = v.plots[h.plot];
				if (h.burning !== void 0 || !over(p.x + .5) || w.homes >= Math.floor(sound(v).length * .32) || roll(v, "smash", h.plot) > .42) continue;
				w.homes++;
				const home = people.filter((o) => o.home === h.plot);
				carryOff(v, h, false);
				for (const o of home) if (w.swept.length < Math.max(1, Math.floor(people.length * .06)) && roll(v, "swept", o.id) < .3) {
					w.swept.push({
						id: o.id,
						plot: h.plot
					});
					die(v, o);
				}
			}
			shred(v, "The wave tears the gardens apart", (x, y) => over(x) && noise(w.from, "smash", x >> 1, y >> 1) < .5);
		}
		if (v.hour === w.hit + CROSS + 2 && w.swept.length && living(v).length) say(v, `${NUMBERS[w.swept.length] ?? "Many"} ${w.swept.length === 1 ? "is" : "are"} swept away`, "sad", "swept");
		if (v.hour >= w.to) {
			if (living(v).length) say(v, "The sea settles", "good");
			mend(v, w.from);
			s.wave = null;
		}
	}
}
// src/city/sea.ts
/** How many of them are begun in three days. */
var BRISK = 1.55;
var planOf$1 = (v) => laySea(v.seed, v.old);
/** The age of water begins with whoever is left on the pyramid, or on the rafts beside a broken bubble. */
function newSea(from) {
	const old = { ...from.site };
	const plan = laySea(from.seed, old);
	const hour = 24 + from.hour % 24;
	const v = blank(from.seed, plan, hour);
	const shift = hour - from.hour;
	v.people = living(from).map((p) => ({
		id: p.id,
		born: p.born + shift,
		home: 0
	}));
	v.born = from.born;
	v.old = old;
	v.standing = [old];
	v.fallen = .04;
	v.peak = 5;
	v.founded = hour;
	v.sea = {
		planks: plan.start.map((c) => [at(...c), hour]),
		left: [],
		gale: null,
		torn: [],
		begun: plan.isles.map(() => null),
		turns: [],
		strip: [],
		dry: 0
	};
	if (from.polluted) v.sea.drowned = from.houses.map((h) => [from.plots[h.plot].x, from.plots[h.plot].y]);
	v.nextEvent = hour + Math.round((6 + noise(v.seed, "early") * 1.4) * 24);
	return v;
}
/** How many stay behind at the pyramid. */
var STAY$1 = 5;
/** On the first morning, all but a handful sail on. */
function parting(v) {
	const since = v.hour - v.founded;
	if (since === 5 && living(v).length > STAY$1) {
		depart(v, [...living(v)].sort((a, b) => a.born - b.born || a.id - b.id).slice(0, living(v).length - STAY$1));
		say(v, `Some sail on. ${[
			"Nobody stays",
			"One stays",
			"Two stay",
			"Three stay",
			"Four stay",
			"Five stay"
		][living(v).length]}`, "good", "sail");
	}
	return since > 5;
}
function depart(v, go) {
	for (const p of go) {
		v.people[v.people.indexOf(p)] = null;
		v.sea.left.push({
			id: p.id,
			hour: v.hour
		});
	}
	v.sea.left = v.sea.left.filter((o) => v.hour - o.hour < 24);
	while (v.people.length && v.people[v.people.length - 1] === null) v.people.pop();
}
/** Decides on more planks. Those already there are left as they are. */
function lay(v, cells, hour = v.hour) {
	const there = new Set(v.sea.planks.map((p) => p[0]));
	for (const c of cells) if (!there.has(at(...c))) {
		there.add(at(...c));
		v.sea.planks.push([at(...c), hour]);
	}
}
/** A house needs something to stand on, and a way to get to it. */
function deck(v, plot) {
	lay(v, [...v.paths[plot], ...planOf$1(v).decks[plot]].filter((c) => v.fell === null || !struck(v.old, ...c)));
	reach(v);
}
var galing = (v) => !!v.sea?.gale && v.hour >= v.sea.gale.from && v.hour < v.sea.gale.to;
/** How hard it's blowing, from 0 to 1. */
var blow = (v) => strength(v, v.sea?.gale, v.hour, .5);
function gale(v) {
	v.sea.gale = {
		from: v.hour,
		peak: v.hour + 14,
		to: v.hour + 32,
		deadly: false
	};
	v.sea.torn = [];
	say(v, "A storm is coming", "water");
}
/** The longest stretch of walkway that no house stands on. */
function pier(v) {
	const plan = planOf$1(v);
	const there = new Set(v.sea.planks.map((p) => p[0]));
	const solid = new Set([...plan.decks.flat(), ...plan.start].map((c) => at(...c)));
	let best = [];
	let run = [];
	for (const h of v.houses) {
		run = [];
		for (const c of [...v.paths[h.plot], [-1, -1]]) {
			const i = c[0] < 0 ? -1 : at(...c);
			if (i >= 0 && there.has(i) && !solid.has(i)) {
				run.push(i);
				continue;
			}
			if (run.length > best.length) best = run;
			run = [];
		}
	}
	return best.slice(0, 6);
}
function storm(v) {
	const s = v.sea.gale;
	if (!s) return;
	if (v.hour === s.peak && v.phase === "gold") {
		const all = planOf$1(v).isles.filter((_, n) => n !== planOf$1(v).grave && v.hour > begins(v, n) + 72);
		const c = v.site;
		if (all.length) {
			const o = all.reduce((a, b) => span(b.x - c.x, b.y - c.y) > span(a.x - c.x, a.y - c.y) ? b : a);
			shred(v, "The storm eats into a garden", (x) => x + .5 > o.x === roll(v, "side") < .5, new Set(o.cells.map((q) => at(...q))));
		}
	} else if (v.hour === s.peak) {
		const broken = pier(v);
		if (broken.length > 1) {
			v.sea.torn = broken;
			v.sea.planks = v.sea.planks.filter((p) => !broken.includes(p[0]));
			say(v, "The storm breaks a pier", "bad", "torn");
		}
	}
	if (v.hour === s.peak + 5 && sound(v).length > 5 && roll(v, "house") < .4) {
		const c = v.plots[0];
		carryOff(v, sound(v).filter((o) => o.burning === void 0 && v.hour - o.since > 48).reduce((a, b) => span(v.plots[b.plot].x - c.x, v.plots[b.plot].y - c.y) > span(v.plots[a.plot].x - c.x, v.plots[a.plot].y - c.y) ? b : a, sound(v)[0]));
		say(v, "A house is washed away", "water");
	}
	if (v.hour === s.to) {
		lay(v, v.sea.torn.map((i) => [i % 35, Math.floor(i / 35)]));
		say(v, "The storm blows over", "good");
		if (v.sea.torn.length && v.phase !== "gold") once(v, `mend${s.from}`, "They mend the pier", "good", "mended");
	}
	if (v.hour > s.to + 48) {
		v.sea.gale = null;
		v.sea.torn = [];
	}
}
/** The planks it takes with it, and new walkways around the place for whoever they joined. */
function wreck(v) {
	const old = v.old;
	v.sea.planks = v.sea.planks.filter(([i]) => !struck(old, i % 35, Math.floor(i / 35)));
	reach(v);
}
/** Everybody who is cut off gets a new walkway, by whatever way is open. */
function reach(v) {
	const plan = planOf$1(v);
	const houses = new Set(v.houses.flatMap((h) => {
		const p = v.plots[h.plot];
		return [
			at(p.x, p.y),
			at(p.x + 1, p.y),
			at(p.x, p.y + 1),
			at(p.x + 1, p.y + 1)
		];
	}));
	const kept = new Set([...plan.first, plan.grave].flatMap((n) => plan.isles[n].cells).map((c) => at(...c)));
	const fields = new Set(v.farms.flatMap((f) => f.cells).map((c) => at(...c)));
	const hearth = plan.pot;
	v.paths = [...v.paths];
	for (const h of v.houses) {
		const planks = new Set(v.sea.planks.map((p) => p[0]));
		const door = [v.plots[h.plot].x, v.plots[h.plot].y + 2];
		const seen = /* @__PURE__ */ new Set([at(...door)]);
		const next = [at(...door)];
		for (let n = 0; n < next.length; n++) for (const [dx, dy] of SIDES) {
			const [x, y] = [next[n] % 35 + dx, Math.floor(next[n] / 35) + dy];
			if (x >= 0 && x < 35 && planks.has(at(x, y)) && !seen.has(at(x, y))) {
				seen.add(at(x, y));
				next.push(at(x, y));
			}
		}
		if (seen.has(at(...hearth))) continue;
		const store = (x, y) => x >= plan.store.x && x < plan.store.x + 2 && y >= plan.store.y && y < plan.store.y + 2;
		const way = route(v.seed, hearth, door, (x, y) => y <= 4 || y >= 22 || v.fell !== null && struck(v.old, x, y) || tip(v.old, x, y) || ring(v.site, x, y) <= 1 || houses.has(at(x, y)) || store(x, y) || kept.has(at(x, y)) || fields.has(at(x, y)), planks);
		if (!way) continue;
		v.paths[h.plot] = way;
		lay(v, way);
	}
}
/** While the ring goes up, they try out two islands. */
function trials(v, built) {
	const plan = planOf$1(v);
	for (const [k, due] of [[0, .36], [1, .62]]) if (built > due && v.sea.begun[plan.first[k]] === null) v.sea.begun[plan.first[k]] = v.hour;
	if (built > .36) once(v, "weave", "They weave a floating island", "gold", `woven:${plan.first[0]}`);
	if (built > .45) once(v, "bloom", "The first garden blooms", "gold", `bloom:${plan.first[0]}`);
}
/** The town comes down from its newest house to its oldest, and an island is begun as soon as there's nothing left where it goes. */
function regarden(v) {
	const plan = planOf$1(v);
	const sea = v.sea;
	const order = [...v.houses].reverse();
	const LAST = 7;
	sea.strip = order.map((h, n) => ({
		plot: h.plot,
		step: 1 + Math.floor(n / Math.max(1, order.length) * 6)
	}));
	const until = /* @__PURE__ */ new Float64Array(770);
	const hold = (c, step) => {
		until[at(...c)] = Math.max(until[at(...c)], step);
	};
	for (const [i] of sea.planks) until[i] = LAST;
	for (const { step, tiles } of lifts(v)) for (const i of tiles) until[i] = step;
	v.farms.forEach((f, n) => {
		if (f.opened !== null) for (const c of f.cells) hold(c, plucked(v, n));
	});
	sea.turns = plan.isles.map((o, n) => sea.begun[n] !== null ? 0 : Math.max(...o.cells.flatMap(([x, y]) => [
		[0, 0],
		[1, 0],
		[-1, 0],
		[0, 1],
		[0, -1]
	].map(([a, b]) => x + a >= 0 && x + a < 35 && y + b < 22 ? until[at(x + a, y + b)] : 0))) + .3);
	const busy = /* @__PURE__ */ new Map();
	for (const n of plan.isles.map((_, k) => k).sort((a, b) => sea.turns[a] - sea.turns[b] || a - b)) {
		if (!sea.turns[n]) continue;
		let t = Math.floor(sea.turns[n]);
		while ((busy.get(t) ?? 0) >= 3 && t < LAST) t++;
		busy.set(t, (busy.get(t) ?? 0) + 1);
		sea.turns[n] = Math.max(sea.turns[n], t + .3);
	}
}
/** At which step a floating garden is taken up. */
var plucked = (v, n) => 1 + Math.floor(n / Math.max(1, v.farms.length) * 6);
/** Which planks come up at each step: those that only that house, or one already gone, still needed. */
function lifts(v) {
	const plan = planOf$1(v);
	const left = new Set(v.sea.planks.map((p) => p[0]));
	const need = (plot) => [...v.paths[plot], ...plan.decks[plot]].map((c) => at(...c));
	const out = [];
	v.sea.strip.forEach((s, n) => {
		const still = /* @__PURE__ */ new Set([...v.sea.strip.slice(n + 1).flatMap((o) => need(o.plot)), ...plan.start.map((c) => at(...c))]);
		const tiles = need(s.plot).filter((i) => left.has(i) && !still.has(i));
		for (const i of tiles) left.delete(i);
		out.push({
			...s,
			tiles: [...new Set(tiles)]
		});
	});
	out.push({
		step: 7,
		plot: -1,
		tiles: [...left]
	});
	return out;
}
/** When work on an island is begun, if that has been decided. */
function begins(v, n) {
	const sea = v.sea;
	return sea.begun[n] ?? (sea.turns.length ? (v.phase === "gold" ? v.since : v.since - LASTS.gold * 24) + (sea.turns[n] / 1.55 + .1) * 1.75 * 24 : 1e400);
}
/** Every tile of the islands that have surely been planted by now. */
var gardens = (v) => v.phase === "gold" ? planOf$1(v).isles.flatMap((o, n) => v.hour > begins(v, n) + 72 ? o.cells.map((c) => at(...c)) : []) : [];
/** How many have nowhere better to go, and are still here when the mountain wakes. */
var REMAIN = 7;
/** They pack up and go, a few at a time. */
function leave(v, days) {
	const people = living(v);
	const go = (stay) => {
		if (people.length > stay) depart(v, [...people].sort((a, b) => noise(v.seed, "goes", a.id) - noise(v.seed, "goes", b.id)).slice(0, people.length - stay));
	};
	if (!people.length || v.hour % 24 < 5 || v.hour % 24 > 20) {
		if (days > 3.7) go(REMAIN);
		return;
	}
	const f = Math.max(0, (days - .4) / 3);
	go(Math.max(REMAIN, Math.ceil(v.peak * (1 - f))));
}
// src/city/blaze.ts
/** Hours a house burns, and hours until people get the better of it. */
var HOUSE_LASTS = 40;
var FOUGHT = 44;
/** The most ground that ever burns at once in one fire. */
var MOST = 72;
var lit = (v, h) => h.burning !== void 0 && h.burning > v.hour && !!v.blaze;
/** Tiles burning at this moment. */
var flames = (v) => v.blaze ? v.blaze.tiles.filter(([, a, b]) => v.hour >= a && v.hour < b).map((t) => t[0]) : [];
/** A fire big enough for everyone to drop what they're doing. */
var raging = (v) => !!v.blaze && (v.blaze.houses > 0 || flames(v).length > 9);
var begun = (v) => v.blaze ??= {
	from: v.hour,
	tiles: [],
	alight: [],
	houses: 0,
	dead: 0
};
/** How long ground, a wall or a tree burns, in hours. */
var lasts = (v, i) => 13 + Math.floor(noise(v.seed, "long", i) * 12);
/** The most people one fire can kill. */
var toll = (v) => {
	const n = living(v).length;
	return n < 9 ? 0 : Math.max(1, Math.floor(n * .03));
};
/** A bonfire gets away: the driest ground beside it burns, and from there it's a fire like any other. */
function ignite(v, i) {
	const b = begun(v);
	const wood = fuel(v);
	const beside = [
		1,
		-1,
		35,
		-35,
		36,
		34,
		-34,
		-36
	].map((d) => i + d).filter((j) => j >= 140 && j < 770 && Math.abs(j % 35 - i % 35) < 2 && wood[j] > 0);
	if (!beside.length) {
		if (!b.tiles.length) v.blaze = null;
		return;
	}
	for (const j of beside.sort((p, q) => wood[q] - wood[p]).slice(0, 2)) b.tiles.push([
		j,
		v.hour,
		v.hour + lasts(v, j)
	]);
	say(v, "A bonfire gets away from them!", "bad", `burning:${b.tiles[0][0]}`);
}
/** A house catches fire. */
function kindle(v, h) {
	const b = begun(v);
	h.burning = v.hour + HOUSE_LASTS;
	b.houses++;
	const p = v.plots[h.plot];
	const had = new Set(b.tiles.map((t) => t[0]));
	for (const [x, y] of HOUSE$1) if (!had.has(at(p.x + x, p.y + y))) b.tiles.push([
		at(p.x + x, p.y + y),
		v.hour,
		v.hour + HOUSE_LASTS
	]);
	const most = toll(v);
	living(v).filter((o) => o.home === h.plot && v.hour - o.born > 210 && !b.alight.some((a) => a.id === o.id)).filter((o) => roll(v, "catch", o.id) < .8).slice(0, 3).forEach((o, k) => {
		const dies = b.dead < most && roll(v, "burnt", o.id) < .3;
		if (dies) b.dead++;
		b.alight.push({
			id: o.id,
			plot: h.plot,
			hour: v.hour + 1 + k * 5,
			dies
		});
	});
}
/** Hours until whatever has been decided on at sea has surely been built. Before that there may be only water there. Nobody builds during a fire, so it's counted from when the fire began. */
var BUILT = 96;
/** Tiles that never burn: water, stone, lava, and the mountains. */
function fireproof(v) {
	const out = /* @__PURE__ */ new Uint8Array(770);
	const stone = (x, y, begun) => begun && ring(v.site, x, y) === 0 || v.standing.some((o) => ring(o, x, y) === 0);
	if (v.sea) {
		out.fill(1);
		for (const i of gardens(v)) out[i] = 0;
		if (v.phase === "gold") return out;
		for (const [i, hour] of v.sea.planks) if ((v.blaze?.from ?? v.hour) - hour >= BUILT) out[i] = 0;
		for (const f of v.farms) if (f.opened !== null) f.cells.forEach((c, k) => {
			if ((v.blaze?.from ?? v.hour) - f.opened - k * 3 >= BUILT) out[at(...c)] = 0;
		});
		return out;
	}
	if (v.wild) {
		const { garden } = planOf(v);
		for (let i = 0; i < 770; i++) {
			const [x, y] = [i % 35, Math.floor(i / 35)];
			if (y < 4 || "wOB".includes(garden[i] ?? "-") || drowned(v, x, y) || v.stones > 0 && ring(v.site, x, y) === 0) out[i] = 1;
		}
	} else if (v.magma || v.polluted) {
		const wet = v.magma ? planOf$2(v).springs.flatMap(([x, y]) => Array.from({ length: 6 }, (_, k) => [x + k % 3, y + Math.floor(k / 3)])) : planOf$3(v).pond;
		for (const c of wet) out[at(...c)] = 1;
		const { hot } = lava(v);
		for (let i = 0; i < 770; i++) {
			const [x, y] = [i % 35, Math.floor(i / 35)];
			if (y < 4 || hot[i] >= 0 || stone(x, y, !!v.magma)) out[i] = 1;
		}
	} else {
		v.canals.forEach((cells, n) => {
			for (const c of cells.slice(0, v.dug[n])) out[at(...c)] = 1;
		});
		for (let i = 0; i < 770; i++) {
			const [x, y] = [i % 35, Math.floor(i / 35)];
			if (y < 4 || inLake(x, y) || wet(v, i) || stone(x, y, v.stones > 0) || v.phase === "gold" && /avenue|plaza|moat|pool|bridge/.test(paved(v, i) ?? "")) out[i] = 1;
		}
	}
	return out;
}
/** Tiles of the food store, where the plan has a place for one. */
var storeOf = (v) => {
	const o = planFor(v)?.store;
	return o ? block(o.x, o.y, o.w, o.h).map((c) => at(...c)) : [];
};
/** Which stretch of the log wall stands on each tile. */
var logs = (v) => {
	const f = v.wild?.fort;
	return new Map(f ? fortsOf(planOf(v))[f.ring].wall.flatMap((c, k) => f.hurt.some((o) => o.k === k) ? [] : [[at(...c), k]]) : []);
};
/** How well each tile burns, from 0 to 1. */
function fuel(v) {
	const out = /* @__PURE__ */ new Float64Array(770);
	const set = (c, f) => {
		if (c[0] >= 0 && c[0] < 35 && c[1] >= 4 && c[1] < 22) out[at(...c)] = f;
	};
	if (v.sea) for (const i of gardens(v)) out[i] = .4;
	if (v.sea) for (const [i, hour] of v.sea.planks) out[i] = v.blaze.from - hour < BUILT ? 0 : .7;
	else if (v.magma || v.polluted) {
		for (const h of v.houses) {
			const p = v.plots[h.plot];
			for (let y = -1; y < 3; y++) for (let x = -1; x < 3; x++) set([p.x + x, p.y + y], .3);
		}
		for (const h of v.houses) for (const o of v.plots[h.plot].yard) set([o.x, o.y], .8);
	} else {
		for (let i = 140; i < 770; i++) out[i] = v.wild || v.hour < 48 && !v.arid ? .4 : .1;
		for (const h of v.houses) {
			const p = v.plots[h.plot];
			for (let y = -2; y < 4; y++) for (let x = -2; x < 4; x++) set([p.x + x, p.y + y], .46);
		}
		for (const h of v.houses) for (const o of v.plots[h.plot].yard) set([o.x, o.y], .8);
	}
	for (const f of v.farms) f.cells.forEach((c, k) => {
		if (v.sea && (f.opened === null || v.blaze.from - f.opened - k * 3 < BUILT)) return;
		const s = crop(v, f, k);
		if (s !== null) set(c, s === "dead" || s === "weeds" ? .95 : typeof s === "number" && s > .25 ? .85 : .12);
	});
	if (!v.sea && !v.magma && !v.polluted) for (const t of v.trails ?? []) for (const c of t.cells) set(c, .16);
	if (!v.sea && !v.magma && !v.polluted && !v.wild) for (const c of [...v.roads.flat(), ...v.lanes]) set(c, .05);
	for (const i of storeOf(v)) out[i] = v.food > 1.5 ? .4 : 0;
	for (const i of logs(v).keys()) out[i] = .55;
	const pot = planFor(v)?.pot;
	if (pot) set(pot, 0);
	if (cover(v) > .3) {
		const porch = /* @__PURE__ */ new Uint8Array(770);
		for (const h of v.houses) {
			const p = v.plots[h.plot];
			for (let y = Math.max(4, p.y - 1); y < Math.min(22, p.y + 3); y++) for (let x = Math.max(0, p.x - 1); x < Math.min(35, p.x + 3); x++) porch[at(x, y)] = 1;
		}
		for (let i = 140; i < 770; i++) if (thawed(v, i)) out[i] = Math.max(out[i], .55);
		else if (!porch[i]) out[i] = 0;
		if (v.winter?.tree != null) out[v.winter.tree] = 1;
	}
	const proof = fireproof(v);
	for (let i = 0; i < 770; i++) if (proof[i]) out[i] = 0;
	return out;
}
/** One hour of it. */
function burn(v) {
	v.scorch = v.scorch?.filter(([, hour]) => v.hour - hour < 240);
	v.shells = v.shells?.filter((s) => v.hour - s.hour < 240 && !v.houses.some((h) => h.plot === s.plot));
	const b = v.blaze;
	if (!b) return;
	const age = v.hour - b.from;
	const damp = Math.max(0, Math.min(1, 1 - (age - FOUGHT * .45) / (FOUGHT * .55))) * (1 - harsh(v));
	const had = new Set(b.tiles.map((t) => t[0]));
	const roofs = /* @__PURE__ */ new Map();
	for (const h of sound(v)) if (h.burning === void 0 && !(v.sea && b.from - h.since < BUILT)) {
		const p = v.plots[h.plot];
		for (const [x, y] of HOUSE$1) roofs.set(at(p.x + x, p.y + y), h);
	}
	const homes = sound(v);
	const limit = homes.length <= 3 ? 1 : Math.min(6, Math.max(v.phase === "gold" ? 1 : 2, Math.floor((homes.length + b.houses - homes.filter((h) => h.burning !== void 0).length) * (v.phase === "gold" ? .3 : .36))));
	const wind = noise(b.from, "wind") < .5 ? 1 : -1;
	if (damp > 0 && b.tiles.length < MOST) {
		const wood = fuel(v);
		const next = [];
		const solid = (a, c) => a >= 0 && a < 35 && c >= 4 && c < 22 && (wood[at(a, c)] > 0 || had.has(at(a, c)) || roofs.has(at(a, c)));
		const joined = (x, y, dx, dy) => {
			if (dx && dy) return solid(x + dx, y) || solid(x, y + dy);
			for (let k = 1; k < Math.abs(dx); k++) if (!solid(x + Math.sign(dx) * k, y)) return false;
			return true;
		};
		for (const [i, from, to] of [...b.tiles]) {
			if (v.hour < from + 2 || v.hour >= to) continue;
			const [x, y] = [i % 35, Math.floor(i / 35)];
			for (const [dx, dy] of [
				[1, 0],
				[-1, 0],
				[0, 1],
				[0, -1],
				[1, 1],
				[-1, 1],
				[1, -1],
				[-1, -1],
				[2 * wind, 0],
				[3 * wind, 0]
			]) {
				const [a, c] = [x + dx, y + dy];
				const j = at(a, c);
				if (a < 0 || a >= 35 || c < 4 || c >= 22 || had.has(j) || v.sea && !joined(x, y, dx, dy)) continue;
				const roof = roofs.get(j);
				const far = Math.abs(dx) + Math.abs(dy);
				const odds = (roof ? .5 : wood[j]) * damp * (dx * wind > 0 ? .12 : .055) / far;
				if (noise(v.seed, "spread", v.hour, i, j) >= odds) continue;
				if (roof) {
					if (b.houses >= limit || h0(roof)) continue;
					kindle(v, roof);
					for (const t of b.tiles) had.add(t[0]);
					once(v, `sparks${b.from}`, "The fire is spreading", "bad");
				} else {
					had.add(j);
					next.push(j);
				}
			}
		}
		if (v.phase === "gold") {
			for (const h of homes) if (lit(v, h) && b.houses < limit && noise(v.seed, "flies", v.hour, h.plot) < .05 * damp) {
				const p = v.plots[h.plot];
				const far = (o) => span(v.plots[o.plot].x - p.x, v.plots[o.plot].y - p.y);
				const near = homes.filter((o) => o.burning === void 0 && far(o) < 8 && !(v.sea && b.from - o.since < BUILT)).sort((x, y) => far(x) - far(y))[0];
				if (near) {
					kindle(v, near);
					once(v, `sparks${b.from}`, "The fire is spreading", "bad");
				}
			}
		}
		for (const j of next) if (b.tiles.length < MOST) b.tiles.push([
			j,
			v.hour,
			v.hour + lasts(v, j)
		]);
	}
	function h0(h) {
		return h.burning !== void 0;
	}
	const near = b.tiles.filter((t) => t[1] < v.hour && t[2] > v.hour).length;
	if (damp > 0 && near && living(v).length >= 9 && b.alight.filter((a) => a.plot < 0).length < 2 && roll(v, "singe") < Math.min(6, near) * .012) {
		const grown = living(v).filter((p) => v.hour - p.born > 210 && !b.alight.some((a) => a.id === p.id));
		const p = grown[Math.floor(roll(v, "who") * grown.length)];
		if (p) {
			const dies = b.dead < toll(v) && roll(v, "fate") < .25;
			if (dies) b.dead++;
			b.alight.push({
				id: p.id,
				plot: -1,
				hour: v.hour + 1,
				dies
			});
		}
	}
	if (b.alight.filter((a) => a.hour === v.hour).length) {
		const who = b.alight.filter((a) => a.hour >= b.from).length;
		once(v, `alight${b.from}`, who === 1 ? "Someone is on fire!" : "People are on fire!", "bad", "alight");
	}
	for (const a of b.alight) {
		const p = living(v).find((o) => o.id === a.id);
		if (!p) continue;
		if (a.hour === v.hour) p.soot = v.hour + 48;
		if (a.dies && v.hour === a.hour + 8) die(v, p);
	}
	for (const h of v.houses) if (lit(v, h)) {
		for (const p of living(v)) if (p.home === h.plot) p.soot = Math.max(p.soot ?? 0, v.hour + 40);
	}
	const out = b.tiles.filter((t) => t[2] === v.hour);
	const store = storeOf(v);
	const wall = logs(v);
	const caught = b.tiles.filter((t) => t[1] === v.hour).map((t) => t[0]);
	const [sack, log] = [caught.find((i) => store.includes(i)), caught.find((i) => wall.has(i))];
	if (sack !== void 0) once(v, `sacks${b.from}`, "The food store is on fire!", "bad", `burning:${sack}`);
	if (log !== void 0) once(v, `logs${b.from}`, "The wall is on fire!", "bad", `burning:${log}`);
	if (v.winter?.tree != null && caught.includes(v.winter.tree)) once(v, `fir${b.from}`, "The big tree is on fire!", "bad", `burning:${v.winter.tree}`);
	if (out.length) {
		for (const [i] of out) {
			if (store.includes(i)) v.food = Math.max(Math.min(v.food, 1.2), v.food * .8);
			if (wall.has(i)) v.wild.fort.hurt.push({
				k: wall.get(i),
				hour: v.hour
			});
			if (v.winter?.tree === i) v.winter.tree = null;
		}
		v.scorch = [...(v.scorch ?? []).filter(([i]) => !out.some((t) => t[0] === i)), ...out.map((t) => [t[0], v.hour])];
		if (v.sea) {
			const gone = new Set(out.map((t) => t[0]));
			v.sea.planks = v.sea.planks.filter(([i]) => !gone.has(i));
		}
		const lost = v.farms.reduce((n, f) => n + f.cells.filter((c) => out.some((t) => t[0] === at(...c))).length, 0);
		v.food = Math.max(Math.min(v.food, 1.8), v.food - lost * .04);
	}
	if (b.tiles.every((t) => v.hour >= t[2])) {
		if (b.dead && living(v).length) say(v, `${NUMBERS[b.dead] ?? "Many"} ${b.dead === 1 ? "dies" : "die"} in the fire`, "sad");
		if (living(v).length) say(v, "The fire is out", "good");
		if (v.sea && v.phase !== "gold") {
			const plan = planOf$1(v);
			const were = new Set([
				...plan.start,
				...plan.decks.flat(),
				...v.paths.flat()
			].map((c) => at(...c)));
			lay(v, b.tiles.filter((t) => were.has(t[0]) && (v.fell === null || !struck(v.old, t[0] % 35, Math.floor(t[0] / 35)))).map((t) => [t[0] % 35, Math.floor(t[0] / 35)]));
		}
		v.blaze = null;
	}
}
/** Was this tile of a field burnt since it was last sown? */
var singed = (v, i, sown) => !!v.scorch?.some((s) => s[0] === i && s[1] >= sown);
/** Sets one house alight, the one with most neighbors to catch from it. */
function spark(v, luck) {
	const all = sound(v).filter((h) => h.burning === void 0);
	const old = all.filter((h) => !v.sea && v.phase !== "gold" || v.hour - h.since >= BUILT);
	const fine = v.phase === "gold" ? old.filter((h) => v.lots === void 0 || h.plot >= v.lots || v.stays?.includes(h.plot)) : old;
	const homes = fine.length ? fine : old.length ? old : all;
	const near = (h) => homes.filter((o) => o !== h && span(v.plots[o.plot].x - v.plots[h.plot].x, v.plots[o.plot].y - v.plots[h.plot].y) < 5.5).length;
	const h = homes.sort((a, b) => near(b) - near(a) || a.plot - b.plot)[Math.floor(luck * Math.min(4, homes.length))];
	if (h) kindle(v, h);
}
var MOUTH = [27, 4];
/** Ground for the great tree. What comes after it, a furnace or a pyramid, needs room beside it too. */
function siteFor(seed, was, sunk) {
	const [w, h] = SIZE.tree;
	let best = null;
	for (const x of [
		7,
		8,
		9,
		14,
		15,
		16,
		17
	]) for (let y = 6; y <= 22 - h - 3; y++) {
		let ok = true;
		for (let b = y; b <= y + h && ok; b++) for (let a = x - 1; a <= x + w && ok; a++) if (was.lake(a + .5, b + .5) + sunk < .2 || a >= x && a < x + w && inLake(a, b)) ok = false;
		if (!ok) continue;
		let dry = 0;
		for (let b = y - 3; b < y + 14; b++) for (let a = x - 4; a < x + 13; a++) if (inside(a, b) && was.lake(a + .5, b + .5) + sunk > 0) dry++;
		const score = dry * .05 + noise(seed, "heart", x, y) * 4;
		if (!best || score > best.score) best = {
			site: {
				kind: "tree",
				x,
				y
			},
			score
		};
	}
	return best?.site ?? null;
}
/** How far a lake has to go down before there's room for a garden. */
function drainFor(seed, was, sunk) {
	let q = sunk;
	while (q < 6 && !siteFor(seed, was, q)) q += .25;
	return q;
}
var layGreen = remembered$1((seed, o) => `${seed}:${o.seed}:${o.old.x},${o.old.y}:${o.sunk}`, planGreen, (p) => Math.min(14, p.plots.length) + Math.min(6, p.fields.length) * 1.5, 18, 8);
var beds = (outer, inner, tree) => (u, v, x, y) => Math.abs(v) < .4 && Math.abs(u) > .2 && Math.abs(u) < .65 && y % 2 === 0 || v < -.4 && Math.abs(u) < .2 ? tree : Math.max(Math.abs(u), Math.abs(v)) > .62 ? outer : (x + y) % 7 === 0 ? "u" : inner;
var THEMES = [
	beds("r", "y", "W"),
	beds("l", "i", "V"),
	beds("o", "y", "R"),
	beds("i", "r", "p"),
	(_u, _v, x, y) => (x + y % 2) % 2 === 0 ? "A" : (x + y * 3) % 5 === 0 ? "y" : null,
	(u, _v, x, y) => y % 2 === 0 ? "b" : Math.abs(u) < .2 ? "Y" : x % 2 ? "i" : "l",
	(u, v, x, y) => (x + y) % 2 === 0 && Math.abs(u) + Math.abs(v) > .5 ? "P" : "l",
	(u, v, x, y) => {
		const q = Math.abs(u) + Math.abs(v);
		return q < .55 ? "r" : q < .95 ? "o" : [
			"p",
			"W",
			"V"
		][(x + y) % 3];
	}
];
/** Lays the garden out: water and paths first, then the four parts between them, each with a look of its own, and trees all around. */
function layGarden(seed, heart, dry) {
	const garden = Array(770).fill(null);
	const [cx, cy] = heart;
	const half = [7 + Math.floor(noise(seed, "wide") * 2), 6 + Math.floor(noise(seed, "deep") * 3)];
	const style = Math.floor(noise(seed, "style") * 3);
	const pool = noise(seed, "pool") < .6 ? [2, 1] : [2, 2];
	const free = (x, y) => inside(x, y) && dry(x, y);
	const set = (x, y, s) => {
		if (free(x, y)) garden[at(x, y)] = s;
	};
	const here = (x, y) => garden[at(x, y)];
	const [hw, hh] = half;
	const [px, py] = [pool[0] + 1, pool[1] + 1];
	const lanes = {
		up: style !== 1,
		across: style !== 2
	};
	for (let y = cy - hh; y <= cy + hh; y++) for (let x = cx - hw; x <= cx + hw; x++) {
		const [a, b] = [Math.abs(x - cx), Math.abs(y - cy)];
		if (a <= pool[0] && b <= pool[1]) {
			set(x, y, "O");
			continue;
		}
		const [side, over] = [lanes.up ? a === 1 : a <= 1, lanes.across ? b === py : b <= 0];
		if (b > pool[1] && a === 0 && lanes.up) set(x, y, b === py ? "B" : "w");
		else if (a > pool[0] && b === 0 && lanes.across) set(x, y, a === px ? "B" : "w");
		else if (a <= px && b <= py) set(x, y, "s");
		else if (side || over) set(x, y, "s");
	}
	const order = THEMES.map((_, k) => k).sort((a, b) => noise(seed, "theme", a) - noise(seed, "theme", b));
	const top = (lanes.across ? py : 0) + 1;
	let part = 0;
	for (const sy of [-1, 1]) for (const sx of [-1, 1]) {
		const [x0, x1] = [2, hw - 1];
		const [y0, y1] = [top, hh];
		const theme = THEMES[order[part++]];
		for (let b = y0; b <= y1; b++) for (let a = x0; a <= x1; a++) {
			const [x, y] = [cx + sx * a, cy + sy * b];
			if (!free(x, y) || here(x, y)) continue;
			const edge = b === y0 || b === y1;
			if (a === x0 || a === x1) set(x, y, (a + b) % 3 === 0 ? "u" : "b");
			else if (edge) {
				if (Math.abs(a - Math.round((x0 + x1) / 2)) > 0) set(x, y, "f");
			} else {
				const s = theme((a - (x0 + x1) / 2) / Math.max(1, (x1 - x0) / 2 - .5), (b - (y0 + y1) / 2) / Math.max(1, (y1 - y0) / 2 - .5) * sy, a, b);
				if (s) set(x, y, s);
			}
		}
	}
	for (let a = px + 1; a <= hw; a++) for (const s of [-1, 1]) for (const b of [-1, 1]) {
		const [x, y] = [cx + s * a, cy + b];
		if (free(x, y) && !here(x, y)) set(x, y, [
			"l",
			"u",
			"P",
			"u"
		][(a - px - 1) % 4]);
	}
	const ways = (x, y) => Math.abs(x - cx) <= 1 && !lanes.up || Math.abs(x - cx) === 1 && lanes.up || (lanes.across ? Math.abs(y - cy) === py : Math.abs(y - cy) <= 0);
	for (let y = cy - hh - 2; y <= cy + hh + 1; y++) for (let x = cx - hw - 2; x <= cx + hw + 1; x++) {
		if (!free(x, y) || here(x, y)) continue;
		const far = Math.max(Math.abs(x - cx) - hw + 1, Math.abs(y - cy) - hh);
		if (far < 1 || far > 2) continue;
		if (ways(x, y) && far < 2) {
			set(x, y, "s");
			continue;
		}
		if (ways(x, y)) continue;
		const luck = noise(seed, "belt", x, y);
		if (far === 1) set(x, y, (x + y) % 2 === 0 ? "T" : luck < .45 ? "p" : luck < .8 ? "b" : "u");
		else if (luck < .72) set(x, y, luck < .36 ? "T" : luck < .58 ? "P" : "u");
	}
	return {
		garden,
		half,
		pool,
		lanes,
		px,
		py
	};
}
/** Cuts the garden into pieces of work, from the middle outward: water and paths before anything is planted beside them. */
function piecesOf(garden, [cx, cy], half) {
	const out = [];
	const done = /* @__PURE__ */ new Set();
	for (let y = 4; y < 22; y++) for (let x = 0; x < 35; x++) {
		const sort = garden[at(x, y)];
		if (!sort || done.has(at(x, y))) continue;
		const cells = [[x, y]];
		const most = "rylio".includes(sort) ? 4 : /[swOf]/.test(sort) ? 3 : 1;
		for (let a = x + 1; cells.length < most && a < 35 && garden[at(a, y)] === sort && !done.has(at(a, y)); a++) cells.push([a, y]);
		for (const c of cells) done.add(at(...c));
		const far = Math.max(Math.abs(x - cx) / half[0], Math.abs(y - cy) / half[1]);
		const first = /[O]/.test(sort) ? 0 : /[wsB]/.test(sort) ? .08 : sort === "f" ? .3 : "TPpWVYRA".includes(sort) ? .34 : .42;
		out.push({
			sort,
			cells,
			turn: Math.min(.999, first + Math.min(1.4, far) * .36 + noise("turn", x, y) * .05)
		});
	}
	return out.sort((a, b) => a.turn - b.turn);
}
function planGreen(seed, before) {
	const was = layPolluted(before.seed, before.old);
	const sunk = before.sunk;
	const lake = (x, y) => was.lake(x, y) + sunk;
	const site = siteFor(seed, was, sunk) ?? siteFor(seed, was, 6) ?? {
		kind: "tree",
		x: 7,
		y: 7
	};
	const heart = [site.x + 4, site.y + 5];
	const wet = (x, y) => inside(x, y) && lake(x + .5, y + .5) < 0;
	const { garden, half } = layGarden(seed, heart, (x, y) => !wet(x, y));
	const it = new Town(seed, (x, y) => !wet(x, y));
	const { free, take, used, plots, paths, trodden, walls } = it;
	garden.forEach((s, i) => {
		if (s) used[i] = 1;
	});
	for (let y = heart[1] - half[1]; y <= heart[1] + half[1]; y++) for (let x = heart[0] - half[0]; x <= heart[0] + half[0]; x++) take(x, y);
	const channels = garden.flatMap((s, i) => s === "w" || s === "O" ? [[i % 35, Math.floor(i / 35)]] : []);
	let mouth = null;
	for (let far = 0; far < 14 && !mouth; far++) for (const s of [-1, 1]) for (const c of [[heart[0] + s * (half[0] + far), heart[1]], [heart[0], heart[1] + s * (half[1] + far)]]) if (!mouth && channels.length && wet(...c)) mouth = c;
	if (mouth) {
		const [dx, dy] = [Math.sign(mouth[0] - heart[0]), Math.sign(mouth[1] - heart[1])];
		for (let [x, y] = heart; !(x === mouth[0] && y === mouth[1]); x += dx, y += dy) if (inside(x, y) && !wet(x, y)) {
			const s = garden[at(x, y)];
			if (s === "s") garden[at(x, y)] = "B";
			else if (s !== "O" && s !== "B") garden[at(x, y)] = "w";
			take(x, y);
		}
	}
	const watery = (x, y) => wet(x, y) || inside(x, y) && (garden[at(x, y)] === "w" || garden[at(x, y)] === "O");
	const fields = [];
	const could = [];
	for (const [w, h] of [
		[3, 2],
		[2, 2],
		[4, 1],
		[3, 1],
		[2, 3]
	]) for (let y = 5; y <= 22 - h - 1; y++) for (let x = 0; x <= 35 - w; x++) {
		const cells = block(x, y, w, h);
		if (!cells.every((c) => free(...c))) continue;
		const banks = cells.filter(([a, b]) => SIDES.some(([dx, dy]) => watery(a + dx, b + dy))).length;
		if (banks) could.push({
			x,
			y,
			w,
			h,
			good: w * h * .35 + banks * .3 + noise(seed, "field", x, y, w) * 1.6
		});
	}
	for (const f of could.sort((a, b) => b.good - a.good)) {
		if (fields.length >= 7) break;
		const cells = block(f.x, f.y, f.w, f.h);
		if (!cells.every((c) => free(...c)) || fields.some((o) => o.cells.some(([a, b]) => cells.some(([p, q]) => Math.abs(a - p) + Math.abs(b - q) <= 1)))) continue;
		for (const c of cells) take(...c);
		fields.push({
			cells,
			canal: -1,
			reach: 0
		});
	}
	const [hx, hy] = heart;
	const blocked = (x, y) => !inside(x, y) || walls.has(at(x, y)) || wet(x, y) || fields.some((f) => f.cells.some((c) => c[0] === x && c[1] === y)) || garden[at(x, y)] !== null && garden[at(x, y)] !== "s" && garden[at(x, y)] !== "B" && ring(site, x, y) === 0;
	const roof = [hx - 1, Math.max(4, hy - half[1] - 2)];
	const under = [
		0,
		1,
		2,
		3,
		4,
		5
	].map((k) => [roof[0] + k % 3, roof[1] + Math.floor(k / 3)]);
	const clear = under.every((c) => inside(...c) && !wet(...c)) && roof[1] < hy - half[1];
	if (clear) for (const c of under) {
		garden[at(...c)] = null;
		take(...c);
		walls.add(at(...c));
	}
	const doors = garden.flatMap((s, i) => {
		const [x, y] = [i % 35, Math.floor(i / 35)];
		return s === "s" && SIDES.some(([a, b]) => free(x + a, y + b)) ? [[x, y]] : [];
	});
	const gate = doors.length ? doors.reduce((a, b) => b[1] * .6 - Math.abs(b[0] - 17.5) * .1 + noise(seed, "gate", ...b) * 3 > a[1] * .6 - Math.abs(a[0] - 17.5) * .1 + noise(seed, "gate", ...a) * 3 ? b : a) : [hx, Math.min(21, hy + half[1])];
	let road = [gate];
	const cuts = Array.from({ length: 33 }, (_, k) => [k + 1, 4]).filter((c) => !wet(...c)).sort((a, b) => Math.abs(a[0] - gate[0]) * .3 + noise(seed, "cut", a[0]) * 5 + (used[at(...a)] ? 5 : 0) - Math.abs(b[0] - gate[0]) * .3 - noise(seed, "cut", b[0]) * 5 - (used[at(...b)] ? 5 : 0));
	for (const c of cuts) {
		const r = route(seed, c, gate, (x, y) => blocked(x, y) || garden[at(x, y)] !== null && garden[at(x, y)] !== "s" && garden[at(x, y)] !== "B" && y > 4, /* @__PURE__ */ new Set());
		if (r) {
			road = r;
			break;
		}
	}
	it.tread(road);
	for (const c of road) {
		const s = garden[at(...c)];
		if (s && s !== "s" && s !== "B") garden[at(...c)] = "s";
	}
	/** Where the old bubble's wall is. Nobody builds into that. */
	const walled = (x, y) => Math.abs(rim(was.bubble, x + .5, y + .5) - 1) < .13;
	const settle = (c) => it.settle(c, [gate], (a, b) => blocked(a, b) || garden[at(a, b)] !== null && garden[at(a, b)] !== "s" && garden[at(a, b)] !== "B", 26);
	const places = (gap) => lots((x, y) => HOUSE$1.every(([a, b]) => free(x + a, y + b) && !walled(x + a, y + b)) && !blocked(x, y + 2) && !walls.has(at(x + 1, y + 2)) && (!used[at(x, y + 2)] || trodden.has(at(x, y + 2))) && roomy(plots, x, y, gap, false));
	let town = gate;
	let room = -1;
	for (let y = 8; y < 18; y++) for (let x = 3; x < 32; x++) {
		let n = noise(seed, "town", x, y) * 6;
		for (let b = y - 7; b <= y + 7; b++) for (let a = x - 5; a <= x + 5; a++) if (free(a, b)) n++;
		if (n > room) {
			room = n;
			town = [x, y];
		}
	}
	const luck = (x, y) => noise(seed, "next", x, y, plots.length) * 3.2;
	for (const gap of [3, 2]) while (plots.length < 15) {
		const home = plots[0];
		const cost = ([x, y]) => (home ? Math.min(...plots.map((o) => span(o.x - x, o.y - y))) * .6 + (plots.some((o) => o.y === y || o.x === x) ? 1.4 : 0) : 0) + span(x - town[0], (y - town[1]) * .6) * .8 - Math.min(9, span(x - hx, y - hy)) * .2 + luck(x, y);
		if (!attempt(places(gap), cost, 30, settle)) break;
	}
	const home = plots.length ? [plots[0].x, plots[0].y + 2] : gate;
	const spare = (c) => free(...c) && c[1] < 21;
	const yards = TILES.filter(([x, y]) => y < 20 && HOUSE$1.every(([a, b]) => free(x + a, y + b)) && !blocked(x, y + 2));
	const corner = yards.length ? closest(yards, [home[0] + 2, home[1]]) : home;
	const store = {
		x: corner[0],
		y: corner[1],
		w: 2,
		h: 2
	};
	it.build(store.x, store.y);
	const open = TILES.filter(spare);
	const pot = open.length ? closest(open, [home[0] + 1, home[1] + 1]) : home;
	take(...pot);
	const piles = TILES.filter((c) => spare(c) && span(c[0] - gate[0], c[1] - gate[1]) < 6);
	const heap = piles.length ? closest(piles, gate) : gate;
	take(...heap);
	const reach = (x, y) => span(x - hx - .5, (y - hy - .2) * 1.2) * (.86 + swell("grasp", x, y, 5) * .28) + (swell(`claw${seed}`, x, y, 2.6) - .5) * 4.4;
	const lawn = TILES.filter(spare);
	const graves = it.graves(lawn, 16, (c, thick) => thick * .9 + Math.min(16, span(c[0] - hx, c[1] - hy)) * .5, gate, 2.4);
	for (const c of graves) take(...c);
	const dead = new Set(graves.map((c) => at(...c)));
	const rail = TILES.filter((c) => spare(c) && [
		-1,
		0,
		1
	].some((a) => [
		-1,
		0,
		1
	].some((b) => inside(c[0] + a, c[1] + b) && dead.has(at(c[0] + a, c[1] + b)))));
	if (rail.length > 3) rail.splice(rail.indexOf(closest(rail, home)), 1);
	const bare = (c) => garden[at(...c)] === "s" && inside(...c);
	const corners = [
		[-1, -1],
		[1, -1],
		[-1, 1],
		[1, 1]
	];
	const [qx, qy] = [Math.max(...garden.map((s, i) => s === "O" ? i % 35 - hx : 0)) + 1, Math.max(...garden.map((s, i) => s === "O" ? Math.floor(i / 35) - hy : 0)) + 1];
	const lanterns = corners.map(([a, b]) => [hx + a * (qx + 0), hy + b * qy]).filter(bare);
	const statues = corners.slice(0, 2).map(([a, b]) => [hx + a * (qx + 1), hy + b * (qy + 0)]).filter((c) => bare(c) && !lanterns.some((o) => o[0] === c[0] && o[1] === c[1]));
	it.yards([
		"T1,18",
		"T4,21",
		"T1,18",
		"A0,1",
		"T7,5",
		"=seedling",
		"T4,28",
		"T8,28",
		"T4,20"
	], .5, void 0, 1);
	const growth = [];
	const thorns = [];
	for (let y = 4; y < 22; y++) for (let x = 0; x < 35; x++) {
		if (wet(x, y)) continue;
		const [px, py] = [x + .3 + noise(seed, "px", x, y) * .4, y + .8 + noise(seed, "py", x, y) * .2];
		const look = Math.floor(noise(seed, "look", x, y) * 4);
		const big = noise(seed, "big", x, y);
		const apart = (list, d) => !list.some((t) => span(t.x - px, (t.y - py) * 1.4) < d);
		if (!trodden.has(at(x, y)) && !walls.has(at(x, y)) && apart(growth, 1.5) && noise(seed, "tree", x, y) < (swell(`wood${seed}`, x, y, 3.4) > .55 ? .5 : .13)) growth.push({
			x: px,
			y: py,
			size: 20 + Math.floor(big * 4) * 2,
			look,
			bush: noise(seed, "bush", x, y) < .46
		});
		if (ring(site, x, y) > 0 && apart(thorns, 1.7) && noise(seed, "thorn", x, y) < .42) thorns.push({
			x: px,
			y: py,
			size: 20 + Math.floor(big * 6) * 2,
			look,
			bush: false
		});
	}
	const housed = (x, y) => walls.has(at(x, y)) || walls.has(at(x, Math.max(4, y - 1)));
	const deepest = (shut) => route(seed, [Math.min(34, site.x + 7), site.y + 5], MOUTH, (x, y) => !inside(x, y) || shut(x, y), /* @__PURE__ */ new Set());
	const root = deepest((x, y) => housed(x, y) || wet(x, y)) ?? deepest(housed) ?? deepest(() => false) ?? [heart, MOUTH];
	const far = plots.map((p) => reach(p.x + 1, p.y + 1)).sort((a, b) => b - a);
	return {
		site,
		standing: [],
		plots,
		paths,
		fields: plots.length ? fields.sort((a, b) => span(a.cells[0][0] - plots[0].x, a.cells[0][1] - plots[0].y) - span(b.cells[0][0] - plots[0].x, b.cells[0][1] - plots[0].y)) : fields,
		canals: [],
		roads: [road],
		lanes: [],
		graves,
		sphinx: null,
		heart,
		garden,
		patches: piecesOf(garden, heart, half),
		pavilion: clear ? roof : null,
		lanterns,
		statues,
		pot,
		store,
		quarry: road[0],
		heap,
		rail,
		growth,
		thorns,
		root,
		was,
		lake,
		reach,
		most: (far[Math.min(3, far.length - 1)] ?? 20) - 1.4
	};
}
// src/city/green.ts
var planOf = (v) => layGreen(v.seed, v.wild.before);
/** How many come to begin with, and how many stay on under the burnt tree. */
var COME = 4;
var STAY = 7;
/** Days it burns or drinks, then the days of peace, or of leaving. */
var LASTS_GREEN = {
	fire: 4,
	drink: 4.5,
	peace: 17,
	leaving: 4.5
};
/** The green age begins where the lake has gone down, inside the broken wall of the old bubble. */
function newGreen(from) {
	const hour = 24 + from.hour % 24;
	const old = { ...from.old };
	const before = {
		seed: from.seed,
		old,
		sunk: from.polluted?.drains ?? drainFor(from.seed, layPolluted(from.seed, old), 1.3 + noise(from.seed, "drains") * 1.7)
	};
	const v = blank(from.seed, layGreen(from.seed, before), hour);
	v.born = from.born;
	v.old = { ...from.site };
	v.fell = 0;
	v.founded = hour;
	v.wild = {
		before,
		sprout: null,
		hold: 0,
		war: null,
		foes: [],
		next: 1,
		caught: null,
		struck: null,
		seized: [],
		fort: null,
		raid: null,
		failed: 0,
		pollen: null,
		storm: null,
		seeds: null,
		sprouts: null,
		shy: null,
		scars: [],
		end: null,
		dry: 0,
		ember: 0,
		flows: [],
		left: []
	};
	for (let n = 0; n < COME; n++) arrive(v);
	v.nextEvent = hour + Math.round((6 + noise(v.seed, "early") * 1.4) * 24);
	say(v, "Four people come to the green valley", "good", "shelter");
	return v;
}
/** How far into the year it is, in days. */
var yearDay = (v, hour = v.hour) => ((hour - v.founded) / 24 % 8 + 8) % 8;
var yearOf = (v, hour = v.hour) => Math.floor((hour - v.founded) / 24 / 8);
/** Now and then there's a winter without snow, and then the tree never sleeps. Never the first two of the war. */
var mild = (v, hour = v.hour) => !!v.wild && v.wild.war !== null && hour - v.wild.war > 384 && noise(v.seed, "mild", yearOf(v, hour)) < .18;
/** How deep in winter it is, from 0 to 1. */
function frost(v, hour = v.hour) {
	if (!v.wild || hour - v.founded < 48 || mild(v, hour)) return 0;
	const d = yearDay(v, hour);
	return (d < 1 ? Math.max(0, .6 - d) / .6 * .5 : d < 5.7 ? 0 : d < 6.4 ? (d - 5.7) / .7 : d < 7.5 ? 1 : 1 - (d - 7.5)) * Math.max(0, 1 - v.wild.dry * 4);
}
/** Is it war? */
var atWar = (v) => !!v.wild && v.phase === "build";
/** Is everything that grows asleep? */
var asleep = (v, hour = v.hour) => frost(v, hour) > .55;
var reaches = /* @__PURE__ */ new Map();
/** How far the tree has to reach to have each tile. */
function far(v) {
	const plan = planOf(v);
	const key = `${v.seed}:${v.wild.before.seed}:${v.site.x},${v.site.y}:${v.wild.before.sunk}`;
	let out = reaches.get(key);
	if (!out) {
		out = Float64Array.from({ length: 770 }, (_, i) => i < 140 ? 99 : plan.reach(i % 35 + .5, Math.floor(i / 35) + .5));
		if (reaches.size > 30) reaches.clear();
		reaches.set(key, out);
	}
	return out;
}
/** Is this tile behind a wall that stands? */
function behind(v, i) {
	const f = v.wild.fort;
	if (!f || v.phase === "after") return false;
	const w = fortsOf(planOf(v))[f.ring];
	return !!w && v.hour > f.since[f.ring] + 34 && within(w, i);
}
var scarred = (v, i) => v.wild.scars.some((s) => s[0] === i);
/** Does the tree have this tile? */
var held = (v, i) => v.wild.hold > 0 && far(v)[i] < v.wild.hold && !scarred(v, i) && !behind(v, i);
/** How far down the lake has gone. */
var level = (v) => v.wild.dry * 5.5;
var drowned = (v, x, y) => planOf(v).lake(x + .5, y + .5) + level(v) < 0;
/** Can anyone live in this house? */
function homely(v, plot) {
	const p = v.plots[plot];
	const door = at(p.x, Math.min(21, p.y + 2));
	return !v.wild.seized.some((s) => s.plot === plot) && (behind(v, door) || far(v)[door] > v.wild.hold + .8);
}
/** Open ground with nothing on it, outside the wall unless told otherwise. */
function openly(v, anywhere = false) {
	const plan = planOf(v);
	const shut = /* @__PURE__ */ new Set([
		...v.plots.flatMap((p, n) => v.houses.some((h) => h.plot === n) ? [
			...HOUSE$1,
			[0, 2],
			[1, 2]
		].map(([a, b]) => at(p.x + a, Math.min(21, p.y + b))) : []),
		...HOUSE$1.map(([a, b]) => at(plan.store.x + a, plan.store.y + b)),
		at(...plan.pot),
		...v.graves.slice(0, v.yard.length).map((c) => at(...c)),
		...plan.pavilion ? [
			0,
			1,
			2,
			3,
			4,
			5
		].map((k) => at(plan.pavilion[0] + k % 3, plan.pavilion[1] + Math.floor(k / 3))) : []
	]);
	return ([x, y]) => x >= 1 && x < 34 && y > 4 && y < 21 && !shut.has(at(x, y)) && !drowned(v, x, y) && plan.garden[at(x, y)] !== "O" && plan.garden[at(x, y)] !== "w" && ring(v.site, x, y) > 0 && (anywhere || !behind(v, at(x, y)));
}
var spots = (ok) => Array.from({ length: 770 }, (_, i) => [i % 35, Math.floor(i / 35)]).filter(ok);
/** A way over the ground for something with roots. Only water and walls stop it. */
var march = (v, from, to) => {
	const walls = new Set(v.houses.flatMap((h) => HOUSE$1.map(([a, b]) => at(v.plots[h.plot].x + a, v.plots[h.plot].y + b))));
	return route(v.seed + v.hour, from, to, (x, y) => drowned(v, x, y) || planOf(v).garden[at(x, y)] === "O" || walls.has(at(x, y)) || ring(v.site, x, y) === 0 && y < v.site.y + 5 || behind(v, at(x, y)), /* @__PURE__ */ new Set());
};
/** Where it is at some moment, in tiles. */
function whereabouts(f, hour) {
	const q = Math.max(0, Math.min(f.cells.length - 1, ((f.felled !== null ? Math.min(hour, f.felled) : hour) - f.from) / f.pace));
	const k = Math.floor(q);
	const [a, b] = [f.cells[k], f.cells[Math.min(f.cells.length - 1, k + 1)]];
	return [a % 35 + (b % 35 - a % 35) * (q - k), Math.floor(a / 35) + (Math.floor(b / 35) - Math.floor(a / 35)) * (q - k)];
}
var arrived = (f, hour) => hour >= f.from + (f.cells.length - 1) * f.pace;
var up = (v) => v.wild.foes.filter((f) => f.felled === null);
var KINDS = [
	"fruit",
	"pine",
	"fruit",
	"round",
	"bare",
	"fruit",
	"pine",
	"round"
];
function rise(v, cells, pace, kind, who) {
	const w = v.wild;
	const f = {
		id: w.next++,
		kind,
		cells: cells.map((c) => at(...c)),
		from: v.hour,
		pace,
		due: null,
		felled: null,
		who
	};
	w.foes.push(f);
	return f;
}
/** One walks out of the lost ground a little way, and stands there. */
function stalk(v) {
	const w = v.wild;
	const d = far(v);
	const ok = openly(v);
	const others = up(v).map((f) => f.cells[f.cells.length - 1]);
	const near = spots((c) => {
		const q = d[at(...c)] - w.hold;
		return q > .8 && q < 3.4 && ok(c) && others.every((i) => span(i % 35 - c[0], Math.floor(i / 35) - c[1]) > 4);
	});
	const lost = spots((c) => {
		const q = d[at(...c)] - w.hold;
		return q < 0 && q > -3 && ok(c);
	});
	if (!near.length || !lost.length) return null;
	const to = near[Math.floor(roll(v, "stalk") * near.length)];
	const way = march(v, closest(lost, to), to);
	return way && way.length < 14 ? rise(v, way, 1.4, KINDS[Math.floor(roll(v, "kind") * KINDS.length)]) : null;
}
/** Several set out together for the wall, each for a stretch of its own. */
function advance(v) {
	const w = v.wild;
	const f = w.fort;
	if (!f || !behind(v, at(...fortsOf(planOf(v))[f.ring].gate))) return false;
	const { wall } = fortsOf(planOf(v))[f.ring];
	const ok = openly(v);
	const d = far(v);
	const lost = spots((c) => {
		const q = d[at(...c)] - w.hold;
		return q < -.4 && q > -5 && ok(c);
	});
	if (!lost.length) return false;
	const many = Math.min(6, 3 + Math.floor(living(v).length / 24));
	const aims = [];
	const near = wall.map((c, k) => ({
		k,
		c,
		q: d[at(...c)] + noise(v.hour, "aim", k) * 3
	})).sort((a, b) => a.q - b.q);
	for (const { k, c } of near) {
		const to = SIDES.map(([a, b]) => [c[0] + a, c[1] + b]).find(ok);
		if (to && aims.length < many && aims.every((o) => span(o.to[0] - to[0], o.to[1] - to[1]) > 1.9)) aims.push({
			k,
			to
		});
	}
	const falls = f.ring === 0 && fortsOf(planOf(v)).length > 1 && v.hour - w.war > 144 && roll(v, "breaks") < .34;
	let sent = 0;
	aims.forEach(({ k, to }, n) => {
		const way = march(v, [...lost].sort((a, b) => span(a[0] - to[0], a[1] - to[1]) + noise(v.hour, "line", n, ...a) * 5 - span(b[0] - to[0], b[1] - to[1]) - noise(v.hour, "line", n, ...b) * 5)[0], to);
		if (!way || way.length < 2) return;
		const o = rise(v, way.slice(-26), 1.5, KINDS[Math.floor(roll(v, "kind", n) * KINDS.length)]);
		o.from += n * 2;
		const there = o.from + (o.cells.length - 1) * o.pace;
		o.at = k;
		o.breaks = falls && sent === 0;
		o.due = Math.round(sent === 0 || roll(v, "through", n) < .45 ? there + 14 : o.from + 5 + (there - o.from) * (.45 + roll(v, "stopped", n) * .5));
		if (roll(v, "torch", n) < .3) o.burnt = true;
		sent++;
	});
	return sent > 0;
}
/** A root is waiting for somebody near the edge of the lost ground. */
function snatch(v) {
	const w = v.wild;
	if (w.caught || w.raid || !spare(v)) return false;
	const d = far(v);
	const ok = openly(v);
	const near = spots((c) => {
		const q = d[at(...c)] - w.hold;
		return q > .6 && q < 3 && ok(c) && ok([c[0] + 1, c[1]]) && ok([c[0] - 1, c[1]]) && up(v).every((f) => {
			const [x, y] = whereabouts(f, v.hour);
			return span(x - c[0], y - c[1]) > 2.5;
		});
	});
	const grown = living(v).filter((p) => years(v, p) === "grown" && p.id !== w.struck?.id);
	if (!near.length || grown.length < 6) return false;
	const doors = sound(v).filter((h) => homely(v, h.plot)).map((h) => [v.plots[h.plot].x, v.plots[h.plot].y + 2]);
	const off = (c) => Math.min(99, ...doors.map((o) => span(o[0] - c[0], o[1] - c[1])));
	const [x, y] = near.sort((a, b) => off(a) - off(b))[Math.floor(roll(v, "where") * Math.min(near.length, 12))];
	w.caught = {
		id: grown[Math.floor(roll(v, "who") * grown.length)].id,
		x,
		y,
		from: v.hour + 6
	};
	return true;
}
var spare = (v) => living(v).length > 18;
/** Takes a house, and whoever lived there moves in with the neighbors. */
function seize(v, plot) {
	const w = v.wild;
	const h = v.houses.find((o) => o.plot === plot);
	if (!h || w.seized.some((s) => s.plot === plot)) return;
	w.seized.push({
		plot,
		hour: v.hour
	});
	h.worn = 2;
	const rest = sound(v).filter((o) => o.plot !== plot && homely(v, o.plot));
	living(v).filter((p) => p.home === plot).forEach((p, k) => {
		if (rest.length) p.home = rest[k % rest.length].plot;
	});
}
/** Food in what's been cut down, for this many people, in days. */
var feeds = (v, kind) => (kind === "bare" ? .6 : kind === "pine" ? .85 : 1) * (.5 + 16 / Math.max(8, living(v).length));
function fight(v) {
	const w = v.wild;
	for (const f of w.foes) {
		if (f.felled !== null) continue;
		if (f.due !== null && v.hour >= f.due) {
			f.felled = v.hour;
			if (f.kind === "turned") {
				bury(v);
				say(v, "They bring home their dead", "sad", `fell:${f.id}`);
			} else if (!f.burnt) {
				v.food = Math.min(6.5, v.food + feeds(v, f.kind));
				once(v, "meal", "There is food in the trees", "good", `fell:${f.id}`);
			}
			continue;
		}
		if (f.at !== void 0 && f.due !== null && arrived(f, v.hour) && v.hour >= f.due - 9) {
			if (w.fort) {
				w.fort.hurt.push({
					k: f.at,
					hour: v.hour
				});
				if (f.breaks) {
					w.fort.ring = 1;
					w.fort.hurt = [];
					for (const o of w.foes) o.at = void 0;
					say(v, "The great wall falls! They fall back", "bad", "falls");
				} else once(v, `breach${v.hour >> 5}`, "The trees break through the wall", "bad", `breach:${f.at}:${v.hour}`);
			}
			f.at = void 0;
		}
	}
	const d = far(v);
	w.foes = w.foes.filter((f) => f.felled === null ? f.due !== null || d[f.cells[f.cells.length - 1]] > w.hold - 2.2 : v.hour < f.felled + 76 + 14);
	if (w.struck && v.hour >= w.struck.hour) {
		const p = living(v).find((o) => o.id === w.struck.id);
		const f = w.foes.find((o) => o.id === w.struck.foe);
		w.struck = null;
		if (p && spare(v)) {
			die(v, p);
			say(v, f?.kind === "pine" ? "Needles kill someone" : f?.kind === "bare" ? "Roots stab someone" : "A tree kills someone", "sad", "killed");
		}
	}
	const c = w.caught;
	if (c) {
		const age = v.hour - c.from;
		const p = living(v).find((o) => o.id === c.id);
		if (!p || age > 3) w.caught = null;
		else if (age === 3) {
			die(v, p, false);
			say(v, "It turns someone into a tree!", "bad", `turned:${rise(v, [[c.x, c.y]], 2, "turned", c.id).id}`);
			w.caught = null;
		}
	}
}
/** Hunger sends them after the nearest tree. While it's asleep it can't do anything about it. */
function hunt(v) {
	const w = v.wild;
	if (up(v).some((f) => f.due !== null && f.at === void 0) || w.raid || w.seeds || v.blaze || v.hour % 3) return;
	if (v.hour % 24 < 5 || v.hour % 24 > 15) return;
	const hungry = v.food < 4.6;
	const old = up(v).filter((f) => f.due === null && arrived(f, v.hour));
	const f = old.find((f) => f.kind === "turned" && v.hour > f.from + 30) ?? (hungry ? old.find((o) => o.kind !== "turned") : null);
	if (!f) return;
	f.due = v.hour + 5 + Math.floor(roll(v, "long") * 4);
	once(v, "hunt", "They go after the trees for food", "gold", `hunt:${f.id}`);
	if (asleep(v) || w.struck || !spare(v)) return;
	const luck = roll(v, "hurt");
	const grown = living(v).filter((p) => years(v, p) === "grown" && p.id !== w.caught?.id);
	if (luck < .2 && grown.length > 8) w.struck = {
		id: grown[Math.floor(roll(v, "who") * grown.length)].id,
		foe: f.id,
		hour: f.due - 2
	};
	else if (luck < .32) snatch(v);
}
/** They wall in as much of the town as they can, and build a smaller wall inside that one. */
function defend(v) {
	const w = v.wild;
	const all = fortsOf(planOf(v));
	if (!w.fort) {
		if (v.hour - w.war < 5 || !all.length) return;
		w.fort = {
			ring: 0,
			since: [v.hour, v.hour + 34],
			hurt: []
		};
		say(v, "They build a great wall", "good", "wall");
		return;
	}
	w.fort.hurt = w.fort.hurt.filter((o) => v.hour < o.hour + 120);
	if (w.fort.ring === 1 && asleep(v) && yearDay(v) > 6.6 && yearDay(v) < 6.8 && living(v).length > 34) {
		w.fort.ring = 0;
		w.fort.since[0] = v.hour;
		w.fort.hurt = [];
		for (const o of w.foes) o.at = void 0;
		say(v, "They raise the great wall again", "good", "wall");
	}
}
/** On a winter night, those who are strongest go for the tree itself. It always comes to this before they can win. */
function plot(v) {
	const w = v.wild;
	if (w.raid) {
		const r = w.raid;
		if (v.hour === r.to - 3 && !r.wins) {
			say(v, "The great tree wakes!", "bad", "wakes");
			const there = living(v).filter((p) => r.who.includes(p.id));
			const lost = Math.min(there.length - 3, Math.max(2, Math.round(there.length * .4)), living(v).length - 18 + 4);
			for (let k = 0; k < lost; k++) die(v, there[k]);
			if (lost > 0) say(v, `${NUMBERS[lost]} ${lost === 1 ? "doesn't" : "don't"} come back`, "sad");
		}
		if (v.hour < r.to) return;
		if (r.wins) {
			w.end = "fire";
			return;
		}
		w.raid = null;
		w.failed++;
		w.hold = Math.min(planOf(v).most, w.hold + 1.6);
		v.stones = Math.min(STONES - 1, v.stones + 55);
		return;
	}
	if (v.hour % 24 !== 20 || !asleep(v) || yearDay(v) > 7.4 || w.war === null || w.caught || w.struck || v.blaze) return;
	const winters = Math.floor((v.hour - w.war) / 24 / 8);
	const strong = living(v).filter((p) => years(v, p) === "grown");
	if (strong.length < 7 || winters < 2 || w.failed && yearOf(v) === yearOf(v, w.war) + winters && v.seen.includes(`raid${yearOf(v)}`)) return;
	const last = progress(v) > .82;
	if (v.seen.includes(`raid${yearOf(v)}`) || !last && roll(v, "dare") > .75) return;
	v.seen.push(`raid${yearOf(v)}`);
	const odds = .18 + Math.min(.14, winters * .03) + Math.min(.12, living(v).length * .0016) + w.failed * .05 - (v.last === "fire" ? .14 : 0);
	const who = strong.sort((a, b) => noise(v.hour, "bold", a.id) - noise(v.hour, "bold", b.id)).slice(0, Math.min(14, Math.ceil(strong.length * .55))).map((p) => p.id);
	const d = far(v);
	const ok = openly(v);
	const rim = spots((c) => {
		const q = d[at(...c)] - w.hold;
		return q > .2 && q < 2 && ok(c);
	});
	const town = sound(v)[0] ? v.plots[sound(v)[0].plot] : {
		x: 17,
		y: 12
	};
	const gate = w.fort && fortsOf(planOf(v))[w.fort.ring].gate;
	const from = gate ? gate : rim.length ? closest(rim, [town.x, town.y]) : [town.x, town.y + 2];
	const foot = [v.site.x + (from[0] > v.site.x + 4 ? 8 : 0), Math.min(21, v.site.y + 6)];
	w.raid = {
		from: v.hour,
		to: v.hour + 10,
		wins: roll(v, "win") < odds,
		who,
		trail: (march(v, from, foot) ?? [from, foot]).map((c) => at(...c))
	};
	say(v, "They go for the great tree tonight", "gold", "raid");
}
/** The ground it takes, and gives back. */
function spread(v) {
	const w = v.wild;
	const plan = planOf(v);
	const d = yearDay(v);
	const cold = frost(v);
	const since = v.hour - w.war;
	const awake = 1 - cold;
	const strong = Math.min(1.25, living(v).length / 40);
	const rate = since < 20 ? .24 : asleep(v) ? -.062 * Math.max(.5, strong) : (d < 4 ? .05 : d < 5.7 ? .018 : .004) * awake;
	w.hold = Math.max(4.4, Math.min(plan.most, w.hold + rate));
	v.stones = Math.min(STONES, v.stones + (d < 4 ? 1.15 : d < 5.7 ? .75 : .16) * (.75 + w.hold / plan.most * .4) * GROWS);
	w.scars = w.scars.filter((s) => v.hour < s[1] + 120);
	if (v.hour % 5 === 0) {
		const h = sound(v).find((o) => !homely(v, o.plot));
		if (h && sound(v).length > 2) {
			seize(v, h.plot);
			say(v, "Vines pull down a house", "sad", `seized:${h.plot}`);
		}
	}
}
/** How quickly the tree grows, so that a war lasts five or six years. */
var GROWS = 1.122;
/** Everything that happens by itself in this age, before the ending. Says so when it's time for the next part. */
function wild(v) {
	const w = v.wild;
	if (v.phase === "grow") {
		const n = living(v).length;
		if (v.empty === null && n >= 24 && v.houses.length >= 5 && v.hour - v.founded > 480 && !v.cold && !v.fever && !v.blaze && !v.blight) return "gold";
		return null;
	}
	w.hold = Math.max(w.hold, 1.6);
	spread(v);
	fight(v);
	plot(v);
	if (w.end || v.stones >= 1e3) return "flood";
	if (v.empty !== null) return null;
	hunt(v);
	defend(v);
	const shy = w.shy && v.hour >= w.shy.from && v.hour < w.shy.to;
	if (w.shy && v.hour >= w.shy.to) {
		w.shy = null;
		say(v, "The trees come back", "good", "foe");
	}
	if (!asleep(v) && v.hour % 7 === 0 && !shy && v.hour - w.war > 14 && up(v).filter((f) => f.due === null && f.kind !== "turned").length < 3 + Math.floor(living(v).length / 25)) stalk(v);
	const d = yearDay(v);
	const turn = `march${yearOf(v)}${d < 2.2 ? "a" : "b"}`;
	if ((d > 1.1 && d < 1.8 || d > 3 && d < 3.8) && v.hour - w.war > 48 && v.hour % 24 === 8 + v.seed % 3 && !v.seen.includes(turn) && !v.blaze && !w.seeds) {
		v.seen.push(turn);
		if (advance(v)) say(v, "The trees are marching!", "bad", "march");
	}
	if (v.hour % 24 === 10 && !asleep(v) && roll(v, "reach") < .11) snatch(v);
	const when = v.hour - v.founded;
	if (when % 192 === 158) {
		if (mild(v)) say(v, "No snow this winter. It never sleeps", "bad");
		else say(v, "Snow. The great tree sleeps", "good", "frost");
	}
	if (when % 192 === 168 && !mild(v)) once(v, "back", "They take back the valley", "good", "retake");
	if (when % 192 === 24 && v.hour - w.war > 144) say(v, "Spring. The great tree wakes", "bad", "thaw");
	happen(v);
	return null;
}
/** Anything on the go that shouldn't be made worse? */
var embattled = (v) => {
	const w = v.wild;
	return !!w && (!!w.raid || !!w.pollen || !!w.storm || !!w.seeds || !!w.sprouts || up(v).some((f) => f.at !== void 0));
};
/** All of it stops at once. */
function truce(w) {
	w.pollen = w.storm = w.seeds = w.sprouts = w.shy = w.caught = w.struck = w.raid = null;
}
var THORNY = {
	pollen(v) {
		const w = v.wild;
		w.pollen = {
			from: v.hour,
			to: v.hour + 40,
			way: planOf(v).heart[0] < 17.5 ? 1 : -1
		};
		say(v, "A cloud of pollen!", "bad", "pollen");
	},
	sprouts(v) {
		const w = v.wild;
		const all = Array.from({ length: Math.min(v.yard.length, v.graves.length) }, (_, k) => k).filter((k) => !held(v, at(...v.graves[k])));
		if (all.length < 3) {
			THORNY.seeds(v);
			return;
		}
		w.sprouts = {
			from: v.hour,
			to: v.hour + 26,
			graves: all.sort((a, b) => roll(v, "grave", a) - roll(v, "grave", b)).slice(0, 5)
		};
		say(v, "Something grows from the graves!", "bad", "sprouts");
	},
	thunder(v) {
		const w = v.wild;
		const ok = openly(v);
		const lost = spots((c) => ok(c) && held(v, at(...c)));
		const any = spots(ok);
		const bolts = Array.from({ length: 5 }, (_, k) => {
			const from = lost.length && k % 2 === 0 ? lost : any;
			return {
				i: at(...from[Math.floor(roll(v, "bolt", k) * from.length)]),
				hour: v.hour + 4 + k * 3
			};
		});
		const homes = sound(v).filter((h) => h.burning === void 0);
		if (homes.length > 4 && roll(v, "roof") < .4) {
			const h = homes[Math.floor(roll(v, "which") * homes.length)];
			bolts[3] = {
				...bolts[3],
				plot: h.plot,
				i: at(v.plots[h.plot].x, v.plots[h.plot].y)
			};
		}
		w.storm = {
			from: v.hour,
			to: v.hour + 20,
			bolts
		};
		say(v, "A thunderstorm", "bad", "dark");
	},
	seeds(v) {
		const w = v.wild;
		const ok = openly(v, true);
		const open = spots((c) => ok(c) && !held(v, at(...c)));
		if (open.length < 8) {
			THORNY.thunder(v);
			return;
		}
		const lands = Array.from({ length: 9 }, (_, k) => ({
			i: at(...open[Math.floor(roll(v, "pod", k) * open.length)]),
			hour: v.hour + 4 + k
		}));
		const homes = sound(v).filter((h) => homely(v, h.plot) && h.burning === void 0);
		if (homes.length > 5 && roll(v, "roof") < .5) {
			const h = homes[Math.floor(roll(v, "which") * homes.length)];
			lands[5] = {
				...lands[5],
				plot: h.plot,
				i: at(v.plots[h.plot].x, v.plots[h.plot].y)
			};
		}
		w.seeds = {
			from: v.hour,
			to: v.hour + 34,
			lands
		};
		say(v, "It is raining seeds!", "bad", "seeds");
	},
	shy(v) {
		const w = v.wild;
		w.shy = {
			from: v.hour,
			peak: v.hour + 20,
			to: v.hour + 81.6,
			deadly: false
		};
		w.foes = w.foes.filter((f) => f.due !== null || f.kind === "turned" || f.felled !== null);
		v.food = Math.min(v.food, 3);
		say(v, "The trees keep away. There is no food", "bad", "shy");
	},
	march(v) {
		if (!advance(v)) THORNY.seeds(v);
		else say(v, "The trees are marching!", "bad", "march");
	},
	vines(v) {
		if (!snatch(v)) THORNY.seeds(v);
	},
	/** For whoever asked to see one: on to the next winter night, and out they go. */
	raid(v) {
		const w = v.wild;
		w.war = Math.min(w.war, v.hour - 576);
		for (let n = 0; n < 432 && !w.raid && v.phase === "build"; n++) if (v.hour % 24 === 19 && asleep(v) && yearDay(v) < 7.2) {
			w.caught = w.struck = null;
			v.seen = v.seen.filter((s) => s !== `raid${yearOf(v)}`);
			const had = v.stones;
			v.stones = STONES * .9;
			step(v);
			v.stones = had;
		} else step(v);
	}
};
/** What's under way, an hour at a time. */
function happen(v) {
	const w = v.wild;
	if (w.pollen) {
		if (v.hour === w.pollen.from + 16 && !v.fever) {
			const homes = sound(v).filter((h) => h.sick === void 0);
			for (const h of homes.sort((a, b) => roll(v, "sneeze", a.plot) - roll(v, "sneeze", b.plot)).slice(0, Math.ceil(homes.length * .45))) h.sick = v.hour + 62;
			v.fever = {
				from: v.hour,
				peak: v.hour + 30,
				to: v.hour + 74,
				deadly: false
			};
			say(v, "The pollen makes them sick", "sick");
		}
		if (v.hour >= w.pollen.to || asleep(v)) w.pollen = null;
	}
	if (w.storm) {
		for (const o of w.storm.bolts) if (o.hour === v.hour) {
			once(v, `bolt${w.storm.from}`, "Lightning strikes", "bad", "bolt");
			const h = o.plot === void 0 ? void 0 : v.houses.find((q) => q.plot === o.plot && q.burning === void 0);
			if (h) {
				kindle(v, h);
				say(v, "A house is on fire!", "bad");
			} else if (held(v, o.i)) {
				const [x, y] = [o.i % 35, Math.floor(o.i / 35)];
				for (let b = y - 2; b <= y + 2; b++) for (let a = x - 2; a <= x + 2; a++) if (a >= 0 && a < 35 && b >= 4 && b < 22 && span(a - x, b - y) < 1.7 + noise("burns", a, b) && held(v, at(a, b))) w.scars.push([at(a, b), v.hour]);
				once(v, `burns${w.storm.from}`, "The thorns catch fire", "good", "scar");
			}
		}
		if (v.hour >= w.storm.to) w.storm = null;
	}
	if (w.seeds) {
		for (const o of w.seeds.lands) if (o.hour === v.hour && o.plot !== void 0 && v.houses.some((h) => h.plot === o.plot && !h.worn)) {
			seize(v, o.plot);
			say(v, "A seed takes over a house", "sad", `seized:${o.plot}`);
		}
		if (v.hour >= w.seeds.to) {
			w.seeds = null;
			say(v, "They dig out the last of the seeds", "good", "weeded");
		}
	}
	if (w.sprouts) {
		if (v.hour === w.sprouts.from + 8 && spare(v) && roll(v, "bitten") < .5) snatch(v);
		if (v.hour >= w.sprouts.to) {
			w.sprouts = null;
			say(v, "The dead are at rest again", "good", "rested");
		}
	}
}
/** One hour of the golden age. */
function tend(v, part) {
	const w = v.wild;
	v.rings = part;
	if (part > .7) once(v, "dig", "They dig pools and channels", "gold", "planted:0.02");
	if (part > 3) once(v, "beds", "Flowers, blossom and fruit", "gold", "planted:0.3");
	if (part > 7.6) once(v, "golden", "The great garden", "gold", "planted:0.97");
	if (part > 11.8 && w.sprout === null) {
		w.sprout = v.hour;
		say(v, "Nobody planted this one", "gold", "sapling");
	}
	if (w.sprout !== null) {
		v.stones = Math.min(80, Math.round((v.hour - w.sprout) / (5.6 * 24) * 80));
		if (part > 12.3) once(v, "water", "They water it anyway", "good", "watering");
		if (part > 13.3) once(v, "odd", "The flowers near it are dying", "bad", "wilting");
		if (part > 13) w.hold = Math.min(1.8, w.hold + .04);
	}
}
/** It opens its eyes. */
function awaken(v) {
	const w = v.wild;
	w.war = v.hour;
	v.rings = 0;
	for (const f of v.farms) f.weeds = f.opened !== null;
	v.nextEvent = v.hour + 96;
	say(v, "The garden turns on them!", "bad", "eyes");
}
function finish(v) {
	const w = v.wild;
	const end = w.end ??= "drink";
	truce(w);
	v.fever = v.blight = v.storm = v.high = null;
	for (const h of v.houses) h.sick = void 0;
	if (end === "fire") say(v, "The great tree burns!", "gold", "ablaze");
	else {
		v.stones = STONES;
		say(v, "There is no water left", "bad", "drying");
	}
}
/** One hour of it burning down, or drinking the valley dry. */
function fall(v, f) {
	const w = v.wild;
	if (w.end === "fire") {
		v.stones = Math.max(0, v.stones - STONES / 80);
		if (v.hour - v.since === 6) say(v, "Its trees fall where they stand", "good", "drop");
		for (const o of w.foes) if (o.felled === null && v.hour - v.since > 4 + noise("drops", o.id) * 8) {
			o.felled = v.hour;
			o.due = v.hour;
			if (o.kind === "turned") bury(v);
		}
		w.hold = Math.max(0, w.hold - .16);
		return;
	}
	w.dry = Math.min(1, f);
	w.hold = Math.max(0, w.hold - .06);
	for (const o of w.foes) if (o.felled === null && v.hour - v.since > 10 + noise("drops", o.id) * 50) {
		o.felled = v.hour;
		o.due = v.hour;
	}
	if (f > .35) once(v, "gold", "Its leaves turn gold and fall", "sad");
	if (f > .6) once(v, "dust", "The valley turns to dust", "sad", "dusty");
}
/** Peace, for as long as it takes the fire to find the mountain. */
function rebuild(v, days) {
	const w = v.wild;
	v.stones = 0;
	w.hold = Math.max(0, w.hold - .1);
	w.foes = w.foes.filter((f) => f.felled !== null && v.hour < f.felled + 76 + 60);
	if (days > .3) once(v, "peace", "The war is over", "gold");
	if (v.hour % 10 === 0) {
		const f = v.farms.find((o) => o.weeds || o.opened === null);
		if (f) {
			f.weeds = false;
			f.opened = v.hour;
			f.sown = v.hour;
			f.ripens = 60;
		}
	}
	if (days > 1.6) once(v, "sow", "They plant again", "good", "replant");
	w.seized = w.seized.filter((s) => v.hour < s.hour || v.hour - v.since < 20 + noise("rid", s.plot) * 90);
	w.ember = Math.max(0, Math.min(1, (days - 1) / (LASTS_GREEN.peace - 4)));
	if (days > 4) once(v, "smoke", "Something still smokes underground", "bad", "ember");
	if (days > LASTS_GREEN.peace - 4.4) once(v, "warm", "The mountain is smoking", "bad", "wisp");
	if (days > LASTS_GREEN.peace - 3) {
		if (!w.flows.length) {
			const cells = planOf(v).root.slice().reverse();
			pour(w.flows, v.hour, "river", cells.slice(0, 1), 2);
		}
		once(v, "erupts", "The fire has reached the mountain!", "bad", "erupts");
		once(v, "leave", "They run for their lives", "sad", "leave");
		setOut(v, w, days - LASTS_GREEN.peace + 3, STAY);
	}
}
/** They leave the dust behind. */
function abandon(v, days) {
	const w = v.wild;
	w.dry = 1;
	w.hold = Math.max(0, w.hold - .12);
	if (days > .4) once(v, "leave", "They leave to look for water", "sad", "leave");
	setOut(v, w, days, 0);
}
var LONGEST = (v) => v.wild.end === "fire" ? LASTS_GREEN.peace : LASTS_GREEN.leaving;
// src/city/plans.ts
var planFor = (v) => v.sea ? planOf$1(v) : v.magma ? planOf$2(v) : v.polluted ? planOf$3(v) : v.wild ? planOf(v) : v.hearth ?? null;
/** Is this valley still laid out the way its plan says? If the rules for laying it out have changed, a world that was begun by the old ones can't go on. */
function fits(v) {
	const plots = planFor(v)?.plots ?? layGround(v.seed, v.arid && v.old ? v.old : void 0).plots;
	return plots.length <= v.plots.length && plots.every((p, k) => p.x === v.plots[k].x && p.y === v.plots[k].y);
}
// src/city/real.ts
/** Sixteen days go by in the valley for each one here, so every real day is two years: a valley hour is just under four minutes. */
var HOUR_MS = 225e3;
/** How much longer people take over a piece of work on the wall than in a copy: a good part of a valley hour. */
var SLOW = HOUR_MS / 1e3 * .9;
var KEY = "little-wall-world";
/** What it was called before. A valley saved under that name still loads. */
var OLD = "living-valley-city";
var FORMAT = 1;
var DAY_MS = 864e5;
/** A new valley starts at once, with two people walking in. */
function begin(seed, now) {
	const valley = newValley(seed);
	return {
		valley,
		zero: now - valley.hour * HOUR_MS
	};
}
/** The time of day in the valley, with fractions. */
var clock = (r, now) => Math.max(r.valley.hour, Math.min(r.valley.hour + 1, (now - r.zero) / HOUR_MS));
var toText = (r) => JSON.stringify({
	format: FORMAT,
	zero: r.zero,
	valley: r.valley
});
function fromText(text) {
	const o = JSON.parse(text);
	if (o?.format !== FORMAT || typeof o.zero !== "number" || !Array.isArray(o.valley?.people) || typeof o.valley.hour !== "number") throw new Error("This is not a valley");
	const valley = o.valley;
	if (!valley.people.length && valley.empty === null && ageOf(valley) === "land") throw new Error("Nobody lives here yet");
	valley.news = valley.news.slice(-40);
	return {
		valley,
		zero: o.zero
	};
}
/** A clock that was wrong and has been put right shouldn't freeze the valley, or run it through a hundred ages. */
function steady(r, now) {
	const ahead = r.zero + r.valley.hour * HOUR_MS - now;
	if (ahead > DAY_MS || ahead < -400 * DAY_MS) r.zero = now - r.valley.hour * HOUR_MS;
}
/** Runs the valley up to the present, until `spent` says there's no more time for now. True once it's there. */
function catchUp(r, now, spent) {
	while (r.zero + (r.valley.hour + 1) * HOUR_MS <= now) {
		step(r.valley);
		if (over(r.valley)) {
			const next = follow(r.valley);
			r.zero += (r.valley.hour - next.hour) * HOUR_MS;
			r.valley = next;
		}
		if (spent()) return false;
	}
	return true;
}
/** Only used where there's no shared world: on the dev server, and in a copy saved as a file. */
function load(now) {
	for (const key of [
		KEY,
		`${KEY}-backup`,
		OLD,
		`${OLD}-backup`
	]) try {
		const text = localStorage.getItem(key);
		if (!text) continue;
		const r = fromText(text);
		steady(r, now);
		return r;
	} catch (e) {
		console.warn("Could not read", key, e);
	}
	return begin(Math.floor(Math.random() * 9e3) + 1, now);
}
var kept = 0;
function save(r) {
	const text = toText(r);
	store(KEY, text);
	if (Date.now() - kept > DAY_MS / 4) {
		store(`${KEY}-backup`, text);
		kept = Date.now();
	}
}
function store(key, text) {
	try {
		localStorage.setItem(key, text);
	} catch {}
}
var SHARED = `${KEY}-shared`;
function readWorld(text) {
	const o = JSON.parse(text);
	if (typeof o?.id !== "string" || typeof o.build !== "string") throw new Error("This is not a world");
	fromText(text);
	return {
		id: o.id,
		build: o.build,
		text
	};
}
/** The world as it is now. What this version of the page had already worked out from the same snapshot saves it doing so again. */
function join(w, now, build) {
	try {
		const o = JSON.parse(localStorage.getItem(SHARED) ?? "null");
		if (o?.id === w.id && o.build === build) {
			const r = fromText(o.text);
			if (!early(r, now)) return r;
		}
	} catch {}
	return fromText(w.text);
}
/** Has this gone further than the present? Then the clock was wrong at some point, and it has to start from the snapshot again. */
var early = (r, now) => r.zero + r.valley.hour * HOUR_MS > now + 2 * HOUR_MS;
var keep = (w, r, build) => store(SHARED, JSON.stringify({
	id: w.id,
	build,
	text: toText(r)
}));
/** The last world seen here, for when the site can't be reached. */
function remembered() {
	try {
		const o = JSON.parse(localStorage.getItem(SHARED) ?? "null");
		return o && fromText(o.text) ? o : null;
	} catch {
		return null;
	}
}
export { HOUR_MS, SLOW, begin, catchUp, clock, early, fits, fromText, join, keep, load, readWorld, remembered, save, steady, toText };
