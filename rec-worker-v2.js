importScripts(
  'carrier-geometry.js?v=v2-2', 'bearings.js?v=thk-ra-rau-1', 'ball-bearings.js?v=v2-3', 'engine.js?v=v2-3',
  'viewer3d.js?v=v2-2', 'checks.js?v=t29-1', 'recommend-v2.js?v=t30-1',
  'stage-db.js?v=w1-1', 'limit-db.js?v=w1-1', 'recommend-v3.js?v=w1-1'
);

// 미리보기 전용 사본: 출력 베어링 지정(brg = 모델명)이면 그 베어링만으로 탐색
self.onmessage = async ({ data: { design, spec, exhaustive, engine, brg } }) => {
  try {
    const env = { E: PGD, C: PGDChecks, PG: PGD3D, bearings: brg ? PGDBearings.crossRoller.filter(b => b.model === brg) : PGDBearings.crossRoller, V2: PGDRecommendV2, stageDB: self.PGDStageDB, limitDB: self.PGDLimitDB };
    // D010: 간단 화면 기본 = v3 (1단 DB 기반 역할별 3안), 전문가 화면 = v2
    const fn = engine === 'v3x' ? PGDRecommendV3.explore : (engine === 'v3' ? PGDRecommendV3 : PGDRecommendV2).run;
    const result = await fn(design, spec, env, {
      exhaustive: !!exhaustive,
      onProgress: progress => self.postMessage({ progress }),
    });
    const strip = ({ R, cand, bs, opts, failKeys, ...row }) => row;
    const recommendations = result.recommendations.map(strip);
    const extras = (result.extras || []).map(strip);
    self.postMessage({ result: { ...result, recommendations, extras } });
  } catch (error) {
    self.postMessage({ error: error.message });
  }
};
