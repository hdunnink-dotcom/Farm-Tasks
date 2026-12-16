import { useQuery } from '@tanstack/react-query';
import { customFetch } from '@workspace/api-client-react';
import type { CrewWeatherResponse } from '@/components/crew-weather-forecast';
import { rainyDaysFrom } from '@/lib/plan-moves';

/** Wet days from the same forecast the crew weather panel uses. */
export function useRainyDays(enabled: boolean): string[] {
  const query = useQuery({
    queryKey: ['crew-plan-weather'],
    enabled,
    staleTime: 10 * 60 * 1000,
    retry: 1,
    queryFn: () => customFetch<CrewWeatherResponse>('/api/weather/crew-plan'),
  });
  return rainyDaysFrom(query.data);
}
