import { createContext } from 'react';

/** How many things each job on the plan still waits for from the shop. */
export const ToBuyCounts = createContext<Map<string, number>>(new Map());
