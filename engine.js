(() => {
  const game = globalThis.SheepMatch3 = globalThis.SheepMatch3 || {};
  const typesOf = tiles => tiles.map(t => typeof t === 'string' ? t : t.id);
  const pick = (list, rng) => list[Math.floor(rng() * list.length)];
  const copy = board => board.map(row => row.slice());
  const at = (board, p) => board[p.row][p.col];
  const key = p => p.row + ',' + p.col;
  const same = (a, b) => a.row === b.row && a.col === b.col;
  const areAdjacent = (a, b) => Math.abs(a.row - b.row) + Math.abs(a.col - b.col) === 1;
  const directions = [[0, 1, 'row'], [1, 0, 'col']];
  const fence = () => ({ uid: -1, blocked: true, type: null, special: null, mud: 0, ice: 0, crate: 0 });
  const voidCell = () => ({ uid: -2, void: true, blocked: true, type: null, special: null, mud: 0, ice: 0, crate: 0 });
  const crateTile = (uid, layers) => ({ uid, type: null, special: null, mud: 0, ice: 0, crate: layers === 2 ? 2 : 1 });
  const isVoid = t => Boolean(t && t.void);
  const isCrate = t => Number(t?.crate || 0) > 0;
  const isIce = t => Number(t?.ice || 0) > 0;
  const isSolidBlocker = t => Boolean(t && ((t.blocked && !t.void) || isCrate(t) || isIce(t)));
  const isMovable = t => Boolean(t && !t.blocked && !isCrate(t) && !isIce(t));
  const isAnchor = t => Boolean(t && (t.blocked || isCrate(t) || isIce(t)));
  const isSwappable = t => Boolean(t && !t.blocked && !isCrate(t) && !isIce(t));
  const onCell = (tile, cell) => ({ ...tile, mud: Number(cell.mud || 0), ice: Number(cell.ice || 0), crate: Number(cell.crate || 0) });
  const isLine = special => special === 'row' || special === 'col';
  const directSwap = (x, y) => isSwappable(x) && isSwappable(y) && (x.special === 'rainbow' || y.special === 'rainbow' ||
    !!(x.special && y.special));

  function swap(board, a, b) {
    const first = at(board, a), second = at(board, b);
    board[a.row][a.col] = onCell(second, first);
    board[b.row][b.col] = onCell(first, second);
  }

  // For a swap, only runs crossing one of the two changed cells can be new.
  function findMatches(board, changed) {
    const runs = [];
    for (const [dr, dc, direction] of directions) {
      function scan(row, col) {
        const tile = board[row][col];
        if (tile.blocked || isCrate(tile) || tile.special === 'rainbow') return;
        const type = tile.type;
        if (changed) {
          while (board[row-dr]?.[col-dc]?.type === type) { row -= dr; col -= dc; }
        } else if (board[row-dr]?.[col-dc]?.type === type) return;
        let n = 1;
        while (board[row+n*dr]?.[col+n*dc]?.type === type) n++;
        if (n >= 3) {
          const cells = Array.from({ length: n }, (_, i) => ({ row: row+i*dr, col: col+i*dc }));
          runs.push({ direction, type, cells });
        }
      }
      if (changed) changed.forEach(p => scan(p.row, p.col));
      else board.forEach((line, row) => line.forEach((_, col) => scan(row, col)));
    }
    return runs;
  }

  function findValidMoves(board, scoring) {
    const work = copy(board);
    const moves = [];
    work.forEach((line, row) => line.forEach((first, col) => {
      if (!isSwappable(first)) return;
      const a = { row, col };
      for (const b of [{ row: row+1, col }, { row, col: col+1 }]) {
        const second = work[b.row]?.[b.col];
        if (!isSwappable(second)) continue;
        const direct = directSwap(first, second);
        if (!direct && first.type === second.type) continue;
        swap(work, a, b);
        const runs = direct ? [] : findMatches(work, [a, b]);
        if (direct || runs.length) {
          const move = { a, b };
          if (scoring) {
            const plan = planClear(work, runs, [b, a], direct);
            move.score = typeof scoring === 'function' ? scoring(plan) : scorePlan(plan, scoring, 0);
          }
          moves.push(move);
        }
        work[row][col] = first;
        work[b.row][b.col] = second;
      }
    }));
    return moves;
  }

  // Reserve a playable triple and a donor beside it for degenerate random streams.
  function plantMove(board, types) {
    for (let r = 0; r < board.length; r++) {
      for (let c = 0; c < board[0].length; c++) {
        for (const [dr, dc] of directions) {
          const three = [0, 1, 2].map(i => board[r+i*dr]?.[c+i*dc]);
          if (three.some(t => !isSwappable(t))) continue;
          for (const i of [1, 0, 2]) {
            for (const [y, x] of [[1,0],[-1,0],[0,1],[0,-1]]) {
              const donor = board[r+i*dr+y]?.[c+i*dc+x];
              if (!isSwappable(donor) || three.includes(donor)) continue;
              for (const tile of board.flat()) if (!isAnchor(tile)) tile.type = null;
              for (const tile of three) tile.type = types[0];
              three[i].type = types[1];
              donor.type = types[0];
              function fill(index) {
                if (index === board.length * board[0].length) return true;
                const row = Math.floor(index / board[0].length), col = index % board[0].length;
                const tile = board[row][col];
                if (tile.blocked || isCrate(tile) || tile.type !== null) return fill(index + 1);
                for (const type of types) {
                  tile.type = type;
                  if (!findMatches(board, [{ row, col }]).length && fill(index + 1)) return true;
                }
                tile.type = null;
                return false;
              }
              if (fill(0)) return board;
            }
          }
        }
      }
    }
    throw new RangeError('Layout has no possible swap');
  }

  function createBoard(rows, cols, tileTypes, rng = Math.random, layout = {}) {
    const types = [...new Set(typesOf(tileTypes))];
    if (types.length < 3 || rows < 2 || cols < 3) throw new RangeError('Need 3 types and a 2×3 board');
    const board = Array.from({ length: rows }, (_, r) => Array.from({ length: cols }, (_, c) =>
      ({ uid: r * cols + c + 1, type: null, special: null, mud: 0, ice: 0, crate: 0 })));
    for (const [r,c,layers = 1] of layout.mud || []) board[r][c].mud = layers === 2 ? 2 : 1;
    for (const [r,c,layers = 1] of layout.ice || []) board[r][c].ice = layers === 2 ? 2 : 1;
    for (const [r,c,layers = 1] of layout.crate || []) board[r][c] = crateTile(board[r][c].uid, layers);
    for (const [r,c] of layout.blocked || []) board[r][c] = fence();
    for (const [r,c] of layout.voids || []) board[r][c] = voidCell();
    const minimum = Math.max(1, layout.minInitialMoves || 1);
    for (let attempt = 0; attempt < 24; attempt++) {
      board.forEach((line, r) => line.forEach((tile, c) => {
        if (tile.blocked || isCrate(tile)) return;
        const allowed = types.filter(t =>
          !(c >= 2 && line[c-1].type === t && line[c-2].type === t) &&
          !(r >= 2 && board[r-1][c].type === t && board[r-2][c].type === t));
        tile.type = pick(allowed.length ? allowed : types, rng);
      }));
      if (!findMatches(board).length && findValidMoves(board).length >= minimum) return board;
    }
    // A checkerboard supplies many swaps even if the random stream never changes.
    board.forEach((line,r) => line.forEach((tile,c) => {
      if (!tile.blocked && !isCrate(tile)) tile.type = types[(r+c)%2];
    }));
    if (findValidMoves(board).length >= minimum) return board;
    plantMove(board, types);
    if (findValidMoves(board).length < minimum) throw new RangeError('Not enough opening moves');
    return board;
  }

  function reshuffle(board, types, rng = Math.random, avoidSame = false) {
    const tiles = board.flat().filter(t => isSwappable(t));
    const sigOf = list => list.map(t => t.type + ':' + (t.special || '')).join('|');
    const origSig = avoidSame && tiles.length >= 2 ? sigOf(tiles) : null;
    const canChange = origSig !== null && new Set(tiles.map(t => t.type + ':' + (t.special || ''))).size >= 2;
    for (let n = 0; n < 64; n++) {
      for (let i = tiles.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        [tiles[i], tiles[j]] = [tiles[j], tiles[i]];
      }
      if (canChange && n < 32 && sigOf(tiles) === origSig) continue;
      let k = 0;
      const candidate = board.map(line => line.map(t => !isSwappable(t) ? t : onCell(tiles[k++], t)));
      if (!findMatches(candidate).length && findValidMoves(candidate).length) return candidate;
    }
    const layout = { blocked: [], voids: [], mud: [], ice: [], crate: [] };
    board.forEach((line, r) => line.forEach((t, c) => {
      if (isVoid(t)) layout.voids.push([r,c]);
      else if (t.blocked) layout.blocked.push([r,c]);
      if (t.mud) layout.mud.push([r,c,t.mud]);
      if (isIce(t)) layout.ice.push([r,c,t.ice]);
      if (isCrate(t)) layout.crate.push([r,c,t.crate]);
    }));
    const fresh = createBoard(board.length, board[0].length, types, rng, layout);
    return fresh.map((line, r) => line.map((t, c) => {
      const old = board[r][c];
      return !isSwappable(old) || old.special === 'rainbow' ? old : { ...old, type: t.type };
    }));
  }

  // One reward per connected set of runs. A five takes precedence over a corner.
  function spawnForMatches(runs, preferred, board) {
    const spawned = new Map();
    if (!runs.length || (runs.length === 1 && runs[0].cells.length === 3)) return spawned;
    const isFree = q => !board || !isIce(board[q.row]?.[q.col]);
    const pending = new Set(runs);
    for (const first of pending) {
      const group = [first], occupied = new Set(), crosses = [];
      pending.delete(first);
      for (const run of group) {
        for (const p of run.cells) {
          if (occupied.has(key(p))) crosses.push(p);
          occupied.add(key(p));
        }
        for (const other of pending) {
          if (other.cells.some(p => occupied.has(key(p)))) {
            group.push(other);
            pending.delete(other);
          }
        }
      }
      const longest = group.slice().sort((a,b) => b.cells.length - a.cells.length ||
        (a.direction === 'col') - (b.direction === 'col') ||
        a.cells[0].row - b.cells[0].row || a.cells[0].col - b.cells[0].col)[0];
      const { cells, direction } = longest;
      let p, special;
      if (crosses.length && cells.length < 5) {
        const sorted = crosses.sort((a,b) => a.row - b.row || a.col - b.col);
        p = sorted.find(isFree) || cells.find(isFree);
        if (!p) continue;
        const corner = group.every(run => !run.cells.slice(1,-1).some(q => same(sorted[0],q)));
        special = corner ? 'bigBomb' : 'bomb';
      } else if (cells.length >= 4) {
        p = preferred.find(q => cells.some(x => same(x,q)) && isFree(q)) ||
          cells.find(q => isFree(q) && same(q, cells[Math.floor(cells.length / 2)])) ||
          cells.find(isFree);
        if (!p) continue;
        special = cells.length >= 5 ? 'rainbow' : direction;
      } else continue;
      spawned.set(key(p), { ...p, special });
    }
    return spawned;
  }

  function dominantType(board) {
    const counts = new Map();
    for (const t of board.flat()) {
      if (!t.blocked && !isCrate(t) && t.special !== 'rainbow') counts.set(t.type, (counts.get(t.type) || 0) + 1);
    }
    let best, max = 0;
    for (const [type,n] of counts) if (n > max) { best = type; max = n; }
    return best;
  }

  function planClear(board, runs, preferred, direct, effect) {
    const spawned = spawnForMatches(runs, preferred, board);
    const queue = new Map(), iceHits = new Map(), crateHits = new Map();
    const activated = [], lines = [], blasts = [], rainbows = [];
    let combo = null;
    function enqueue(p) {
      const t = board[p.row]?.[p.col];
      if (!t || t.blocked) return;
      if (isCrate(t)) { crateHits.set(key(p), p); return; }
      if (isIce(t)) { iceHits.set(key(p), p); return; }
      if (!spawned.has(key(p))) queue.set(key(p), p);
    }
    function line({ row, col }, special) {
      if (!board[row]?.[col]) return;
      lines.push({ row, col, special });
      if (special === 'row') board[row].forEach((_, c) => enqueue({ row, col:c }));
      else board.forEach((_, r) => enqueue({ row:r, col }));
    }
    function blast({ row, col }, radius) {
      blasts.push({ row, col, radius });
      for (let r = row-radius; r <= row+radius; r++)
        for (let c = col-radius; c <= col+radius; c++) enqueue({ row:r, col:c });
    }
    function fire(p, special) {
      if (isLine(special)) line(p, special);
      else if (special === 'rainbow') colorClear(p, dominantType(board));
      else blast(p, special === 'bigBomb' ? 2 : 1);
    }
    function colorClear(origin, type, convert) {
      rainbows.push({ ...origin, type });
      board.forEach((row,r) => row.forEach((tile,c) => {
        if (tile.blocked || isCrate(tile) || (type !== null && tile.type !== type)) return;
        const p = { row:r, col:c };
        enqueue(p);
        if (convert && !isIce(tile)) fire(p, convert);
      }));
    }
    if (effect) {
      const center = { row: Math.floor(board.length / 2), col: Math.floor(board[0].length / 2) };
      if (effect.type === 'hammer') enqueue({ row: effect.row, col: effect.col });
      else if (effect.type === 'clear_line') line({ ...center, [effect.axis]: effect.index }, effect.axis);
      else colorClear(center, effect.color);
    } else if (direct) {
      const [b,a] = preferred;
      const x = at(board,b), y = at(board,a);
      enqueue(a);
      enqueue(b);
      if (x.special === 'rainbow' || y.special === 'rainbow') {
        const fromB = x.special === 'rainbow';
        const other = fromB ? y : x;
        const both = other.special === 'rainbow';
        combo = both ? 'doubleRainbow' : !other.special ? 'color' :
          isLine(other.special) ? 'rainbowLine' : 'rainbowBomb';
        colorClear(fromB ? b : a, both ? null : other.type, both ? null : other.special);
      } else if (isLine(x.special) || isLine(y.special)) {
        const wide = !isLine(x.special) || !isLine(y.special);
        combo = wide ? 'lineBomb' : 'cross';
        const width = wide ? 1 : 0;
        for (let i = -width; i <= width; i++) {
          line({ row:b.row+i, col:b.col }, 'row');
          line({ row:b.row, col:b.col+i }, 'col');
        }
      } else {
        combo = 'doubleBomb';
        blast(b, x.special === 'bigBomb' || y.special === 'bigBomb' ? 3 : 2);
      }
    } else {
      runs.forEach(run => run.cells.forEach(enqueue));
    }
    // Each original special earns one activation, even if hit by several effects.
    // The two swapped pieces already contributed their joint effect above.
    for (const p of queue.values()) {
      const special = at(board, p).special;
      if (!special) continue;
      activated.push({ ...p, special });
      if (!direct || !preferred.some(q => same(p,q))) fire(p, special);
    }
    // Adjacent crate splash: orthogonal neighbors of any cleared or thawed cell.
    // Crates only lose 1 layer per step even if touched on multiple sides.
    if (effect?.type !== 'hammer') {
      for (const p of [...queue.values(), ...iceHits.values()]) {
        for (const [dr, dc] of [[1,0],[-1,0],[0,1],[0,-1]]) {
          const np = { row: p.row + dr, col: p.col + dc };
          if (isCrate(board[np.row]?.[np.col])) crateHits.set(key(np), np);
        }
      }
    }
    const cleared = [...queue.values()];
    const mudCleared = [], iceCleared = [], crateCleared = [], clearedTypes = {};
    for (const { row, col } of cleared) {
      const { type, mud } = board[row][col];
      if (type !== 'rainbow') clearedTypes[type] = (clearedTypes[type] || 0) + 1;
      if (mud > 0) mudCleared.push({ row, col, remaining: mud - 1 });
    }
    for (const { row, col } of iceHits.values()) {
      iceCleared.push({ row, col, remaining: Math.max(0, Number(board[row][col].ice || 0) - 1) });
    }
    for (const { row, col } of crateHits.values()) {
      crateCleared.push({ row, col, remaining: Math.max(0, Number(board[row][col].crate || 0) - 1) });
    }
    return { cleared, spawned: [...spawned.values()], activated, lines, blasts, rainbows, combo,
      mudCleared, iceCleared, crateCleared, clearedTypes };
  }

  function scorePlan(plan, scoring, index, mudBonusAddon = 0) {
    const base = plan.cleared.length * scoring.perTile + plan.spawned.length * scoring.fourBonus +
      plan.activated.length * scoring.lineBonus +
      plan.mudCleared.length * ((scoring.mudBonus || 0) + mudBonusAddon) +
      (plan.iceCleared?.length || 0) * (scoring.iceBonus || 40) +
      (plan.crateCleared?.length || 0) * (scoring.crateBonus || 45);
    return Math.round(base * (1 + index * scoring.comboStep));
  }

  function pickRefill(pool, rng, bias) {
    if (!bias?.boostTypes.length) return pick(pool, rng);
    const weights = pool.map(t => bias.boostTypes.includes(t) ? bias.boostFactor : 1);
    let roll = rng() * weights.reduce((sum,w) => sum + w, 0);
    for (let i = 0; i < pool.length; i++) {
      roll -= weights[i];
      if (roll < 0) return pool[i];
    }
    return pool[pool.length - 1];
  }

  function resolveSwap(board, a, b, tileTypes, scoring, rng = Math.random, options = {}) {
    const playable = p => p && Number.isInteger(p.row) && Number.isInteger(p.col) &&
      board[p.row]?.[p.col] && isSwappable(at(board, p));
    if (!playable(a) || !playable(b) || !areAdjacent(a, b)) return { valid: false };
    const direct = directSwap(at(board,a), at(board,b));
    if (!direct && at(board,a).type === at(board,b).type) return { valid: false };
    const work = copy(board);
    swap(work, a, b);
    const runs = direct ? [] : findMatches(work, [a, b]);
    if (!direct && !runs.length) return { valid: false };
    return resolvePlans(work, planClear(work, runs, [b,a], direct), tileTypes, scoring, rng, options);
  }

  function resolveSkillEffect(board, effect, tileTypes, scoring, rng = Math.random, options = {}) {
    const valid = effect?.type === 'hammer' ?
      Number.isInteger(effect.row) && Number.isInteger(effect.col) && board[effect.row]?.[effect.col] && !at(board, effect).blocked :
      effect?.type === 'clear_line' ? isLine(effect.axis) && Number.isInteger(effect.index) &&
        effect.index >= 0 && effect.index < (effect.axis === 'row' ? board.length : board[0].length) :
      effect?.type === 'clear_color' && typeof effect.color === 'string' && effect.color !== 'rainbow';
    if (!valid) return { valid: false };
    const plan = planClear(board, [], [], false, effect);
    if (!plan.cleared.length && !plan.iceCleared.length && !plan.crateCleared.length) return { valid: false };
    return resolvePlans(board, plan, tileTypes, scoring, rng, options);
  }

  function resolvePlans(work, plan, tileTypes, scoring, rng, options) {
    const types = typesOf(tileTypes);
    let uid = Math.max(0, ...work.flat().map(t => Number(t.uid) || 0));
    const steps = [];
    let totalScore = 0;
    let bias = options.spawnBias;
    const remaining = new Map(options.goalProgress?.filter(g => g.type === 'collect')
      .map(g => [g.tile, g.target - g.current]));
    while (plan) {
      const mudBonus = remaining.size && [...remaining.values()].every(n => n <= 0)
        ? options.afterCollectMudBonus ?? options.mudBonusAddon : options.mudBonusAddon;
      // Stop boosting a color as soon as this clear finishes its goal.
      if (remaining.size) {
        for (const [type, count] of remaining) remaining.set(type, count - (plan.clearedTypes[type] || 0));
        if (bias) bias = { ...bias, boostTypes: bias.boostTypes.filter(t => remaining.get(t) > 0) };
      }
      const clearedSet = new Set(plan.cleared.map(key));
      const mudGrid = work.map((line, r) => line.map((cell, c) =>
        clearedSet.has(r + ',' + c) ? Math.max(0, Number(cell.mud || 0) - 1) : Number(cell.mud || 0)));
      const next = copy(work);
      for (const p of plan.spawned) {
        const tile = at(work,p);
        next[p.row][p.col] = { ...tile, type: p.special === 'rainbow' ? 'rainbow' : tile.type, special: p.special };
      }
      for (const p of plan.cleared) next[p.row][p.col] = null;
      for (const p of plan.iceCleared || []) {
        const tile = at(work, p);
        next[p.row][p.col] = { ...tile, ice: p.remaining };
      }
      for (const p of plan.crateCleared || []) {
        next[p.row][p.col] = p.remaining > 0 ? crateTile(at(work, p).uid, p.remaining) : null;
      }
      const rowsLen = next.length, colsLen = next[0].length;
      const spawnTile = (r, c) => {
        const pool = steps.length < 24 ? types : types.filter(t =>
          !(next[r+1]?.[c]?.type === t && next[r+2]?.[c]?.type === t) &&
          !(next[r][c-1]?.type === t && next[r][c-2]?.type === t));
        return { uid: ++uid, type: pickRefill(pool, rng, bias), special: null, mud: 0, ice: 0, crate: 0 };
      };
      const settleVerticalAndSpawn = () => {
        for (let col = 0; col < colsLen; col++) {
          let segStart = 0;
          while (segStart < rowsLen) {
            while (segStart < rowsLen && isSolidBlocker(next[segStart][col])) segStart++;
            if (segStart >= rowsLen) break;
            let segEnd = segStart;
            while (segEnd + 1 < rowsLen && !isSolidBlocker(next[segEnd + 1][col])) segEnd++;
            const openRows = [], survivors = [];
            for (let row = segEnd; row >= segStart; row--) {
              const tile = next[row][col];
              if (isVoid(tile)) continue;
              openRows.push(row);
              if (isMovable(tile)) survivors.push(tile);
            }
            const canSpawn = segStart === 0;
            openRows.forEach((r, i) => {
              if (survivors[i]) next[r][col] = survivors[i];
              else next[r][col] = canSpawn ? spawnTile(r, col) : null;
            });
            segStart = segEnd + 1;
          }
        }
      };
      const stepDiagonalSlide = pass => {
        let moved = false;
        for (let r = 1; r < rowsLen; r++) {
          for (let c = 0; c < colsLen; c++) {
            if (next[r][c] !== null) continue;
            const dirs = (r + c + pass) % 2 === 0 ? [-1, 1] : [1, -1];
            for (const dc of dirs) {
              const donor = next[r - 1]?.[c + dc];
              if (isMovable(donor)) {
                next[r][c] = donor;
                next[r - 1][c + dc] = null;
                moved = true;
                break;
              }
            }
          }
        }
        return moved;
      };
      settleVerticalAndSpawn();
      for (let pass = 0; pass < rowsLen * colsLen; pass++) {
        if (!stepDiagonalSlide(pass)) break;
        settleVerticalAndSpawn();
      }
      // Safety fallback for completely sealed pockets under wide solid roofs.
      for (let r = rowsLen - 1; r >= 0; r--) {
        for (let c = 0; c < colsLen; c++) {
          if (next[r][c] === null) next[r][c] = spawnTile(r, c);
        }
      }
      for (let r = 0; r < rowsLen; r++) {
        for (let c = 0; c < colsLen; c++) {
          const tile = next[r][c];
          if (!tile.blocked && !isCrate(tile)) next[r][c] = { ...tile, mud: mudGrid[r][c] };
        }
      }
      const score = scorePlan(plan, scoring, steps.length, mudBonus);
      steps.push({ ...plan, before: work, board: next, score });
      totalScore += score;
      work = next;
      const runs = findMatches(work);
      plan = runs.length ? planClear(work, runs, [], false) : null;
    }
    const reshuffled = !findValidMoves(work).length;
    return { valid: true, steps, totalScore, reshuffled, board: reshuffled ? reshuffle(work, types, rng) : work };
  }

  function drawThreeStarReward(catalog, inventory, rng = Math.random, bonusPoints = 300) {
    const available = catalog.filter(s => !Object.hasOwn(inventory, s.id));
    if (!available.length) return { kind: 'bonus', points: bonusPoints };
    const tiers = Object.entries({ normal: 55, rare: 25, hidden: 20 })
      .map(([rarity, weight]) => ({ weight, pool: available.filter(s => s.rarity === rarity) }))
      .filter(t => t.pool.length);
    let roll = rng() * tiers.reduce((sum, t) => sum + t.weight, 0);
    const tier = tiers.find(t => (roll -= t.weight) < 0) || tiers[tiers.length - 1];
    return { kind: 'sheep', sheep: pick(tier.pool, rng) };
  }
  const calculateStars = (score, level) => level.stars.filter(n => score >= n).length;
  const countMudLayers = board => board.flat().reduce((sum,t) => sum + (t.blocked || isCrate(t) ? 0 : Number(t.mud || 0)), 0);
  const countIceLayers = board => board.flat().reduce((sum,t) => sum + (t.blocked ? 0 : Number(t.ice || 0)), 0);
  const countCrateLayers = board => board.flat().reduce((sum,t) => sum + (t.blocked ? 0 : Number(t.crate || 0)), 0);
  function createGoalProgress(level, board) {
    return level.goals.map(g => g.type === 'mud'
      ? { type: 'mud', target: countMudLayers(board), current: 0 }
      : g.type === 'ice'
        ? { type: 'ice', target: countIceLayers(board), current: 0 }
        : g.type === 'crate'
          ? { type: 'crate', target: countCrateLayers(board), current: 0 }
          : { type: 'collect', tile: g.tile, target: g.count, current: 0 });
  }
  function applyStepToGoals(progress, step, board) {
    return progress.map(g => {
      const current = g.type === 'mud' ? g.target - countMudLayers(board) :
        g.type === 'ice' ? g.target - countIceLayers(board) :
          g.type === 'crate' ? g.target - countCrateLayers(board) :
            g.current + (step.clearedTypes?.[g.tile] || 0);
      return { ...g, current: Math.max(0, Math.min(current, g.target)) };
    });
  }
  const areGoalsComplete = progress => progress.every(g => g.current >= g.target);
  const computeLevelStars = (finalScore, level, goalsComplete) =>
    goalsComplete ? Math.max(1, calculateStars(finalScore, level)) : 0;
  function getSpawnBias(progress, failStreak, pityConfig) {
    if (!(failStreak >= pityConfig.failStreakThreshold)) return null;
    const boostTypes = progress.filter(g => g.type === 'collect' && g.current < g.target).map(g => g.tile);
    return boostTypes.length ? { boostTypes, boostFactor: pityConfig.goalTileBoost } : null;
  }
  // Evaluate only the deterministic clear, before gravity or random refills.
  function pickHintMove(board, { kind = 'level', movesLeft = Infinity, goalProgress = [],
    scoring = game.DATA.SCORING, wolfDamageFn } = {}) {
    const moves = findValidMoves(board, plan => {
      if (kind !== 'level') {
        const hit = wolfDamageFn(plan);
        return hit.damage ?? hit;
      }
      const score = scorePlan(plan, scoring, 0);
      const mud = plan.mudCleared.length, ice = plan.iceCleared?.length || 0, crate = plan.crateCleared?.length || 0;
      const specials = plan.spawned.length;
      if (movesLeft > 5) return score + specials * 60 + mud * 40 + ice * 45 + crate * 45;
      const after = (mud || ice || crate) ? copy(board) : board;
      for (const p of plan.mudCleared) after[p.row][p.col] = { ...after[p.row][p.col], mud: p.remaining };
      for (const p of plan.iceCleared || []) after[p.row][p.col] = { ...after[p.row][p.col], ice: p.remaining };
      for (const p of plan.crateCleared || []) after[p.row][p.col] = { ...after[p.row][p.col], crate: p.remaining };
      const progress = applyStepToGoals(goalProgress, plan, after);
      if (movesLeft <= 3 && progress.length && areGoalsComplete(progress)) return Infinity;
      const usefulCollect = progress.reduce((sum, g, i) =>
        sum + (g.type === 'collect' ? g.current - goalProgress[i].current : 0), 0);
      return (mud + ice + crate) * 1000 + usefulCollect * (movesLeft <= 3 ? 150 : 120) + specials * 160 + score;
    });
    return moves.reduce((best, move) => !best || move.score > best.score ? move : best, null);
  }

  function drawGiftBoxReward(catalog, inventory, giftConfig = game.DATA.GIFT_BOX_CONFIG, rng = Math.random, options = {}) {
    const available = catalog.filter(s => !Object.hasOwn(inventory, s.id));
    const bundle = () => ({ kind: 'bundle', coins: giftConfig.bundleCoins, wool: giftConfig.bundleWool });
    const pickByRarity = (rarities, fallbackAll = true) => {
      const tiers = rarities
        .map(([rarity, weight]) => ({ weight, pool: available.filter(s => s.rarity === rarity) }))
        .filter(t => t.pool.length);
      if (tiers.length) {
        let roll = rng() * tiers.reduce((sum, t) => sum + t.weight, 0);
        const tier = tiers.find(t => (roll -= t.weight) < 0) || tiers[tiers.length - 1];
        return { kind: 'sheep', sheep: pick(tier.pool, rng) };
      }
      if (fallbackAll && available.length) return { kind: 'sheep', sheep: pick(available, rng) };
      return bundle();
    };
    if (options.guaranteedSheep && available.length) {
      return options.preferNormal
        ? pickByRarity([['normal', 100]], true)
        : pickByRarity([['normal', 55], ['rare', 25], ['hidden', 20]], true);
    }
    const w = giftConfig.weights;
    const entries = [
      ['coins', w.coins],
      ['wool', w.wool],
      ['sheepNormalRare', w.sheepNormalRare],
      ['sheepHidden', w.sheepHidden]
    ];
    let roll = rng() * entries.reduce((sum, [, weight]) => sum + weight, 0);
    const chosen = (entries.find(([, weight]) => (roll -= weight) < 0) || entries[0])[0];
    if (chosen === 'coins') return { kind: 'coins', coins: giftConfig.coinsReward };
    if (chosen === 'wool') return { kind: 'wool', wool: giftConfig.woolReward };
    if (chosen === 'sheepNormalRare') return pickByRarity([['normal', 65], ['rare', 35]], true);
    return pickByRarity([['hidden', 100]], true);
  }

  function extractGoalHits(step, prevGoals, nextGoals, maxFlyers = 6) {
    const hits = [], completedKeys = [];
    if (!step || !Array.isArray(prevGoals) || !Array.isArray(nextGoals)) return { hits, completedKeys };
    const entries = [];
    prevGoals.forEach((prev, i) => {
      const next = nextGoals[i];
      if (!next || next.current <= prev.current) return;
      const key = prev.type === 'collect' ? 'collect:' + prev.tile : prev.type;
      if (prev.current < prev.target && next.current >= prev.target) completedKeys.push(key);
      let cells = [];
      if (prev.type === 'collect') {
        cells = (step.cleared || []).filter(p => step.before?.[p.row]?.[p.col]?.type === prev.tile);
      } else if (prev.type === 'mud') cells = step.mudCleared || [];
      else if (prev.type === 'crate') cells = step.crateCleared || [];
      else if (prev.type === 'ice') cells = step.iceCleared || [];
      if (cells.length) entries.push({ key, type: prev.type, tile: prev.tile || null, cells });
    });
    const limit = Math.max(0, maxFlyers);
    let round = 0;
    while (hits.length < limit && entries.length) {
      let added = false;
      for (const entry of entries) {
        if (hits.length >= limit) break;
        const p = entry.cells[round];
        if (!p) continue;
        hits.push({ key: entry.key, type: entry.type, tile: entry.tile, row: p.row, col: p.col });
        added = true;
      }
      if (!added) break;
      round++;
    }
    return { hits, completedKeys };
  }

  function planMoveBonusShots(movesLeft, moveBonus, maxShots = 8) {
    const left = Math.floor(Number(movesLeft) || 0);
    if (left <= 0) return [];
    const count = Math.min(left, Math.max(1, maxShots));
    const shots = [];
    for (let i = 0; i < count - 1; i++) shots.push({ movesUsed: 1, bonus: moveBonus });
    const tail = left - (count - 1);
    shots.push({ movesUsed: tail, bonus: tail * moveBonus });
    return shots;
  }

  function buildDailyChallenge(dateKey, tiles = game.DATA.TILES) {
    const key = typeof dateKey === 'string' && dateKey.trim() ? dateKey.trim() : '2027-01-01';
    let hash = 0x811c9dc5;
    for (let i = 0; i < key.length; i++) hash = Math.imul(hash ^ key.charCodeAt(i), 0x01000193);
    hash = hash >>> 0;
    let seed = hash || 1337;
    const rng = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
    const templates = [
      {
        rows: 7, cols: 8, moves: 18,
        voids: [[0,0],[0,7],[6,0],[6,7]],
        mud: [[2,3,1],[2,4,1],[4,3,1],[4,4,1]],
        crate: [[3,2,1],[3,5,1]], ice: []
      },
      {
        rows: 8, cols: 8, moves: 19,
        voids: [[0,0],[0,7],[7,0],[7,7]],
        mud: [[3,3,1],[4,4,1]],
        crate: [[2,4,1],[5,3,1]],
        ice: [[2,2,1],[3,5,1],[4,2,1],[5,5,1]]
      },
      {
        rows: 8, cols: 8, moves: 20,
        voids: [[3,3],[3,4],[4,3],[4,4]],
        mud: [[2,2,1],[5,5,1]],
        crate: [[2,3,1],[2,4,1],[5,3,1],[5,4,1]],
        ice: [[3,2,1],[4,5,1]]
      },
      {
        rows: 8, cols: 9, moves: 20,
        voids: [[0,4],[1,4],[6,4],[7,4]],
        mud: [[3,4,1],[4,4,1]],
        crate: [[2,2,1],[5,6,1]],
        ice: [[2,6,1],[5,2,1],[3,2,1],[4,6,1]]
      },
      {
        rows: 7, cols: 9, moves: 18,
        voids: [[0,0],[0,8],[6,0],[6,8]],
        mud: [[3,4,2]],
        crate: [[2,3,1],[2,5,1],[4,3,1],[4,5,1]],
        ice: [[3,2,1],[3,6,1]]
      }
    ];
    const tpl = templates[Math.floor(rng() * templates.length)];
    const tileCount = 5 + (rng() > 0.5 ? 1 : 0);
    const pool = tiles.slice(0, tileCount);
    const collectTile = pool[Math.floor(rng() * pool.length)]?.id || 'leaf';
    const goals = [];
    if (tpl.mud.length) goals.push({ type: 'mud' });
    if (tpl.crate.length) goals.push({ type: 'crate' });
    if (tpl.ice.length) goals.push({ type: 'ice' });
    if (goals.length < 3) goals.push({ type: 'collect', tile: collectTile, count: 14 });
    return {
      id: 9000 + (hash % 900),
      chapter: (hash % 4) + 1,
      tier: 'hard',
      name: '每日挑战 · ' + key.slice(5),
      difficultyLabel: '每日限定 · 异形挑战',
      rows: tpl.rows,
      cols: tpl.cols,
      tileCount,
      moves: tpl.moves,
      minInitialMoves: 2,
      voids: tpl.voids.map(p => p.slice()),
      blocked: [],
      mud: tpl.mud.map(p => p.slice()),
      crate: tpl.crate.map(p => p.slice()),
      ice: tpl.ice.map(p => p.slice()),
      goals,
      targetScore: 1300,
      stars: [1300, 2300, 3000],
      isDaily: true,
      dateKey: key,
      seed: hash || 1337
    };
  }

  function getWinStreakTier(winStreak, config = game.DATA.WIN_STREAK_CONFIG) {
    if (!(winStreak >= 1) || !config?.tiers?.length) return null;
    let best = null;
    for (const tier of config.tiers) {
      if (tier.streak <= winStreak && (!best || tier.streak > best.streak)) best = tier;
    }
    return best;
  }

  function applyWinStreakBoosters(board, winStreak, config = game.DATA.WIN_STREAK_CONFIG, rng = Math.random) {
    const tier = getWinStreakTier(winStreak, config);
    if (!tier) return { board, planted: [], tier: null };
    const next = copy(board);
    const candidates = [];
    next.forEach((line, row) => line.forEach((tile, col) => {
      if (isSwappable(tile) && !tile.special && tile.type !== 'rainbow') candidates.push({ row, col });
    }));
    for (let i = candidates.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
    }
    const planted = [];
    const count = Math.min(tier.specials.length, candidates.length);
    for (let i = 0; i < count; i++) {
      const p = candidates[i];
      const kind = tier.specials[i];
      const special = kind === 'line' ? (rng() < 0.5 ? 'row' : 'col') : kind;
      next[p.row][p.col] = { ...next[p.row][p.col], special };
      planted.push({ row: p.row, col: p.col, special });
    }
    return { board: next, planted, tier };
  }

  game.Engine = { pickHintMove, createBoard, findMatches, findValidMoves, areAdjacent, resolveSwap, resolveSkillEffect,
    countMudLayers, countIceLayers, countCrateLayers, createGoalProgress, applyStepToGoals, areGoalsComplete, computeLevelStars, getSpawnBias,
    extractGoalHits, planMoveBonusShots, buildDailyChallenge, getWinStreakTier, applyWinStreakBoosters,
    calculateStars, drawThreeStarReward, drawGiftBoxReward, reshuffle };
})();
