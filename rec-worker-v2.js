importScripts(
  'carrier-geometry.js?v=v2-6', 'bearings.js?v=thk-ra-rau-1', 'ball-bearings.js?v=v2-3', 'engine.js?v=v2-9',
  'viewer3d-v2.js?v=parity-1', 'needle-cages.js?v=parity-1', 'checks.js?v=v2-4', 'recommend-v2.js?v=parity-1',
  'stage-db.js?v=w1-1', 'limit-db.js?v=w1-1', 'recommend-v3.js?v=w1-1', 'balance-engine.js?v=bal-2', 'rs-engine.js?v=parity-1'
);

async function finalVerifier(env, spec, solverMode) {
  await PGDRS.init('vendor/rs/gear_wasm.wasm?v=parity-1');
  PGDRS.install(env.E);
  PGDRS.setMode(solverMode);
  return row => {
    try { return PGDRS.verifyRecommendation(row, spec, env); }
    catch (error) { return { ...row, D: null, fullyFeasible: false, failCount: 1, solverMode, fails: [{ label: error.message }] }; }
  };
}
const strip = ({ R, cand, bs, opts, failKeys, ...row }) => row;

// 미리보기 전용 사본: 출력 베어링 지정(brg = 모델명)이면 그 베어링만으로 탐색
self.onmessage = async ({ data: { design, spec, exhaustive, engine, brg, solverMode } }) => {
  try {
    const env = { E: PGD, C: PGDChecks, PG: PGD3D, bearings: brg ? PGDBearings.crossRoller.filter(b => b.model === brg) : PGDBearings.crossRoller, V2: PGDRecommendV2, stageDB: self.PGDStageDB, limitDB: self.PGDLimitDB };
    if (engine === 'bal') {   // 토크 밸런스 엔진: 최소 스펙을 넘기는 가장 가벼운 안 + 부품별 이용률
      const r = await PGDBalance.search(design, spec, env, { exhaustive: !!exhaustive, onProgress: progress => self.postMessage({ progress }) });
      const screened = (r.best || []).map(x => ({ bal: true, roleId: 'bal', cap: x.R.reducerCap ?? x.cap,
        mass: x.mass, OD: x.OD, ringOD: x.OD, H: x.H, type: x.type, ratio: x.ratio, stages: x.stages, bearing: x.bearing, D: x.D,
        fullyFeasible: true, gov: `${x.U.gov.part} ${x.U.gov.mode}`, parts: x.parts.map(p => ({ part: p.part, mode: p.mode, cond: p.cond, U: p.U, cls: p.cls })), Us: { gear: x.U.gearU, brg: x.U.brgU, str: x.U.strU }, log: x.log }));
      const verify = screened.length ? await finalVerifier(env, spec, solverMode) : null;
      const rows = screened.map(row => verify(row)).filter(x => x.D).map(x => {
        const U = PGDBalance.utilization(x.R, x.D);
        return strip({ ...x, ringOD: x.OD, gov: `${U.gov.part} ${U.gov.mode}`, parts: PGDBalance.byPart(U), Us: { gear: U.gearU, brg: U.brgU, str: U.strU } });
      }).sort((a, b) => Number(b.fullyFeasible) - Number(a.fullyFeasible) || a.mass - b.mass);
      self.postMessage({ result: { bal: true, rows, why: r.why, pairs: r.pairs, scanned: r.scanned, evaluated: r.evaluated, found: r.found, ms: r.ms } });
      return;
    }
    // D010: 간단 화면 기본 = v3 (1단 DB 기반 역할별 3안), 전문가 화면 = v2
    const fn = engine === 'v3x' ? PGDRecommendV3.explore : (engine === 'v3' ? PGDRecommendV3 : PGDRecommendV2).run;
    const result = await fn(design, spec, env, {
      exhaustive: !!exhaustive,
      onProgress: progress => self.postMessage({ progress }),
    });
    if (!result.recommendations.length && !result.extras?.length) { self.postMessage({ result }); return; }
    const verify = await finalVerifier(env, spec, solverMode);
    const recommendations = result.recommendations.map(verify).filter(r => r.D)
      .map(r => strip(r.fullyFeasible ? r : { ...r, role: '검증 미달 후보' }))
      .sort((a, b) => Number(b.fullyFeasible) - Number(a.fullyFeasible));
    const extras = (result.extras || []).map(verify).filter(r => r.D).map(strip);
    self.postMessage({ result: { ...result, recommendations, extras } });
  } catch (error) {
    self.postMessage({ error: error.message });
  }
};
