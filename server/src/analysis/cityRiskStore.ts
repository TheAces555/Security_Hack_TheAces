import { db, must } from "../core/db.ts";
import { assessCityRisk, type CityMcdmInput } from "./mcdm.ts";

type CityRiskSnapshot = Omit<CityMcdmInput, "cityId" | "asOf">;

export async function getCityRiskAssessment(cityId: string, asOf: Date) {
  const snapshot = must(await db().rpc("get_city_risk_snapshot", { p_city: cityId, p_as_of: asOf.toISOString() }),
    "assessment: load scoped city risk snapshot") as CityRiskSnapshot;
  return assessCityRisk({ ...snapshot, cityId, asOf });
}
