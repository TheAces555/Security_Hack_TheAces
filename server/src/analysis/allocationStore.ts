import type { Resource, Task } from "@ccc/shared";
import { db, must } from "../core/db.ts";
import { proposeResourceAllocation } from "./greedyAllocation.ts";
import { assessCityRisk, type CityMcdmInput } from "./mcdm.ts";

type AllocationSnapshot = Omit<CityMcdmInput, "cityId" | "asOf"> & { tasks: Task[]; resources: Resource[] };

export async function getCityResourceAllocation(cityId: string, asOf: Date) {
  const snapshot = must(await db().rpc("get_city_allocation_snapshot", { p_city: cityId, p_as_of: asOf.toISOString() }),
    "allocation: load scoped city snapshot") as AllocationSnapshot;
  const risk = assessCityRisk({ ...snapshot, cityId, asOf });
  return proposeResourceAllocation({ cityId, risk, incidents: snapshot.incidents, tasks: snapshot.tasks, resources: snapshot.resources });
}
