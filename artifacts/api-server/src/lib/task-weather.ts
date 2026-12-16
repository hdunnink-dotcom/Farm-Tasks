/** Weather a job needs. Empty means any weather. */
export const TASK_WEATHER_NEEDS = ["", "dry", "calm", "evening"] as const;
export type TaskWeatherNeed = typeof TASK_WEATHER_NEEDS[number];
