import { useMemo } from 'react';
import { CITIES, getCity, isValidCode } from '../mock/presets';

export interface CurrentUnit {
  cityCode: string; // 6 digits
  cityName: string;
  userName: string;
  role: string;
}

// TODO(integration): the registration team owns login. When their auth context is merged
// (client/src/app/ or client/src/lib/), read the user's city from it here. The server and RLS remain the
// real enforcement. This hook only decides what the UI asks for.
const STUB_UNIT: CurrentUnit = {
  cityCode: CITIES.beerSheva.code, // change to CITIES.ashdod.code ("000002") to test city isolation
  cityName: CITIES.beerSheva.name,
  userName: 'נועה לוי',
  role: 'מנהלת משמרת',
};

/** Dev-only convenience: `/status?city=000002` overrides the stub city. Ignored in production builds. */
function devCityOverride(): string | undefined {
  if (!import.meta.env.DEV || typeof window === 'undefined') return undefined;
  const code = new URLSearchParams(window.location.search).get('city');
  return isValidCode(code) && getCity(code) ? code : undefined;
}

export function useCurrentUnit(): CurrentUnit {
  return useMemo(() => {
    const override = devCityOverride();
    if (!override) return STUB_UNIT;
    return { ...STUB_UNIT, cityCode: override, cityName: getCity(override)!.name };
  }, []);
}
