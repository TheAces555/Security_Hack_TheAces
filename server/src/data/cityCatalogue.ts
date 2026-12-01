/**
 * Reference catalogue of municipal services and response resources (Team A).
 * Applied to a city by seedCity.ts. Names match the severity keywords (shared/src/severityKeywords.ts),
 * so a report naming "מוקד 106" or "אספקת מים" maps to the right service.
 *
 * `dLat`/`dLng` place it near the city centre on the map. Dependencies use keys from this same list.
 * No resident counts or backup times: those must come from the city, never be invented here.
 */
import type { ResourceType, ServiceNodeType } from "@ccc/shared";

export interface CatalogueService {
  key: string;
  nameHe: string;
  type: ServiceNodeType;
  criticality: 1 | 2 | 3 | 4 | 5;
  dependsOn: string[];
  dLat: number;
  dLng: number;
}

export const SERVICE_CATALOGUE: CatalogueService[] = [
  // Infrastructure everything else stands on
  { key: "power_grid", nameHe: "רשת החשמל העירונית", type: "INFRASTRUCTURE", criticality: 5, dependsOn: [], dLat: 0.012, dLng: -0.018 },
  { key: "city_network", nameHe: "רשת התקשורת העירונית", type: "COMMS", criticality: 5, dependsOn: ["power_grid"], dLat: 0.002, dLng: 0.004 },
  { key: "data_center", nameHe: "חדר השרתים העירוני", type: "IT_SYSTEM", criticality: 5, dependsOn: ["power_grid"], dLat: 0.001, dLng: 0.001 },

  // Services residents feel directly
  { key: "hotline_106", nameHe: "מוקד 106", type: "CRITICAL_SERVICE", criticality: 5, dependsOn: ["city_network", "data_center"], dLat: -0.003, dLng: 0.006 },
  { key: "emergency_alerts", nameHe: "מערכת התרעה והודעות לתושבים", type: "COMMS", criticality: 5, dependsOn: ["city_network"], dLat: 0.004, dLng: -0.005 },
  { key: "water_scada", nameHe: "מערכת השליטה בתחנות השאיבה", type: "INFRASTRUCTURE", criticality: 5, dependsOn: ["city_network", "power_grid"], dLat: 0.02, dLng: 0.022 },
  { key: "water_supply", nameHe: "אספקת מים", type: "CRITICAL_SERVICE", criticality: 5, dependsOn: ["water_scada", "power_grid"], dLat: 0.018, dLng: 0.03 },
  { key: "traffic_lights", nameHe: "רמזורים ובקרת תנועה", type: "INFRASTRUCTURE", criticality: 4, dependsOn: ["city_network", "power_grid"], dLat: -0.008, dLng: -0.01 },
  { key: "hospital_access", nameHe: "צירי גישה לבית החולים", type: "CRITICAL_SERVICE", criticality: 5, dependsOn: ["traffic_lights"], dLat: -0.012, dLng: 0.014 },
  { key: "cctv", nameHe: "מצלמות אבטחה עירוניות", type: "IT_SYSTEM", criticality: 3, dependsOn: ["city_network"], dLat: 0.007, dLng: 0.012 },

  // Digital services and internal systems
  { key: "billing", nameHe: "גבייה ותשלומים מקוונים", type: "IT_SYSTEM", criticality: 3, dependsOn: ["data_center"], dLat: -0.001, dLng: -0.003 },
  { key: "city_website", nameHe: "אתר העירייה והאזור האישי", type: "IT_SYSTEM", criticality: 3, dependsOn: ["data_center"], dLat: 0.003, dLng: 0.009 },
  { key: "parking_app", nameHe: "חניה עירונית", type: "IT_SYSTEM", criticality: 2, dependsOn: ["data_center"], dLat: -0.006, dLng: 0.002 },
  { key: "education_network", nameHe: "רשת החינוך העירונית", type: "IT_SYSTEM", criticality: 3, dependsOn: ["city_network"], dLat: 0.01, dLng: -0.008 },
  { key: "municipal_email", nameHe: "דואר ארגוני", type: "IT_SYSTEM", criticality: 2, dependsOn: ["data_center"], dLat: 0.0, dLng: -0.002 },
];

export interface CatalogueResource {
  nameHe: string;
  type: ResourceType;
}

export const RESOURCE_CATALOGUE: CatalogueResource[] = [
  { nameHe: "צוות SOC עירוני", type: "CYBER_TEAM" },
  { nameHe: "צוות תגובה לאירועי סייבר", type: "CYBER_TEAM" },
  { nameHe: "טכנאי מערכות מידע א׳", type: "TECHNICIAN" },
  { nameHe: "טכנאי מערכות מידע ב׳", type: "TECHNICIAN" },
  { nameHe: "טכנאי תשתיות ותקשורת", type: "TECHNICIAN" },
  { nameHe: "צוות שטח תנועה", type: "FIELD_TEAM" },
  { nameHe: "צוות שטח תאגיד המים", type: "FIELD_TEAM" },
  { nameHe: "גנרטור נייד", type: "GENERATOR" },
  { nameHe: "ניידת משטרה", type: "POLICE_UNIT" },
  { nameHe: "אמבולנס מד״א", type: "AMBULANCE" },
];
