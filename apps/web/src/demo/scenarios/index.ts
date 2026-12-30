import type { DemoScenarioConfig, DemoScenarioId } from "../types";
import { FULL_TOUR_SCENARIO } from "../demo-script";
import { SALES_SCENARIO } from "./sales-discovery";
import { ENGINEERING_SCENARIO } from "./engineering-warroom";
import { PRODUCT_PI_SCENARIO } from "./product-pi-planning";
import { AGENCY_SCENARIO } from "./agency-workshop";
import { ENTERPRISE_SCENARIO } from "./enterprise-sovereign";
import { FOCUS_COMMUTE_SCENARIO } from "./focus-commute";

export const DEMO_SCENARIOS: Record<DemoScenarioId, DemoScenarioConfig> = {
  all: FULL_TOUR_SCENARIO,
  sales: SALES_SCENARIO,
  engineering: ENGINEERING_SCENARIO,
  product_ops: PRODUCT_PI_SCENARIO,
  agency: AGENCY_SCENARIO,
  enterprise: ENTERPRISE_SCENARIO,
  focus_commute: FOCUS_COMMUTE_SCENARIO,
};

export const DEMO_SCENARIO_LIST: DemoScenarioConfig[] = [
  FULL_TOUR_SCENARIO,
  SALES_SCENARIO,
  ENGINEERING_SCENARIO,
  PRODUCT_PI_SCENARIO,
  AGENCY_SCENARIO,
  ENTERPRISE_SCENARIO,
  FOCUS_COMMUTE_SCENARIO,
];

export function isDemoScenarioId(id: string): id is DemoScenarioId {
  return Object.prototype.hasOwnProperty.call(DEMO_SCENARIOS, id);
}

export function getDemoScenario(id: string | null | undefined): DemoScenarioConfig {
  if (id && isDemoScenarioId(id)) {
    return DEMO_SCENARIOS[id];
  }
  return DEMO_SCENARIOS.all;
}
