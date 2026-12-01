import { useEffect, useRef } from "react";
import { REALTIME_TABLES, type City, type ClockState, type RealtimeRowMap, type RealtimeTable } from "@ccc/shared";
import { api } from "../lib/api.ts";
import { supabase } from "../lib/supabase.ts";
import { TABLE_KEY, useCityStore, type CityData } from "./store.ts";

const CLOCK_POLL_MS = 15_000;

/**
 * Loads the city's data and keeps it live. Mounted once by the app shell.
 * RLS guarantees the browser only receives this city's rows; the city_id filter keeps traffic small.
 */
export function useCityRealtime(city: City | null) {
  // Keyed on the id: a new object for the same city must not restart the subscription and reload.
  const cityId = city?.id;
  const cityRef = useRef(city);
  useEffect(() => {
    cityRef.current = city;
    // Same city with fresher details (e.g. renamed): update them in place.
    if (city && useCityStore.getState().city?.id === city.id) useCityStore.setState({ city });
  }, [city]);

  useEffect(() => {
    const city = cityRef.current;
    const store = useCityStore.getState();
    if (!city) {
      store.reset();
      return;
    }
    let cancelled = false;
    useCityStore.setState({ status: "loading", error: null });

    // Subscribe first so no change is lost between the snapshot and the subscription.
    const channel = supabase.channel(`city:${city.id}`);
    for (const table of REALTIME_TABLES) {
      channel.on("postgres_changes", { event: "*", schema: "public", table, filter: `city_id=eq.${city.id}` }, (payload) => {
        if (payload.eventType === "DELETE") {
          const id = (payload.old as { id?: string }).id;
          if (id) useCityStore.getState().removeRow(table, id);
        } else {
          useCityStore.getState().upsertRow(table, payload.new as RealtimeRowMap[RealtimeTable]);
        }
      });
    }
    channel.subscribe((status) => {
      if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
        useCityStore.setState({ status: "error", error: "העדכונים החיים נותקו. מנסה להתחבר מחדש…" });
      } else if (status === "SUBSCRIBED" && useCityStore.getState().status === "error") {
        useCityStore.setState({ status: "live", error: null });
      }
    });

    void (async () => {
      try {
        const entries = await Promise.all(
          REALTIME_TABLES.map(async (table) => {
            let q = supabase.from(table).select("*").eq("city_id", city.id);
            if (table === "timeline") q = q.order("ts", { ascending: false }).limit(500);
            if (table === "briefings") q = q.order("created_at", { ascending: false }).limit(20);
            const { data, error } = await q;
            if (error) throw new Error(`${table}: ${error.message}`);
            return [TABLE_KEY[table], data ?? []] as const;
          }),
        );
        if (!cancelled) useCityStore.getState().setAll(city, Object.fromEntries(entries) as unknown as CityData);
      } catch (e) {
        if (!cancelled) useCityStore.setState({ status: "error", error: `טעינת נתוני העיר נכשלה: ${e instanceof Error ? e.message : e}` });
      }
    })();

    // Simulated clock: the server is the source of truth.
    const syncClock = async () => {
      try {
        const c = await api.get<ClockState>("/clock");
        if (!cancelled) useCityStore.setState({ clockOffsetMs: new Date(c.now).getTime() - Date.now(), clockSimulated: c.simulated });
      } catch {
        /* keep the last offset; the status pill shows connection problems */
      }
    };
    void syncClock();
    const timer = setInterval(syncClock, CLOCK_POLL_MS);

    return () => {
      cancelled = true;
      clearInterval(timer);
      void supabase.removeChannel(channel);
    };
  }, [cityId]);
}
