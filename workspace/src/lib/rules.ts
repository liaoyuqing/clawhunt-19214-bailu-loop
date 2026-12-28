export const CONDITION_KEYS = ["NEW", "GOOD", "FAIR"];

export function calcPoints(rule: any, categoryId: string, condition: string, qty: number): number {
  const base = Number(rule.categoryBase?.[categoryId] || 0);
  const factor = Number(rule.conditionFactors?.[condition] || 0);
  return Math.floor((base * qty * factor) / 100);
}

export function activeRule(db: any): any {
  const row = db.prepare("SELECT version, body_json FROM point_rules WHERE active = 1 ORDER BY created_at DESC LIMIT 1").get() as any;
  if (!row) return null;
  const body = JSON.parse(row.body_json);
  return Object.assign({ version: row.version }, body);
}

export function validateRulePatch(patch: any, baseRule: any): any {
  const next = { categoryBase: Object.assign({}, baseRule.categoryBase), conditionFactors: Object.assign({}, baseRule.conditionFactors), formula: baseRule.formula };
  if (patch && patch.categoryBase && typeof patch.categoryBase === "object") {
    for (const key of Object.keys(patch.categoryBase)) {
      if (!(key in baseRule.categoryBase)) throw new Error("未知类别 " + key);
      const v = Number(patch.categoryBase[key]);
      if (!Number.isInteger(v) || v < 0 || v > 1000) throw new Error("类别基分须为 0-1000 的整数");
      next.categoryBase[key] = v;
    }
  }
  if (patch && patch.conditionFactors && typeof patch.conditionFactors === "object") {
    for (const key of Object.keys(patch.conditionFactors)) {
      if (!CONDITION_KEYS.includes(key)) throw new Error("未知成色 " + key);
      const v = Number(patch.conditionFactors[key]);
      if (!Number.isInteger(v) || v < 1 || v > 1000) throw new Error("成色系数须为 1-1000 的整数");
      next.conditionFactors[key] = v;
    }
  }
  return next;
}
